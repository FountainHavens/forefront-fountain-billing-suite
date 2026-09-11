-- Money as integer minor units (kobo/cents/etc), never floats. Added
-- alongside the old `amount` column, not replacing it yet -- app code
-- still reads/writes `amount` in every file that touches money, and
-- dropping it here would break invoice/receipt generation in production
-- before that code is updated. Dropping `amount` is a deliberate
-- follow-up migration once every call site moves to amount_minor.
alter table documents add column amount_minor bigint;
update documents set amount_minor = round(amount * 100)::bigint;
alter table documents alter column amount_minor set not null;
alter table documents add constraint documents_amount_minor_positive check (amount_minor > 0);

alter table invoice_installments add column amount_minor bigint;
update invoice_installments set amount_minor = round(amount * 100)::bigint;
alter table invoice_installments alter column amount_minor set not null;
alter table invoice_installments add constraint invoice_installments_amount_minor_positive check (amount_minor > 0);

-- Starting balance for pre-system history, on the customer -- replaces
-- "Also known as" in the edit form. Display-only: never nets against any
-- specific invoice's balance/status.
alter table customers add column starting_balance_minor bigint not null default 0
  check (starting_balance_minor >= 0);
alter table customers add column starting_balance_currency text not null default 'NGN'
  check (starting_balance_currency in ('NGN','USD','GBP','EUR','CAD','AED','GHS','ZAR','KES'));

-- A receipt must link to a real invoice -- a real FK, not the old
-- invoice_ref text match. Nullable for now, no hard check yet: the
-- generate form and /api/documents don't populate this column yet, so a
-- NOT NULL-style check would block every new receipt from being created
-- until that app code ships. Backfilled from invoice_ref where it
-- resolves; going forward every receipt (including the app-code cutover)
-- should always set this.
alter table documents add column invoice_id uuid references documents(id);

update documents r
set invoice_id = i.id
from documents i
where r.doc_type = 'receipt'
  and r.invoice_ref is not null
  and i.doc_type = 'invoice'
  and i.company = r.company
  and i.number = r.invoice_ref;

-- A plain FK only guarantees invoice_id points at *some* document row --
-- this guarantees it's specifically an invoice row, not another receipt.
-- Safe to add now (unlike the NOT NULL check): it only fires when
-- invoice_id is actually set, which no current code path does yet.
create function enforce_invoice_id_targets_invoice()
returns trigger language plpgsql as $$
begin
  if new.invoice_id is not null and not exists (
    select 1 from documents where id = new.invoice_id and doc_type = 'invoice'
  ) then
    raise exception 'invoice_id must reference a document with doc_type = invoice';
  end if;
  return new;
end;
$$;
create trigger documents_invoice_id_must_reference_invoice
  before insert or update on documents
  for each row execute function enforce_invoice_id_targets_invoice();

-- Derived, never stored: amount_paid / balance / status, plus plan-vs-
-- actual (expected_to_date, on_track, short_by, plan_matches_total as the
-- non-blocking "warn if plan total != invoice total" flag).
create view invoice_status with (security_invoker = true) as
select
  inv.id as invoice_id,
  inv.company,
  inv.number,
  inv.customer_ref_id,
  inv.amount_minor as invoice_total_minor,
  coalesce(r.paid_minor, 0) as amount_paid_minor,
  inv.amount_minor - coalesce(r.paid_minor, 0) as balance_minor,
  case
    when coalesce(r.paid_minor, 0) <= 0 then 'unpaid'
    when coalesce(r.paid_minor, 0) >= inv.amount_minor then 'paid'
    else 'partly_paid'
  end as status,
  coalesce(p.plan_total_minor, 0) as plan_total_minor,
  (p.plan_total_minor is null or p.plan_total_minor = inv.amount_minor) as plan_matches_total,
  coalesce(p.expected_to_date_minor, 0) as expected_to_date_minor,
  coalesce(r.paid_minor, 0) >= coalesce(p.expected_to_date_minor, 0) as on_track,
  greatest(coalesce(p.expected_to_date_minor, 0) - coalesce(r.paid_minor, 0), 0) as short_by_minor
from documents inv
left join (
  select invoice_id, sum(amount_minor) as paid_minor
  from documents where doc_type = 'receipt'
  group by invoice_id
) r on r.invoice_id = inv.id
left join (
  select invoice_id,
    sum(amount_minor) as plan_total_minor,
    sum(amount_minor) filter (where due_date <= current_date) as expected_to_date_minor
  from invoice_installments
  group by invoice_id
) p on p.invoice_id = inv.id
where inv.doc_type = 'invoice';

grant select on invoice_status to authenticated;

-- Client history: total invoiced / total paid so far per customer, plus
-- their starting balance shown as separate context (never blended into
-- one number -- "paid in this system" and "reported prior history" stay
-- distinguishable).
create view customer_ledger with (security_invoker = true) as
select
  c.id as customer_id,
  c.company,
  c.name,
  c.starting_balance_minor,
  c.starting_balance_currency,
  coalesce(sum(s.invoice_total_minor), 0) as total_invoiced_minor,
  coalesce(sum(s.amount_paid_minor), 0) as total_paid_in_system_minor,
  coalesce(sum(s.balance_minor), 0) as total_outstanding_minor
from customers c
left join invoice_status s on s.customer_ref_id = c.id
group by c.id, c.company, c.name, c.starting_balance_minor, c.starting_balance_currency;

grant select on customer_ledger to authenticated;

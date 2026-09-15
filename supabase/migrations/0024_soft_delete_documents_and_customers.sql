-- Soft-delete for documents/customers/units (both the shared developer
-- tables and Mayvees' own). A real receipt was permanently lost this
-- session with zero trace to recover it from -- no audit log, no
-- Supabase point-in-time recovery on the free tier. This is the
-- application-level safety net in its place: "delete" moves a row to a
-- recoverable trash instead of destroying it.
--
-- Pattern: rename each real table to `<name>_all`, add deleted_at/
-- deleted_by there, then create a view under the ORIGINAL name that only
-- shows non-deleted rows. Every existing app query (`.from("documents")`
-- etc, ~50+ call sites across the app) keeps working completely
-- unchanged, because the exclusion is enforced structurally at the view
-- boundary rather than by remembering to add a filter everywhere. RLS
-- policies, foreign keys, and unique constraints are all OID-bound, not
-- name-bound, so they survive the rename with zero changes needed.
--
-- The one thing a rename does NOT do for free: `.delete()` issued against
-- the new view still physically deletes the base row (Postgres passes
-- DELETE through simple auto-updatable views). The two real call sites
-- that ever delete anything (DeleteDocumentButton.tsx, CustomerEditClient
-- .tsx) are updated separately in this same change to issue an UPDATE
-- instead.

do $$
declare
  t text;
begin
  foreach t in array array['documents', 'customers', 'units', 'mayvees_documents', 'mayvees_customers', 'mayvees_units']
  loop
    execute format('alter table %I rename to %I', t, t || '_all');
    execute format('alter table %I add column deleted_at timestamptz', t || '_all');
    execute format('alter table %I add column deleted_by uuid references auth.users(id)', t || '_all');
  end loop;
end $$;

create view documents with (security_invoker = true) as
  select * from documents_all where deleted_at is null;
create view customers with (security_invoker = true) as
  select * from customers_all where deleted_at is null;
create view units with (security_invoker = true) as
  select * from units_all where deleted_at is null;
create view mayvees_documents with (security_invoker = true) as
  select * from mayvees_documents_all where deleted_at is null;
create view mayvees_customers with (security_invoker = true) as
  select * from mayvees_customers_all where deleted_at is null;
create view mayvees_units with (security_invoker = true) as
  select * from mayvees_units_all where deleted_at is null;

grant select, insert, update, delete on documents, customers, units,
  mayvees_documents, mayvees_customers, mayvees_units to authenticated;

-- The two FK-integrity triggers must check existence against the _all
-- tables, not the filtered views -- otherwise soft-deleting an invoice
-- would retroactively make every receipt that already points to it fail
-- re-validation the next time that receipt row is updated (including its
-- own soft-delete), which is exactly backwards: the FK-style check is
-- about "does this row exist", not "is it currently visible".
create or replace function enforce_invoice_id_targets_invoice()
returns trigger language plpgsql as $$
begin
  if new.invoice_id is not null and not exists (
    select 1 from documents_all where id = new.invoice_id and doc_type = 'invoice'
  ) then
    raise exception 'invoice_id must reference a document with doc_type = invoice';
  end if;
  return new;
end;
$$;

create or replace function enforce_mayvees_invoice_id_targets_invoice()
returns trigger language plpgsql as $$
begin
  if new.invoice_id is not null and not exists (
    select 1 from mayvees_documents_all where id = new.invoice_id and doc_type = 'invoice'
  ) then
    raise exception 'invoice_id must reference a mayvees_documents row with doc_type = invoice';
  end if;
  return new;
end;
$$;

-- The 3 derived views pin their dependencies by OID at creation time, so
-- the rename above does NOT make them inherit the new filter for free --
-- they're explicitly rewritten here with the same logic plus the
-- exclusion, sourcing from the _all tables directly (so an active
-- invoice's numbers are correct even if, say, its customer record was
-- separately archived -- only each view's own primary subject is
-- filtered, not every table it happens to join).

create or replace view invoice_status with (security_invoker = true) as
with invoice_base as (
  select
    inv.id,
    inv.company,
    inv.number,
    inv.customer_ref_id,
    inv.currency,
    inv.created_at,
    inv.amount_minor as invoice_total_minor,
    coalesce(c.starting_balance_minor, 0) as starting_balance_minor,
    c.starting_balance_currency,
    coalesce(
      sum(inv.amount_minor) over (
        partition by inv.customer_ref_id
        order by inv.created_at, inv.id
        rows between unbounded preceding and 1 preceding
      ),
      0
    ) as cumulative_before_minor
  from documents_all inv
  left join customers_all c on c.id = inv.customer_ref_id
  where inv.doc_type = 'invoice' and inv.deleted_at is null
)
select
  b.id as invoice_id,
  b.company,
  b.number,
  b.customer_ref_id,
  b.invoice_total_minor,
  coalesce(r.paid_minor, 0) + case
    when b.currency = b.starting_balance_currency
      then greatest(least(b.starting_balance_minor - b.cumulative_before_minor, b.invoice_total_minor), 0)
    else 0
  end as amount_paid_minor,
  b.invoice_total_minor - (
    coalesce(r.paid_minor, 0) + case
      when b.currency = b.starting_balance_currency
        then greatest(least(b.starting_balance_minor - b.cumulative_before_minor, b.invoice_total_minor), 0)
      else 0
    end
  ) as balance_minor,
  case
    when coalesce(r.paid_minor, 0) + case
        when b.currency = b.starting_balance_currency
          then greatest(least(b.starting_balance_minor - b.cumulative_before_minor, b.invoice_total_minor), 0)
        else 0
      end <= 0 then 'unpaid'
    when coalesce(r.paid_minor, 0) + case
        when b.currency = b.starting_balance_currency
          then greatest(least(b.starting_balance_minor - b.cumulative_before_minor, b.invoice_total_minor), 0)
        else 0
      end >= b.invoice_total_minor then 'paid'
    else 'partly_paid'
  end as status,
  coalesce(p.plan_total_minor, 0) as plan_total_minor,
  (p.plan_total_minor is null or p.plan_total_minor = b.invoice_total_minor) as plan_matches_total,
  coalesce(p.expected_to_date_minor, 0) as expected_to_date_minor,
  (coalesce(r.paid_minor, 0) + case
      when b.currency = b.starting_balance_currency
        then greatest(least(b.starting_balance_minor - b.cumulative_before_minor, b.invoice_total_minor), 0)
      else 0
    end) >= coalesce(p.expected_to_date_minor, 0) as on_track,
  greatest(
    coalesce(p.expected_to_date_minor, 0) - (coalesce(r.paid_minor, 0) + case
        when b.currency = b.starting_balance_currency
          then greatest(least(b.starting_balance_minor - b.cumulative_before_minor, b.invoice_total_minor), 0)
        else 0
      end),
    0
  ) as short_by_minor
from invoice_base b
left join (
  select invoice_id, sum(amount_minor) as paid_minor
  from documents_all where doc_type = 'receipt' and deleted_at is null
  group by invoice_id
) r on r.invoice_id = b.id
left join (
  select invoice_id,
    sum(amount_minor) as plan_total_minor,
    sum(amount_minor) filter (where due_date <= current_date) as expected_to_date_minor
  from invoice_installments
  group by invoice_id
) p on p.invoice_id = b.id;

grant select on invoice_status to authenticated;

create or replace view customer_ledger with (security_invoker = true) as
select
  c.id as customer_id,
  c.company,
  c.name,
  c.starting_balance_minor,
  c.starting_balance_currency,
  coalesce(sum(s.invoice_total_minor), 0) as total_invoiced_minor,
  coalesce(sum(s.amount_paid_minor), 0) as total_paid_in_system_minor,
  coalesce(sum(s.balance_minor), 0) as total_outstanding_minor
from customers_all c
left join invoice_status s on s.customer_ref_id = c.id
where c.deleted_at is null
group by c.id, c.company, c.name, c.starting_balance_minor, c.starting_balance_currency;

grant select on customer_ledger to authenticated;

create or replace view mayvees_invoice_status with (security_invoker = true) as
select
  inv.id as invoice_id,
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
from mayvees_documents_all inv
left join (
  select invoice_id, sum(amount_minor) as paid_minor
  from mayvees_documents_all where doc_type = 'receipt' and deleted_at is null
  group by invoice_id
) r on r.invoice_id = inv.id
left join (
  select invoice_id,
    sum(amount_minor) as plan_total_minor,
    sum(amount_minor) filter (where due_date <= current_date) as expected_to_date_minor
  from mayvees_invoice_installments
  group by invoice_id
) p on p.invoice_id = inv.id
where inv.doc_type = 'invoice' and inv.deleted_at is null;

grant select on mayvees_invoice_status to authenticated;

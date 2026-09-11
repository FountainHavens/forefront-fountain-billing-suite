-- Starting balance now nets against invoice balance/status, not just
-- display. Since it lives on the customer (not a specific invoice), a
-- customer with more than one invoice needs a real allocation rule: the
-- balance is applied like a waterfall of unapplied cash, oldest invoice
-- first, only against invoices in the SAME currency as the starting
-- balance, never exceeding any one invoice's own total. In every real
-- case today (every customer has at most one invoice) this is exactly
-- "apply it to their invoice"; the ordering rule only matters if that
-- ever changes.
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
  from documents inv
  left join customers c on c.id = inv.customer_ref_id
  where inv.doc_type = 'invoice'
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
  from documents where doc_type = 'receipt'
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

-- Bug in 0009: assign_customer_identifiers() now writes to
-- customer_id_counters, but wasn't marked security definer -- it ran as
-- the calling staff user, who has no policy granting access to that table
-- (intentionally locked down to internal use only), causing every new
-- customer insert to fail with an RLS violation. security definer runs it
-- with the function owner's privileges instead, matching the pattern
-- already used correctly by next_document_number() in 0008.
create or replace function assign_customer_identifiers()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  prefix text;
  v_seq int;
begin
  prefix := case new.company
    when 'forefront' then 'FD-'
    when 'fountain' then 'FH-'
    else upper(new.company) || '-'
  end;

  if new.customer_id is null then
    insert into customer_id_counters (company, next_seq)
    values (new.company, 2)
    on conflict (company)
    do update set next_seq = customer_id_counters.next_seq + 1
    returning next_seq - 1 into v_seq;

    new.customer_id := prefix || 'CUS-' || lpad(v_seq::text, 3, '0');
  end if;

  new.customer_code := new.customer_id;
  return new;
end;
$$;

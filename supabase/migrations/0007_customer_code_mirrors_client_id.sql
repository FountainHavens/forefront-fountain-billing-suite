-- The client's real customer sheet only has one identifier per customer
-- (what we store as customer_id). The separate sequence-generated
-- customer_code was a pre-real-data design guess that turned out to be
-- unwanted noise -- it doesn't match anything the client actually uses, and
-- it's printed on the generated PDF, so it was showing a wrong code on every
-- invoice. Simplify: customer_code always mirrors customer_id.

update customers set customer_code = customer_id;

create or replace function assign_customer_identifiers()
returns trigger
language plpgsql
as $$
declare
  prefix text;
begin
  prefix := case new.company
    when 'forefront' then 'FD-'
    when 'fountain' then 'FH-'
    else upper(new.company) || '-'
  end;
  if new.customer_id is null then
    new.customer_id := prefix || 'CUS-' || lpad(nextval('customer_id_seq')::text, 5, '0');
  end if;
  new.customer_code := new.customer_id;
  return new;
end;
$$;

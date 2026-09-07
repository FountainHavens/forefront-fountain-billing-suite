-- New auto-generated customer IDs should continue the client's own
-- three-digit numbering (FD-CUS-004, not FD-CUS-00004) and pick up where
-- each company's imported sheet data actually left off, rather than
-- sharing one global sequence across both companies.
create table customer_id_counters (
  company text primary key check (company in ('forefront', 'fountain')),
  next_seq int not null default 1
);

alter table customer_id_counters enable row level security;

insert into customer_id_counters (company, next_seq) values
  ('forefront', 4),
  ('fountain', 74)
on conflict (company) do update set next_seq = excluded.next_seq;

create or replace function assign_customer_identifiers()
returns trigger
language plpgsql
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

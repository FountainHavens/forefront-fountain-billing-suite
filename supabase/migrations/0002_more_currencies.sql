-- Widen documents.currency from NGN/USD to the full set now offered in
-- the generator's on-screen currency picker. Drops whatever the existing
-- check constraint is actually named (found dynamically rather than
-- assumed) and replaces it with one covering all 9 currencies.
do $$
declare
  con record;
begin
  for con in
    select conname from pg_constraint
    where conrelid = 'documents'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%currency%'
  loop
    execute format('alter table documents drop constraint %I', con.conname);
  end loop;
end $$;

alter table documents add constraint documents_currency_check
  check (currency in ('NGN', 'USD', 'GBP', 'EUR', 'CAD', 'AED', 'GHS', 'ZAR', 'KES'));

-- Add the third company. Every `company` check constraint was written
-- as an inline column check (no explicit name), so -- same pattern as
-- 0002's currency widening -- find each one dynamically rather than
-- assume its auto-generated name, then replace it with one that also
-- allows 'mayvees'.
do $$
declare
  tbl text;
  con record;
begin
  foreach tbl in array array['documents', 'bank_accounts', 'customers', 'projects', 'units', 'document_number_counters', 'customer_id_counters']
  loop
    for con in
      select conname from pg_constraint
      where conrelid = tbl::regclass
        and contype = 'c'
        and pg_get_constraintdef(oid) ilike '%company%'
    loop
      execute format('alter table %I drop constraint %I', tbl, con.conname);
    end loop;
    execute format('alter table %I add constraint %I_company_check check (company in (%L, %L, %L))', tbl, tbl, 'forefront', 'fountain', 'mayvees');
  end loop;
end $$;

-- Give Mayvees the same clean 2-letter customer-id prefix as the other
-- two ("MV-CUS-001") instead of falling through to the generic
-- upper(company) fallback ("MAYVEES-CUS-001"). No seed row needed in
-- customer_id_counters -- the trigger below already self-initializes a
-- company's counter at 1 on first use.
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
    when 'mayvees' then 'MV-'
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

-- Real bank account for invoicing, from the client's reference documents.
insert into bank_accounts (company, bank_name, account_name, account_number, is_default)
values ('mayvees', 'WEMA', 'Mayvees Facility Management Co.', '1212121212', true);

-- Mayvees' real numbering format differs from the other two: dashes and a
-- single-letter type code with a 4-digit sequence (MVI-2026-0001 /
-- MVR-2026-0001), matching the client's actual reference documents,
-- rather than the FD/INV/2026/001 slash format. Starts fresh at 1 per
-- direction, not continuing from the reference's sample number.
create or replace function next_document_number(p_company text, p_doc_type text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_year int := extract(year from now())::int;
  v_seq int;
  v_type_code text;
  v_company_code text;
begin
  insert into document_number_counters (company, doc_type, year, next_seq)
  values (p_company, p_doc_type, v_year, 2)
  on conflict (company, doc_type, year)
  do update set next_seq = document_number_counters.next_seq + 1
  returning next_seq - 1 into v_seq;

  if p_company = 'mayvees' then
    v_type_code := case p_doc_type when 'invoice' then 'I' when 'receipt' then 'R' else upper(p_doc_type) end;
    return 'MV' || v_type_code || '-' || v_year || '-' || lpad(v_seq::text, 4, '0');
  end if;

  v_type_code := case p_doc_type
    when 'invoice' then 'INV'
    when 'receipt' then 'RCP'
    else upper(p_doc_type)
  end;
  v_company_code := case p_company
    when 'forefront' then 'FD'
    when 'fountain' then 'FH'
    else upper(p_company)
  end;

  return v_company_code || '/' || v_type_code || '/' || v_year || '/' || lpad(v_seq::text, 3, '0');
end;
$$;

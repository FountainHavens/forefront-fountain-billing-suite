-- Real sequential document numbers, format <COMPANY>/<TYPE>/<YEAR>/<SEQ>,
-- e.g. FH/INV/2026/001, resetting to 001 each calendar year per
-- (company, doc_type). Previously the on-screen "suggested" number was a
-- random 4-digit guess generated client-side; this replaces it with an
-- atomically-incremented counter so numbers are actually sequential and
-- never collide, at the cost of possible gaps if a staff member starts a
-- document and abandons it (already accepted as fine).
create table document_number_counters (
  company text not null check (company in ('forefront', 'fountain')),
  doc_type text not null check (doc_type in ('invoice', 'receipt')),
  year int not null,
  next_seq int not null default 1,
  primary key (company, doc_type, year)
);

-- No direct client access -- only ever touched through the function below.
alter table document_number_counters enable row level security;

create function next_document_number(p_company text, p_doc_type text)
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

grant execute on function next_document_number(text, text) to authenticated;

-- Real customer records, replacing free-text customer entry. Two DISTINCT
-- auto-generated identifiers (customer_id is the durable reference used in
-- filenames/lookups, customer_code is a short mnemonic) driven by dedicated
-- sequences -- global, not per-company, gaps from abandoned inserts are
-- fine, same acceptance already given for invoice numbers.
create sequence customer_id_seq;
create sequence customer_code_seq;

create table customers (
  id uuid primary key default gen_random_uuid(),
  company text not null check (company in ('forefront', 'fountain')),
  customer_id text not null unique,
  customer_code text not null unique,
  name text not null,
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id)
);

alter table customers enable row level security;

create policy "staff can read customers"
  on customers for select
  using (true);

create policy "staff can insert customers"
  on customers for insert
  with check (auth.uid() = created_by);

create policy "creator or admin can update customers"
  on customers for update
  using (auth.uid() = created_by or is_admin());

create policy "admins can delete customers"
  on customers for delete
  using (is_admin());

create index customers_company_idx on customers (company);

-- Fills customer_id/customer_code before insert so staff never type either
-- (the client only ever sends company/name/created_by). Prefix mirrors
-- BRANDS[company].invPrefix in lib/billing-format.ts -- if a third company
-- is added there later, add its case here too.
create function assign_customer_identifiers()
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
  if new.customer_code is null then
    new.customer_code := prefix || lpad(nextval('customer_code_seq')::text, 4, '0');
  end if;
  return new;
end;
$$;

create trigger customers_assign_identifiers
  before insert on customers
  for each row execute function assign_customer_identifiers();

-- Link documents to the customer record. Nullable -- existing rows and any
-- future free-text edge case stay valid; documents.customer (text) is kept
-- as the denormalized display name so nothing existing changes shape.
alter table documents add column customer_ref_id uuid references customers(id) on delete set null;

-- Persist what today only ever exists inside the generated PDF bytes.
alter table documents add column payment_method text;
alter table documents add column relationship_manager_id uuid references relationship_managers(id);

-- The actual rendered PDF, uploaded to Storage at generation time. Path
-- convention: `${staff_id}/${company}/${doc_type}/${filename}` -- see the
-- storage.objects policies below, which key off the first path segment.
alter table documents add column pdf_path text;

insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do nothing;

create policy "staff can upload own documents"
  on storage.objects for insert
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "read own or admin documents"
  on storage.objects for select
  using (
    bucket_id = 'documents'
    and ((storage.foldername(name))[1] = auth.uid()::text or is_admin())
  );

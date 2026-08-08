-- Link a receipt to the invoice it's paying against (null for invoice rows).
alter table documents add column invoice_ref text;
create index documents_invoice_ref_idx on documents (company, invoice_ref) where invoice_ref is not null;

-- documents previously had only an admin-read-all SELECT policy. Add the
-- staff-own-rows SELECT policy for the staff dashboard. Multiple permissive
-- policies on the same command are OR'd together in Postgres RLS, so this
-- is additive alongside "admins can read all documents", not a replacement.
create policy "staff can read own documents"
  on documents for select
  using (auth.uid() = staff_id);

-- Deliberate, narrow exception: staff SELECT is restricted to their own
-- documents, so a staff member computing "balance owed" on an invoice they
-- raised would only see receipts *they personally* logged against it --
-- if a colleague later collects that payment, RLS hides that receipt and
-- the balance looks stale/too high. This function returns only a sum
-- (never raw rows) for a given company+invoice number, so any staff member
-- can get the correct total paid on an invoice without gaining any general
-- ability to read other staff's document rows.
create function invoice_paid_total(p_company text, p_invoice_ref text)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(amount), 0)
  from documents
  where company = p_company
    and doc_type = 'receipt'
    and invoice_ref = p_invoice_ref;
$$;

grant execute on function invoice_paid_total(text, text) to authenticated;

-- Admin-managed bank accounts, selectable in /generate instead of retyped
-- by staff on every document.
create table bank_accounts (
  id uuid primary key default gen_random_uuid(),
  company text not null check (company in ('forefront', 'fountain')),
  bank_name text not null,
  account_name text not null,
  account_number text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

alter table bank_accounts enable row level security;

create policy "staff can read bank accounts"
  on bank_accounts for select
  using (true);

create policy "admins can insert bank accounts"
  on bank_accounts for insert
  with check (is_admin());

create policy "admins can update bank accounts"
  on bank_accounts for update
  using (is_admin());

create policy "admins can delete bank accounts"
  on bank_accounts for delete
  using (is_admin());

create index bank_accounts_company_idx on bank_accounts (company);

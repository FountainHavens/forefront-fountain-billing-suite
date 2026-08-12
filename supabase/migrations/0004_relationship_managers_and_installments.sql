-- Admin-managed relationship manager list, same shape as bank_accounts:
-- staff read-only, admin CRUD. No update policy -- a name changing is rare
-- enough that delete + re-add is fine, matching bank account edits.
create table relationship_managers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

alter table relationship_managers enable row level security;

create policy "staff can read relationship managers"
  on relationship_managers for select
  using (true);

create policy "admins can insert relationship managers"
  on relationship_managers for insert
  with check (is_admin());

create policy "admins can delete relationship managers"
  on relationship_managers for delete
  using (is_admin());

-- Planned installment schedule for an invoice. Deliberately separate from
-- actual payments -- money received is still tracked purely via receipts
-- (documents.invoice_ref + invoice_paid_total()), so there's only ever one
-- source of truth for "how much has been paid." This table is just the plan.
create table invoice_installments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references documents(id) on delete cascade,
  installment_number int not null,
  amount numeric not null check (amount > 0),
  due_date date not null,
  created_at timestamptz not null default now(),
  unique (invoice_id, installment_number)
);

alter table invoice_installments enable row level security;

-- Visibility cascades from the parent invoice's own RLS (staff-own /
-- admin-all): this EXISTS check runs under the querying user's own
-- permissions against `documents`, so it only matches if they could already
-- see that invoice row directly.
create policy "read installments of visible invoices"
  on invoice_installments for select
  using (exists (select 1 from documents d where d.id = invoice_id));

create policy "manage installments on own invoices"
  on invoice_installments for all
  using (
    exists (select 1 from documents d where d.id = invoice_id and d.staff_id = auth.uid())
    or is_admin()
  );

create index invoice_installments_invoice_id_idx on invoice_installments (invoice_id);

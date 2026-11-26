-- Fountain/Forefront's invoices and receipts never persisted a real
-- line-item description anywhere -- only the total ever existed outside
-- the original PDF's bytes (mayvees_document_items, added in 0023, covers
-- only Mayvees). Statements for these two companies could therefore only
-- ever show a generic "Invoice — {unit}" / "Payment received — {method}"
-- line, never the real description. This is the same table shape as
-- mayvees_document_items, minus the quantity/unit_price columns Fountain/
-- Forefront's generate form never collects (description + one total
-- amount per line only).
--
-- References documents_all, not the documents view (renamed in 0024) --
-- Postgres foreign keys can't target a view.
create table document_items (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents_all(id) on delete cascade,
  description text not null,
  amount_minor bigint not null check (amount_minor > 0),
  sort_order int not null,
  created_at timestamptz not null default now()
);

alter table document_items enable row level security;

create policy "staff can read document items"
  on document_items for select
  using (auth.uid() is not null);

create policy "staff can insert document items"
  on document_items for insert
  with check (auth.uid() is not null);

create policy "staff can delete document items"
  on document_items for delete
  using (auth.uid() is not null);

create index document_items_document_id_idx on document_items (document_id);

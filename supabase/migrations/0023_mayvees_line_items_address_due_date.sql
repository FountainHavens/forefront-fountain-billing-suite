-- The client's approved Mayvees design (invoice + receipt) shows a real
-- Quantity/Price/Total breakdown per line, a client address under Bill To,
-- and a Due Date on invoices -- none of which this app captured as real
-- data. Adding them for real rather than fabricating placeholder values.

alter table mayvees_customers add column address text;
alter table mayvees_documents add column due_date date;

-- Persisted per-document line items with quantity/unit price, so a
-- regenerated/reconstructed Mayvees document can show the real breakdown
-- (not just a single summarizing line, the fallback every other document
-- in this app still uses when its original PDF isn't on file).
create table mayvees_document_items (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references mayvees_documents(id) on delete cascade,
  description text not null,
  quantity numeric not null check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor > 0),
  line_total_minor bigint not null check (line_total_minor > 0),
  sort_order int not null,
  created_at timestamptz not null default now()
);

alter table mayvees_document_items enable row level security;

create policy "staff can read mayvees document items"
  on mayvees_document_items for select
  using (auth.uid() is not null);

create policy "staff can insert mayvees document items"
  on mayvees_document_items for insert
  with check (auth.uid() is not null);

create policy "staff can delete mayvees document items"
  on mayvees_document_items for delete
  using (auth.uid() is not null);

create index mayvees_document_items_document_id_idx on mayvees_document_items (document_id);

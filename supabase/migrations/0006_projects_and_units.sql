-- Reconcile customers' identity key with the client's own numbering scheme:
-- (company, client_id), not a bare global-unique customer_id. Table is
-- currently empty, so no data migration is needed for this constraint swap.
alter table customers drop constraint customers_customer_id_key;
alter table customers add constraint customers_company_customer_id_key unique (company, customer_id);

alter table customers add column also_known_as text;
alter table customers add column phone text;
alter table customers add column email text;

-- Admin-managed project list (e.g. "Trimnell Tower", "Jasmine Villa") --
-- same shape as bank_accounts/relationship_managers: staff read-only, admin CRUD.
create table projects (
  id uuid primary key default gen_random_uuid(),
  company text not null check (company in ('forefront', 'fountain')),
  name text not null,
  prefix text,
  created_at timestamptz not null default now(),
  unique (company, name)
);

alter table projects enable row level security;

create policy "staff can read projects"
  on projects for select
  using (true);

create policy "admins can insert projects"
  on projects for insert
  with check (is_admin());

create policy "admins can update projects"
  on projects for update
  using (is_admin());

create policy "admins can delete projects"
  on projects for delete
  using (is_admin());

-- A sold/allocated unit, linking a customer to a project. A customer can own
-- several units (across one or more projects) -- multiple rows, one
-- customers.id. Staff can add units (a new sale), same insert/update
-- ownership pattern as the customers table itself.
create table units (
  id uuid primary key default gen_random_uuid(),
  company text not null check (company in ('forefront', 'fountain')),
  customer_id uuid not null references customers(id) on delete restrict,
  project_id uuid references projects(id),
  unit_code text not null,
  unit_type text,
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id),
  unique (company, unit_code)
);

alter table units enable row level security;

create policy "staff can read units"
  on units for select
  using (true);

create policy "staff can insert units"
  on units for insert
  with check (auth.uid() = created_by);

create policy "creator or admin can update units"
  on units for update
  using (auth.uid() = created_by or is_admin());

create policy "admins can delete units"
  on units for delete
  using (is_admin());

create index units_customer_id_idx on units (customer_id);

-- Optional link from a generated document to the specific unit it bills for.
alter table documents add column unit_id uuid references units(id);

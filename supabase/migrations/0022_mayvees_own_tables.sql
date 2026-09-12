-- Mayvees gets its own dedicated tables instead of sharing customers/units/
-- documents/invoice_installments/customer_id_counters/document_number_counters
-- with the two property developers. A facility manager and two property
-- developers are different business shapes; forcing all three through one
-- shared auto-increment identity scheme is exactly what produced the ID-drift
-- bug in the previous import (real occupants landed as MV-CUS-010..017
-- instead of a clean 001..008). Mayvees' customer ID is now authoritative --
-- supplied directly (from the client's own list, or typed by staff), never
-- app-assigned.

create table mayvees_customers (
  id uuid primary key default gen_random_uuid(),
  client_id text not null unique,
  name text not null,
  email text,
  phone text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

alter table mayvees_customers enable row level security;

create policy "staff can read mayvees customers"
  on mayvees_customers for select
  using (auth.uid() is not null);

create policy "staff can insert mayvees customers"
  on mayvees_customers for insert
  with check (auth.uid() = created_by);

create policy "staff can update mayvees customers"
  on mayvees_customers for update
  using (auth.uid() is not null);

create policy "staff can delete mayvees customers"
  on mayvees_customers for delete
  using (auth.uid() is not null);

-- A physical building Mayvees manages. Unit code kept exactly as given by
-- the client (e.g. "JVS-001"). The owner (a Fountain Havens customer) is
-- deliberately NOT a stored column here -- it's resolved live by joining
-- unit_code against Fountain's own `units` table, so it can never go stale.
create table mayvees_units (
  id uuid primary key default gen_random_uuid(),
  unit_code text not null unique,
  unit_type text,
  project_name text,
  occupant_customer_id uuid references mayvees_customers(id),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

alter table mayvees_units enable row level security;

create policy "staff can read mayvees units"
  on mayvees_units for select
  using (auth.uid() is not null);

create policy "staff can insert mayvees units"
  on mayvees_units for insert
  with check (auth.uid() = created_by);

create policy "staff can update mayvees units"
  on mayvees_units for update
  using (auth.uid() is not null);

create policy "staff can delete mayvees units"
  on mayvees_units for delete
  using (auth.uid() is not null);

create table mayvees_documents (
  id uuid primary key default gen_random_uuid(),
  doc_type text not null check (doc_type in ('invoice', 'receipt')),
  number text not null unique,
  customer_ref_id uuid not null references mayvees_customers(id),
  customer text not null,
  unit_id uuid references mayvees_units(id),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null,
  invoice_id uuid references mayvees_documents(id),
  payment_method text,
  billing_period text,
  pdf_path text,
  staff_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

alter table mayvees_documents enable row level security;

create policy "staff can read mayvees documents"
  on mayvees_documents for select
  using (auth.uid() is not null);

create policy "staff can insert mayvees documents"
  on mayvees_documents for insert
  with check (auth.uid() = staff_id);

create policy "staff can update mayvees documents"
  on mayvees_documents for update
  using (auth.uid() is not null);

create policy "staff can delete mayvees documents"
  on mayvees_documents for delete
  using (auth.uid() is not null);

create function enforce_mayvees_invoice_id_targets_invoice()
returns trigger language plpgsql as $$
begin
  if new.invoice_id is not null and not exists (
    select 1 from mayvees_documents where id = new.invoice_id and doc_type = 'invoice'
  ) then
    raise exception 'invoice_id must reference a mayvees_documents row with doc_type = invoice';
  end if;
  return new;
end;
$$;
create trigger mayvees_documents_invoice_id_must_reference_invoice
  before insert or update on mayvees_documents
  for each row execute function enforce_mayvees_invoice_id_targets_invoice();

create table mayvees_invoice_installments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references mayvees_documents(id),
  installment_number int not null,
  amount_minor bigint not null check (amount_minor > 0),
  due_date date not null
);

alter table mayvees_invoice_installments enable row level security;

create policy "staff can read mayvees installments"
  on mayvees_invoice_installments for select
  using (auth.uid() is not null);

create policy "staff can insert mayvees installments"
  on mayvees_invoice_installments for insert
  with check (auth.uid() is not null);

create policy "staff can delete mayvees installments"
  on mayvees_invoice_installments for delete
  using (auth.uid() is not null);

-- Own numbering counter, own sequence -- MVI-YYYY-NNNN / MVR-YYYY-NNNN,
-- same format the shared next_document_number() already produced for
-- Mayvees, now scoped to a dedicated table. Starts fresh at 1: the only
-- documents ever issued under the old shared-table design were this
-- session's own test artifacts, being deleted below, not real business
-- records.
create table mayvees_document_counters (
  doc_type text primary key check (doc_type in ('invoice', 'receipt')),
  next_seq int not null default 1
);

alter table mayvees_document_counters enable row level security;

create function next_mayvees_document_number(p_doc_type text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_year int := extract(year from now())::int;
  v_seq int;
  v_type_code text;
begin
  insert into mayvees_document_counters (doc_type, next_seq)
  values (p_doc_type, 2)
  on conflict (doc_type)
  do update set next_seq = mayvees_document_counters.next_seq + 1
  returning next_seq - 1 into v_seq;

  v_type_code := case p_doc_type when 'invoice' then 'I' when 'receipt' then 'R' else upper(p_doc_type) end;
  return 'MV' || v_type_code || '-' || v_year || '-' || lpad(v_seq::text, 4, '0');
end;
$$;

-- Same derived balance/status shape as invoice_status, computed over
-- Mayvees' own tables. No starting-balance waterfall -- Mayvees has no
-- starting-balance concept (not requested, no column to net against).
create view mayvees_invoice_status with (security_invoker = true) as
select
  inv.id as invoice_id,
  inv.number,
  inv.customer_ref_id,
  inv.amount_minor as invoice_total_minor,
  coalesce(r.paid_minor, 0) as amount_paid_minor,
  inv.amount_minor - coalesce(r.paid_minor, 0) as balance_minor,
  case
    when coalesce(r.paid_minor, 0) <= 0 then 'unpaid'
    when coalesce(r.paid_minor, 0) >= inv.amount_minor then 'paid'
    else 'partly_paid'
  end as status,
  coalesce(p.plan_total_minor, 0) as plan_total_minor,
  (p.plan_total_minor is null or p.plan_total_minor = inv.amount_minor) as plan_matches_total,
  coalesce(p.expected_to_date_minor, 0) as expected_to_date_minor,
  coalesce(r.paid_minor, 0) >= coalesce(p.expected_to_date_minor, 0) as on_track,
  greatest(coalesce(p.expected_to_date_minor, 0) - coalesce(r.paid_minor, 0), 0) as short_by_minor
from mayvees_documents inv
left join (
  select invoice_id, sum(amount_minor) as paid_minor
  from mayvees_documents where doc_type = 'receipt'
  group by invoice_id
) r on r.invoice_id = inv.id
left join (
  select invoice_id,
    sum(amount_minor) as plan_total_minor,
    sum(amount_minor) filter (where due_date <= current_date) as expected_to_date_minor
  from mayvees_invoice_installments
  group by invoice_id
) p on p.invoice_id = inv.id
where inv.doc_type = 'invoice';

grant select on mayvees_invoice_status to authenticated;

-- Data migration: retire the old shared-table Mayvees rows (wrong ID
-- scheme, wrong table) and load the authoritative list.
do $$
declare
  v_admin uuid;
begin
  select created_by into v_admin from units where unit_code = 'JV-005' and company = 'mayvees' limit 1;

  insert into mayvees_customers (client_id, name, email, phone, created_by) values
    ('MV-CUS-001', 'Mr. John Akinremi', 'akinremijohn@gmail.com', '08033255852', v_admin),
    ('MV-CUS-002', 'Mr. Olumide Shoyombo', 'olumidesoyombo@yahoo.com', '08023227212', v_admin),
    ('MV-CUS-003', 'Mr. Michael Oloruntoba', 'micaeloloruntoba@yahoo.com', '08033070900', v_admin),
    ('MV-CUS-004', 'Mr. Stanley Nzekwe', 'stannzekwe79@gmail.com', '08022748279', v_admin),
    ('MV-CUS-005', 'Mr. Olasijibomi Ojuola', 'greatestsijidj@yahoo.com', '08068496691', v_admin),
    ('MV-CUS-006', 'Mr. Olamidayo Akinsete', 'akinseteolamidayo@yahoo.com', '08170274092', v_admin),
    ('MV-CUS-007', 'Mr. Bobo Ademide', 'uakpapunam@icloud.com', '081041120225', v_admin),
    ('MV-CUS-008', 'Mrs. Folakemi Bamigbade', 'benaiahhome@gmail.com', '+1(410)2625945', v_admin);

  insert into mayvees_units (unit_code, unit_type, project_name, occupant_customer_id, created_by)
  select u.unit_code, u.unit_type, 'Jasmine Villa', c.id, v_admin
  from (values
    ('JVS-001', 'Fully Detached with 2 BQs', 'MV-CUS-001'),
    ('JVS-002', 'Fully Detached with 2 BQs', 'MV-CUS-002'),
    ('JVS-003', 'Fully Detached with 2 BQs', 'MV-CUS-003'),
    ('JVS-004', 'Fully Detached with 2 BQs', 'MV-CUS-004'),
    ('JVS-005', 'Semi Detached with 2 BQs', 'MV-CUS-005'),
    ('JVS-006', 'Semi Detached with 2 BQs', 'MV-CUS-006'),
    ('JVS-007', 'Semi Detached with 2 BQs', 'MV-CUS-007'),
    ('JVS-008', 'Semi Detached with 2 BQs', 'MV-CUS-008')
  ) as u(unit_code, unit_type, client_id)
  join mayvees_customers c on c.client_id = u.client_id;
end $$;

-- Test artifacts from building/verifying the Mayvees flow this session --
-- not real business records. Their Storage PDF objects are removed
-- separately (via the Storage API, not plain SQL).
delete from invoice_installments where invoice_id in (
  select id from documents where company = 'mayvees'
);
delete from documents where company = 'mayvees';
delete from units where company = 'mayvees';

-- Superseded by the live unit_code join against Fountain's own `units` --
-- no more stored occupant pointer on the shared table. Must drop before
-- deleting the old mayvees customers below, since Fountain's own unit rows
-- (JVS-001..006) still reference them here.
alter table units drop column occupant_customer_id;

-- The old shared-table Mayvees customers (wrong ID scheme -- superseded by
-- mayvees_customers above).
delete from customers where company = 'mayvees';

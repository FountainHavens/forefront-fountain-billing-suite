-- Staff/admin profile, one row per Supabase Auth user.
-- Staff accounts are created manually (Auth user + matching profiles row) via
-- Supabase Studio -- there is no public signup or in-app invite flow.
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('staff', 'admin')),
  full_name text not null
);

alter table profiles enable row level security;

create function is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from profiles where id = auth.uid() and role = 'admin'
  );
$$;

create policy "read own profile"
  on profiles for select
  using (auth.uid() = id);

create policy "admins can read all profiles"
  on profiles for select
  using (is_admin());

-- Append-only audit log of every invoice/receipt generated. No update or
-- delete policy exists for this table anywhere below -- with RLS enabled,
-- the absence of such a policy denies those operations to every role
-- (including admin) through the normal client. Only the service-role key
-- (server-only, never shipped to the client) can bypass this.
create table documents (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references auth.users(id),
  company text not null check (company in ('forefront', 'fountain')),
  doc_type text not null check (doc_type in ('invoice', 'receipt')),
  number text not null,
  customer text not null,
  amount numeric not null,
  currency text not null check (currency in ('NGN', 'USD')),
  created_at timestamptz not null default now()
);

alter table documents enable row level security;

create policy "staff can insert own documents"
  on documents for insert
  with check (auth.uid() = staff_id);

create policy "admins can read all documents"
  on documents for select
  using (is_admin());

create index documents_created_at_idx on documents (created_at desc);
create index documents_staff_id_idx on documents (staff_id);
create index documents_company_idx on documents (company);

-- Mayvees projects were a bare free-text column on each unit
-- (mayvees_units.project_name) -- no real entity behind it, no code, and
-- no way to add one except editing the database directly. This gives
-- Mayvees the same real project-with-a-code structure Fountain/Forefront
-- already have (see 0006_projects_and_units.sql's `projects` table), as
-- its own separate table rather than a shared one -- matching this app's
-- existing pattern of Mayvees having its own fully separate schema
-- throughout.
--
-- References mayvees_units_all, not the mayvees_units view (renamed in
-- 0024) -- Postgres foreign keys can't target a view, and DDL (add
-- column/drop column) can't run against one either.

create table mayvees_projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  prefix text not null,
  created_at timestamptz not null default now(),
  unique (name),
  unique (prefix)
);

alter table mayvees_projects enable row level security;

create policy "staff can read mayvees projects"
  on mayvees_projects for select
  using (auth.uid() is not null);

create policy "staff can insert mayvees projects"
  on mayvees_projects for insert
  with check (auth.uid() is not null);

alter table mayvees_units_all add column project_id uuid references mayvees_projects(id);

-- Backfill: every distinct existing project_name becomes a real project
-- row, with its code derived from the "{PREFIX}-{number}" unit_code
-- convention already used everywhere else in this app (e.g. JVS-001 ->
-- prefix JVS) -- falls back to the project name itself only for a unit
-- whose code doesn't follow that pattern (legacy/test data).
do $$
declare
  rec record;
  proj_id uuid;
  derived_prefix text;
begin
  for rec in
    select distinct project_name from mayvees_units_all where project_name is not null
  loop
    select split_part(unit_code, '-', 1) into derived_prefix
    from mayvees_units_all
    where project_name = rec.project_name
    order by unit_code
    limit 1;

    insert into mayvees_projects (name, prefix)
    values (rec.project_name, coalesce(nullif(derived_prefix, ''), rec.project_name))
    returning id into proj_id;

    update mayvees_units_all set project_id = proj_id where project_name = rec.project_name;
  end loop;
end $$;

-- Nothing in the app ever wrote to this column (confirmed: only ever
-- read, never set, anywhere in the codebase) -- safe to drop outright
-- now that every existing row has been migrated to project_id above.
-- mayvees_units is `select *`, so it picks up this column's removal (and
-- project_id's addition above) automatically, no view changes needed.
alter table mayvees_units_all drop column project_name;

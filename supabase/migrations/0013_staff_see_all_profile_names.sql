-- Follow-on to 0012: the dashboard's "Staff" column needs everyone's name,
-- not just the viewer's own -- profiles was still restricted to
-- "read own profile" (plus admins reading all). Every document is now
-- fully visible to every staff member, so the name of who raised it must
-- be too, or it just shows a raw UUID.
drop policy "read own profile" on profiles;
drop policy "admins can read all profiles" on profiles;

create policy "everyone can read all profiles"
  on profiles for select
  using (true);

-- CRITICAL SECURITY FIX. Every one of these "staff can read/update/delete
-- X" policies was written as bare `using (true)` -- meaning ANY connection
-- using only the public anon key (embedded in every page load, not a
-- secret) could read or mutate this data with zero login. Confirmed live:
-- an unauthenticated curl request with only the anon key successfully
-- deleted a real document row. None of these were ever meant to apply to
-- the anon role -- "staff" always meant "a logged-in user" -- this was
-- simply missing from every policy that used using(true) instead of
-- checking auth.uid().
--
-- Fix: require auth.uid() is not null on every one of them. Admin-gated
-- policies (is_admin()) were already safe since is_admin() is false for
-- auth.uid() = null.

drop policy "staff can read bank accounts" on bank_accounts;
create policy "staff can read bank accounts"
  on bank_accounts for select
  using (auth.uid() is not null);

drop policy "staff can read customers" on customers;
create policy "staff can read customers"
  on customers for select
  using (auth.uid() is not null);

drop policy "staff can update customers" on customers;
create policy "staff can update customers"
  on customers for update
  using (auth.uid() is not null);

drop policy "staff can delete customers" on customers;
create policy "staff can delete customers"
  on customers for delete
  using (auth.uid() is not null);

drop policy "staff can read relationship managers" on relationship_managers;
create policy "staff can read relationship managers"
  on relationship_managers for select
  using (auth.uid() is not null);

drop policy "staff can read projects" on projects;
create policy "staff can read projects"
  on projects for select
  using (auth.uid() is not null);

drop policy "staff can read units" on units;
create policy "staff can read units"
  on units for select
  using (auth.uid() is not null);

drop policy "everyone can read all profiles" on profiles;
create policy "everyone can read all profiles"
  on profiles for select
  using (auth.uid() is not null);

drop policy "staff can read all documents" on documents;
create policy "staff can read all documents"
  on documents for select
  using (auth.uid() is not null);

drop policy "staff can delete documents" on documents;
create policy "staff can delete documents"
  on documents for delete
  using (auth.uid() is not null);

-- Storage: the "documents" bucket's read policy was still on the OLD
-- (pre-migration-0012) model -- only the uploader or an admin could read
-- an object, which is why a staff member viewing another staff member's
-- receipt saw "no stored copy" even though the real PDF existed. Fixes
-- that report directly. Also adds a delete policy -- there wasn't one at
-- all before, so DeleteDocumentButton's storage.remove() call has always
-- failed silently, leaving PDFs orphaned in Storage after their ledger
-- row was deleted.
drop policy "read own or admin documents" on storage.objects;
create policy "staff can read all documents"
  on storage.objects for select
  using (bucket_id = 'documents' and auth.uid() is not null);

create policy "staff can delete documents"
  on storage.objects for delete
  using (bucket_id = 'documents' and auth.uid() is not null);

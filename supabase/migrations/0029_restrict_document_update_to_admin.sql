-- SECURITY FIX. "staff can update documents"/"staff can update mayvees
-- documents" (0025, 0022) and the storage UPDATE policy (0026) were created
-- with `using (auth.uid() is not null)` -- any authenticated staff member,
-- not just admins. But editing an already-posted invoice/receipt is meant
-- to be admin-only: app/api/documents/route.ts's PATCH handler checks
-- profile.role === 'admin' and returns 403 otherwise, and the Edit link on
-- the invoice/receipt detail pages only renders for isAdmin. That app-layer
-- check was the ONLY thing enforcing this -- any staff member could call
-- Supabase directly (the anon key is public by design) with their own
-- session and edit any document, bypassing the app entirely.
--
-- Scoped to documents/mayvees_documents and their storage objects only.
-- customers/units intentionally keep staff-level update access (see 0014's
-- "staff parity" migration and the customer-edit UI, which has no isAdmin
-- gate at all) -- that was never an app-layer admin-only feature, so there
-- is nothing to restrict there.

drop policy "staff can update documents" on documents_all;
create policy "admins can update documents"
  on documents_all for update
  using (is_admin());

drop policy "staff can update mayvees documents" on mayvees_documents_all;
create policy "admins can update mayvees documents"
  on mayvees_documents_all for update
  using (is_admin());

drop policy "staff can update documents" on storage.objects;
create policy "admins can update documents"
  on storage.objects for update
  using (bucket_id = 'documents' and is_admin());

-- storage.objects never had an UPDATE policy on the documents bucket --
-- only insert/select/delete existed (0005/0015). Nothing ever needed to
-- overwrite an existing object until the new edit-a-document feature's
-- re-upload with upsert:true, which internally performs an UPDATE.
-- Confirmed live: the first real edit attempt got a 403 "new row violates
-- row-level security policy" from Storage on the upload, even though the
-- app-level PATCH succeeded -- same class of bug as documents' missing
-- UPDATE policy fixed for soft-delete. Matches the existing broad
-- staff/admin parity already granted for select/delete on this bucket
-- (0015), not just the uploader's own folder, since an admin editing
-- someone else's invoice needs to overwrite a PDF they didn't upload.
create policy "staff can update documents"
  on storage.objects for update
  using (bucket_id = 'documents' and auth.uid() is not null);

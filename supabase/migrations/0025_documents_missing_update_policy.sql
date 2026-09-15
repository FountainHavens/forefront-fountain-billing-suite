-- documents (renamed to documents_all in 0024) never had an UPDATE policy
-- at all -- it only ever needed insert/select/delete, since nothing in the
-- app updated an existing document until the soft-delete feature just
-- added one. Without this, the new soft-delete UPDATE silently affects
-- zero rows under RLS (no error, no effect) for every non-service-role
-- user -- confirmed live: the Delete button showed its confirmation and
-- redirected as if it worked, but the row's deleted_at never changed.
create policy "staff can update documents"
  on documents_all for update
  using (auth.uid() is not null);

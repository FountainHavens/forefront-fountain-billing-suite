-- documents was deliberately append-only (no delete policy for any role,
-- including admin) to keep the audit log immutable. Relaxed on explicit
-- request: admins can now delete a document outright, matching the
-- admin-only delete pattern already used for customers/bank_accounts/
-- relationship_managers. Staff still cannot delete (no policy for them).
-- invoice_installments cascades automatically via its existing FK.
create policy "admins can delete documents"
  on documents for delete
  using (is_admin());

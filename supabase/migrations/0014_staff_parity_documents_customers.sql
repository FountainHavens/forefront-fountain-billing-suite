-- Staff get the same delete/update rights as admin on documents (invoices +
-- receipts) and customers -- previously these three were the one place
-- staff and admin diverged. Read access was already equal for both roles;
-- this removes the remaining is_admin()/created_by gates.

drop policy "admins can delete documents" on documents;
create policy "staff can delete documents"
  on documents for delete
  using (true);

drop policy "creator or admin can update customers" on customers;
create policy "staff can update customers"
  on customers for update
  using (true);

drop policy "admins can delete customers" on customers;
create policy "staff can delete customers"
  on customers for delete
  using (true);

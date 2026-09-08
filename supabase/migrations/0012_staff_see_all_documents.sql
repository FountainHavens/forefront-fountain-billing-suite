-- Staff no longer see only documents they personally created -- every
-- logged-in user (staff or admin) sees every invoice/receipt, matching the
-- read access staff already have on customers/units/bank_accounts/
-- relationship_managers. A customer's balance must look identical no
-- matter who's viewing it; siloing SELECT per staff_id defeated that.
--
-- Write access is unchanged: staff can still only INSERT their own rows
-- (staff_id = auth.uid(), enforced by the existing insert policy), and only
-- admins can UPDATE/DELETE (migration 0011). This is a read-visibility
-- change only -- staff_id still correctly attributes who generated what.
drop policy "staff can read own documents" on documents;

-- The old admin-only read policy is now redundant (the new policy below
-- already covers admins too) -- dropped to avoid two policies implying a
-- distinction that no longer exists.
drop policy "admins can read all documents" on documents;

create policy "staff can read all documents"
  on documents for select
  using (true);

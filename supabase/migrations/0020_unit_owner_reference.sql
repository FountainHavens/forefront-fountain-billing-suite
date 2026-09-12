-- Tracks a unit's actual owner/landlord -- a real customer, but often in a
-- *different* company's customer list than the unit itself (e.g. a Mayvees-
-- managed unit whose owner is a Fountain Havens customer who originally
-- bought it). Nullable: not every unit has a known owner on file.
alter table units add column owner_customer_id uuid references customers(id);

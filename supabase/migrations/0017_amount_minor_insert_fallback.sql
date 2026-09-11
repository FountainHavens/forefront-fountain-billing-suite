-- 0016 made amount_minor NOT NULL, but no app code writes it yet (the
-- cutover is deliberately deferred) -- every current insert only sets
-- `amount`. Without this, every real invoice/receipt generation in
-- production would start failing immediately. This trigger derives
-- amount_minor from amount whenever the caller doesn't provide it, so old
-- and new code paths both keep working during the transition.
create or replace function documents_default_amount_minor()
returns trigger language plpgsql as $$
begin
  if new.amount_minor is null then
    new.amount_minor := round(new.amount * 100)::bigint;
  end if;
  return new;
end;
$$;

create trigger documents_set_amount_minor
  before insert on documents
  for each row execute function documents_default_amount_minor();

create or replace function invoice_installments_default_amount_minor()
returns trigger language plpgsql as $$
begin
  if new.amount_minor is null then
    new.amount_minor := round(new.amount * 100)::bigint;
  end if;
  return new;
end;
$$;

create trigger invoice_installments_set_amount_minor
  before insert on invoice_installments
  for each row execute function invoice_installments_default_amount_minor();

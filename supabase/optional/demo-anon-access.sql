-- ===========================================================================
-- OPTIONAL — EVALUATION ONLY
-- ===========================================================================
-- The UI does not implement sign-in yet. Run this script ONLY in a
-- throw-away Supabase project if you want to evaluate the cloud adapter before
-- Supabase Auth is wired up. It is NOT suitable for production or real data.
--
-- Deliberately NOT in supabase/migrations/, so `supabase db push` never applies
-- it. Run it manually in the SQL editor.
--
-- What it grants:
--   * anonymous SELECT on business tables (the app has to read them);
--   * anonymous write access to partners and document metadata only;
--   * anonymous EXECUTE on the stock/catalogue functions, which enforce every
--     business rule and audit entry.
--
-- It deliberately does NOT grant direct write access to products, identifiers,
-- transactions, inventory_movements, inventory_balances, audit_logs or
-- transaction_counters. Anonymous users therefore cannot forge stock, skip
-- audit logging, or bypass the identifier/vendor-code rules.
--
-- When authentication is implemented, delete these policies and grants.
-- ===========================================================================

grant usage on schema public to anon;

grant select on
  warehouses,
  identifier_types,
  products,
  product_identifiers,
  product_suppliers,
  suppliers,
  buyers,
  transactions,
  transaction_items,
  inventory_movements,
  inventory_balances,
  documents
to anon;

grant insert, update, delete on suppliers, buyers to anon;
grant insert, delete on documents to anon;

grant select on transaction_overview to anon;

grant execute on function create_transaction(text, date, uuid, uuid, uuid, uuid, text, jsonb) to anon;
grant execute on function receive_purchase(uuid) to anon;
grant execute on function dispatch_sale(uuid) to anon;
grant execute on function complete_transfer(uuid) to anon;
grant execute on function cancel_transaction(uuid) to anon;
grant execute on function save_product(jsonb, uuid) to anon;
grant execute on function search_identifiers(text) to anon;
grant execute on function list_inventory_movements(uuid, uuid, text, integer) to anon;

-- Read-only policies ---------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'warehouses', 'identifier_types', 'products', 'product_identifiers',
    'product_suppliers', 'suppliers', 'buyers', 'transactions',
    'transaction_items', 'inventory_movements', 'inventory_balances', 'documents'
  ]
  loop
    execute format(
      'create policy %I on %I for select to anon using (true)',
      'demo anon read ' || t, t
    );
  end loop;
end;
$$;

-- Limited anonymous writes used by the UI without authentication.
create policy "demo anon suppliers insert"
  on suppliers for insert to anon with check (true);
create policy "demo anon suppliers update"
  on suppliers for update to anon using (true) with check (true);
create policy "demo anon suppliers delete"
  on suppliers for delete to anon using (true);

create policy "demo anon buyers insert"
  on buyers for insert to anon with check (true);
create policy "demo anon buyers update"
  on buyers for update to anon using (true) with check (true);
create policy "demo anon buyers delete"
  on buyers for delete to anon using (true);

create policy "demo anon documents insert"
  on documents for insert to anon with check (true);
create policy "demo anon documents delete"
  on documents for delete to anon using (true);

-- Storage: view and upload documents, and remove them when deleted in the app.
create policy "demo anon documents read"
  on storage.objects for select to anon
  using (bucket_id = 'documents');

create policy "demo anon documents upload"
  on storage.objects for insert to anon
  with check (bucket_id = 'documents');

create policy "demo anon documents remove"
  on storage.objects for delete to anon
  using (bucket_id = 'documents');

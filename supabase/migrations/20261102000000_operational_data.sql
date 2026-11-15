-- ===========================================================================
-- Operational data: vendor, demo markers, archive, import, demo removal
-- ===========================================================================
-- Additive migration. Existing tables, constraints and relationships are kept.
--   * products.vendor preserves the VENDOR column from source spreadsheets.
--   * is_demo explicitly marks rows created by the fictional seed. Nothing is
--     inferred from names or descriptions.
--   * import_products() inserts a confirmed batch atomically.
--   * remove_demo_data() deletes only is_demo rows and refuses to break user
--     transactions that reference demo records.
-- ===========================================================================

alter table products add column vendor text;
alter table products add column is_demo boolean not null default false;
alter table suppliers add column is_demo boolean not null default false;
alter table buyers add column is_demo boolean not null default false;
alter table transactions add column is_demo boolean not null default false;
alter table documents add column is_demo boolean not null default false;

create index products_is_demo_idx on products (is_demo) where is_demo;
create index transactions_is_demo_idx on transactions (is_demo) where is_demo;

-- ---------------------------------------------------------------------------
-- save_product gains vendor support without duplicating the 0002 logic
-- ---------------------------------------------------------------------------
alter function save_product(jsonb, uuid) rename to save_product_core;

create or replace function save_product(p_payload jsonb, p_product uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  v_id := save_product_core(p_payload, p_product);

  update products
     set vendor = nullif(btrim(coalesce(p_payload ->> 'vendor', '')), '')
   where id = v_id;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Archive / restore a product without deleting history
-- ---------------------------------------------------------------------------
create or replace function set_product_active(p_product uuid, p_active boolean)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update products
     set is_active = p_active,
         updated_at = now()
   where id = p_product;

  if not found then
    raise exception 'Product not found' using errcode = 'P0001';
  end if;

  insert into audit_logs (action, entity_type, entity_id, details)
  values (
    case when p_active then 'product.restored' else 'product.archived' end,
    'product',
    p_product::text,
    jsonb_build_object('active', p_active)
  );

  return p_product;
end;
$$;

-- ---------------------------------------------------------------------------
-- Atomic product import
-- ---------------------------------------------------------------------------
-- The whole JSON array is one PL/pgSQL call, so any duplicate code, identifier
-- or supplier code rolls the entire batch back. Rows are never overwritten:
-- save_product is always called with p_product = null.
-- ---------------------------------------------------------------------------
create or replace function import_products(p_items jsonb)
returns setof uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_item jsonb;
  v_id uuid;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Import payload must be a JSON array' using errcode = 'P0001';
  end if;

  if jsonb_array_length(p_items) = 0 then
    return;
  end if;

  if jsonb_array_length(p_items) > 500 then
    raise exception 'A single import is limited to 500 products' using errcode = 'P0001';
  end if;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_id := save_product(v_item, null);
    return next v_id;
  end loop;

  insert into audit_logs (action, entity_type, details)
  values ('products.imported', 'product', jsonb_build_object('count', jsonb_array_length(p_items)));
end;
$$;

-- ---------------------------------------------------------------------------
-- Demo data summary: counts, exact record labels and removal blockers
-- ---------------------------------------------------------------------------
create or replace function demo_data_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_products integer;
  v_suppliers integer;
  v_buyers integer;
  v_transactions integer;
  v_movements integer;
  v_documents integer;
  v_blockers text[] := array[]::text[];
  v_user_items integer;
  v_user_parties integer;
  v_user_docs integer;
begin
  select count(*) into v_products from products where is_demo;
  select count(*) into v_suppliers from suppliers where is_demo;
  select count(*) into v_buyers from buyers where is_demo;
  select count(*) into v_transactions from transactions where is_demo;
  select count(*) into v_documents from documents where is_demo;

  select count(*) into v_movements
    from inventory_movements m
    join transactions t on t.id = m.transaction_id
   where t.is_demo;

  select count(*) into v_user_items
    from transaction_items i
    join transactions t on t.id = i.transaction_id
    join products p on p.id = i.product_id
   where not t.is_demo and p.is_demo;

  select count(*) into v_user_parties
    from transactions t
    left join suppliers s on s.id = t.supplier_id
    left join buyers b on b.id = t.buyer_id
   where not t.is_demo
     and ((s.id is not null and s.is_demo) or (b.id is not null and b.is_demo));

  select count(*) into v_user_docs
    from documents d
    join transactions t on t.id = d.transaction_id
   where not d.is_demo and t.is_demo;

  if v_user_items > 0 then
    v_blockers := array_append(v_blockers,
      format('%s line(s) in your own transactions use demo products. Correct those transactions first.', v_user_items));
  end if;
  if v_user_parties > 0 then
    v_blockers := array_append(v_blockers,
      format('%s of your transactions use a demo supplier or buyer. Correct those transactions first.', v_user_parties));
  end if;
  if v_user_docs > 0 then
    v_blockers := array_append(v_blockers,
      format('%s document(s) you uploaded are attached to demo transactions. Move or delete them first.', v_user_docs));
  end if;

  return jsonb_build_object(
    'products', v_products,
    'suppliers', v_suppliers,
    'buyers', v_buyers,
    'transactions', v_transactions,
    'movements', v_movements,
    'documents', v_documents,
    'blockers', to_jsonb(v_blockers),
    'details', jsonb_build_object(
      'products', coalesce((
        select jsonb_agg(jsonb_build_object('id', id, 'label', code || ' — ' || description_english)
                         order by code)
          from products where is_demo), '[]'::jsonb),
      'suppliers', coalesce((
        select jsonb_agg(jsonb_build_object('id', id, 'label', name) order by name)
          from suppliers where is_demo), '[]'::jsonb),
      'buyers', coalesce((
        select jsonb_agg(jsonb_build_object('id', id, 'label', name) order by name)
          from buyers where is_demo), '[]'::jsonb),
      'transactions', coalesce((
        select jsonb_agg(jsonb_build_object('id', id, 'label', reference || ' — ' || type)
                         order by transaction_date desc, created_at desc)
          from transactions where is_demo), '[]'::jsonb),
      'documents', coalesce((
        select jsonb_agg(jsonb_build_object('id', id, 'label', file_name) order by uploaded_at desc)
          from documents where is_demo), '[]'::jsonb)
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Demo data removal
-- ---------------------------------------------------------------------------
-- Deletes only rows explicitly marked is_demo. User rows are never inferred.
-- The function refuses to proceed when a user transaction references a demo
-- product, supplier or buyer, rather than silently breaking history.
-- ---------------------------------------------------------------------------
create or replace function remove_demo_data()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_products integer;
  v_suppliers integer;
  v_buyers integer;
  v_transactions integer;
  v_movements integer;
  v_documents integer;
  v_blockers text[] := array[]::text[];
  v_user_items integer;
  v_user_parties integer;
  v_user_docs integer;
begin
  select count(*) into v_products from products where is_demo;
  select count(*) into v_suppliers from suppliers where is_demo;
  select count(*) into v_buyers from buyers where is_demo;
  select count(*) into v_transactions from transactions where is_demo;
  select count(*) into v_documents from documents where is_demo;

  select count(*) into v_movements
    from inventory_movements m
    join transactions t on t.id = m.transaction_id
   where t.is_demo;

  select count(*) into v_user_items
    from transaction_items i
    join transactions t on t.id = i.transaction_id
    join products p on p.id = i.product_id
   where not t.is_demo and p.is_demo;

  select count(*) into v_user_parties
    from transactions t
    left join suppliers s on s.id = t.supplier_id
    left join buyers b on b.id = t.buyer_id
   where not t.is_demo
     and ((s.id is not null and s.is_demo) or (b.id is not null and b.is_demo));

  select count(*) into v_user_docs
    from documents d
    join transactions t on t.id = d.transaction_id
   where not d.is_demo and t.is_demo;

  if v_user_items > 0 then
    v_blockers := array_append(v_blockers, format('%s line(s) in your own transactions use demo products.', v_user_items));
  end if;
  if v_user_parties > 0 then
    v_blockers := array_append(v_blockers, format('%s of your transactions use a demo supplier or buyer.', v_user_parties));
  end if;
  if v_user_docs > 0 then
    v_blockers := array_append(v_blockers, format('%s document(s) you uploaded are attached to demo transactions.', v_user_docs));
  end if;

  if array_length(v_blockers, 1) > 0 then
    raise exception 'Demo data cannot be removed yet. %', array_to_string(v_blockers, ' ')
      using errcode = 'P0001';
  end if;

  delete from documents
   where is_demo
      or transaction_id in (select id from transactions where is_demo);

  delete from inventory_movements
   where transaction_id in (select id from transactions where is_demo);

  delete from transaction_items
   where transaction_id in (select id from transactions where is_demo);

  delete from transactions where is_demo;

  delete from inventory_balances
   where product_id in (select id from products where is_demo);

  delete from product_identifiers
   where product_id in (select id from products where is_demo);

  delete from product_suppliers
   where product_id in (select id from products where is_demo);

  delete from products where is_demo;
  delete from suppliers where is_demo;
  delete from buyers where is_demo;

  insert into audit_logs (action, entity_type, details)
  values ('demo.removed', 'workspace', jsonb_build_object(
    'products', v_products,
    'suppliers', v_suppliers,
    'buyers', v_buyers,
    'transactions', v_transactions,
    'movements', v_movements,
    'documents', v_documents
  ));

  return jsonb_build_object(
    'products', v_products,
    'suppliers', v_suppliers,
    'buyers', v_buyers,
    'transactions', v_transactions,
    'movements', v_movements,
    'documents', v_documents
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges (same least-privilege rule as 0002)
-- ---------------------------------------------------------------------------
revoke all on function save_product_core(jsonb, uuid) from public, anon, authenticated;
revoke all on function save_product(jsonb, uuid) from public, anon, authenticated;
revoke all on function set_product_active(uuid, boolean) from public, anon, authenticated;
revoke all on function import_products(jsonb) from public, anon, authenticated;
revoke all on function demo_data_summary() from public, anon, authenticated;
revoke all on function remove_demo_data() from public, anon, authenticated;

grant execute on function save_product(jsonb, uuid) to authenticated, service_role;
grant execute on function set_product_active(uuid, boolean) to authenticated, service_role;
grant execute on function import_products(jsonb) to authenticated, service_role;
grant execute on function demo_data_summary() to authenticated, service_role;
grant execute on function remove_demo_data() to authenticated, service_role;

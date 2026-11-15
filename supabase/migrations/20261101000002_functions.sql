-- ===========================================================================
-- Chadha INC — transactional stock + catalogue functions
-- ===========================================================================
-- Everything that changes inventory is wrapped in a function so that a
-- receipt, a dispatch, a two-legged transfer, or an adjustment is applied
-- completely or not at all. Client code cannot write inventory_movements or
-- inventory_balances directly (see grants at the bottom and 0003_rls.sql).
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Reference generation: PREFIX-YYYY-NNNN, atomic per type and year
-- ---------------------------------------------------------------------------
create or replace function next_transaction_reference(p_type text, p_date date)
returns text
language plpgsql
volatile
as $$
declare
  v_prefix text;
  v_year integer;
  v_next integer;
begin
  v_prefix := case p_type
    when 'purchase' then 'PUR'
    when 'sale' then 'SAL'
    when 'transfer' then 'TRF'
    when 'adjustment' then 'ADJ'
    else null
  end;

  if v_prefix is null then
    raise exception 'Unknown transaction type: %', p_type using errcode = 'P0001';
  end if;

  v_year := extract(year from p_date)::integer;

  insert into transaction_counters (prefix, year, last_value)
  values (v_prefix, v_year, 1)
  on conflict (prefix, year)
    do update set last_value = transaction_counters.last_value + 1
  returning last_value into v_next;

  return v_prefix || '-' || v_year::text || '-' || lpad(v_next::text, 4, '0');
end;
$$;

-- ---------------------------------------------------------------------------
-- Internal: the only writer of the ledger and the balance table.
-- Locks the product row so concurrent movements for a product are serialised,
-- then refuses any movement that would take a balance below zero.
-- ---------------------------------------------------------------------------
create or replace function apply_stock_movement(
  p_transaction uuid,
  p_product uuid,
  p_warehouse uuid,
  p_type text,
  p_delta integer,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_balance integer;
  v_available integer;
  v_product_code text;
  v_warehouse_code text;
begin
  if p_delta = 0 then
    raise exception 'A stock movement cannot have a zero quantity' using errcode = 'P0001';
  end if;

  perform 1 from products where id = p_product for update;

  select coalesce(quantity, 0)
    into v_available
    from inventory_balances
   where product_id = p_product and warehouse_id = p_warehouse;

  v_balance := coalesce(v_available, 0);

  if p_delta < 0 and v_balance + p_delta < 0 then
    select code into v_product_code from products where id = p_product;
    select code into v_warehouse_code from warehouses where id = p_warehouse;
    raise exception
      'Insufficient stock for % in %: available %, requested %. No stock was changed.',
      v_product_code, v_warehouse_code, v_balance, abs(p_delta)
      using errcode = 'P0001';
  end if;

  insert into inventory_movements
    (product_id, warehouse_id, movement_type, quantity_delta, transaction_id, note)
  values
    (p_product, p_warehouse, p_type, p_delta, p_transaction, p_note);

  -- Update first, then insert when the balance row does not exist yet.
  -- A single INSERT ... ON CONFLICT cannot be used here: the proposed tuple
  -- (which may hold a negative delta) is constraint-checked before the
  -- conflict is resolved, so a transfer out of a never-used warehouse would
  -- fail on the inventory_balances quantity >= 0 check.
  update inventory_balances
     set quantity = quantity + p_delta,
         updated_at = now()
   where product_id = p_product
     and warehouse_id = p_warehouse;

  if not found then
    insert into inventory_balances (product_id, warehouse_id, quantity)
    values (p_product, p_warehouse, p_delta);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Create a transaction. Purchases, sales and transfers start as drafts and
-- have no stock effect. Adjustments are applied immediately (they are the
-- stock event itself) and are therefore completed on creation.
-- ---------------------------------------------------------------------------
create or replace function create_transaction(
  p_type text,
  p_date date,
  p_supplier uuid default null,
  p_buyer uuid default null,
  p_source_warehouse uuid default null,
  p_destination_warehouse uuid default null,
  p_notes text default null,
  p_items jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_reference text;
  v_status text;
  v_item record;
  v_count integer;
begin
  if p_type is null or p_type not in ('purchase', 'sale', 'transfer', 'adjustment') then
    raise exception 'Unknown transaction type: %', p_type using errcode = 'P0001';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Line items must be provided as an array' using errcode = 'P0001';
  end if;

  select count(*) into v_count
    from jsonb_to_recordset(p_items) as x(product_id uuid, quantity integer);

  if v_count = 0 then
    raise exception 'A transaction needs at least one product line' using errcode = 'P0001';
  end if;

  if v_count > 200 then
    raise exception 'A transaction cannot have more than 200 line items' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_items) as x(product_id uuid, quantity integer)
     group by product_id having count(*) > 1
  ) then
    raise exception 'A product may appear only once per transaction; combine the quantities'
      using errcode = 'P0001';
  end if;

  if p_type <> 'adjustment' and exists (
    select 1 from jsonb_to_recordset(p_items) as x(product_id uuid, quantity integer)
     where quantity is null or quantity <= 0
  ) then
    raise exception 'Quantities must be positive for % transactions', p_type
      using errcode = 'P0001';
  end if;

  if p_type = 'adjustment' and exists (
    select 1 from jsonb_to_recordset(p_items) as x(product_id uuid, quantity integer)
     where quantity is null or quantity = 0
  ) then
    raise exception 'Adjustment quantities cannot be zero' using errcode = 'P0001';
  end if;

  v_status := case when p_type = 'adjustment' then 'completed' else 'draft' end;
  v_reference := next_transaction_reference(p_type, p_date);

  insert into transactions (
    reference, type, status, transaction_date, supplier_id, buyer_id,
    source_warehouse_id, destination_warehouse_id, notes
  ) values (
    v_reference, p_type, v_status, p_date, p_supplier, p_buyer,
    p_source_warehouse, p_destination_warehouse, p_notes
  ) returning id into v_id;

  for v_item in
    select * from jsonb_to_recordset(p_items) as x(product_id uuid, quantity integer)
  loop
    insert into transaction_items (transaction_id, product_id, quantity)
    values (v_id, v_item.product_id, v_item.quantity);
  end loop;

  if p_type = 'adjustment' then
    -- Ordered by product so concurrent adjustments acquire row locks in the
    -- same order as the receipt/dispatch/transfer functions.
    for v_item in
      select * from jsonb_to_recordset(p_items) as x(product_id uuid, quantity integer)
       order by product_id
    loop
      perform apply_stock_movement(
        v_id, v_item.product_id, p_destination_warehouse, 'adjustment',
        v_item.quantity, p_notes
      );
    end loop;
  end if;

  insert into audit_logs (action, entity_type, entity_id, details)
  values ('transaction.created', 'transaction', v_id::text,
          jsonb_build_object('reference', v_reference, 'type', p_type, 'status', v_status));

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Purchase: goods received -> stock in at the destination warehouse
-- ---------------------------------------------------------------------------
create or replace function receive_purchase(p_transaction uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tx transactions%rowtype;
  v_item record;
begin
  select * into v_tx from transactions where id = p_transaction for update;

  if not found then
    raise exception 'Transaction not found' using errcode = 'P0001';
  end if;
  if v_tx.type <> 'purchase' then
    raise exception 'Only purchase transactions can be received' using errcode = 'P0001';
  end if;
  if v_tx.status <> 'draft' then
    raise exception 'Purchase % is % and cannot be received again', v_tx.reference, v_tx.status
      using errcode = 'P0001';
  end if;

  for v_item in
    select ti.product_id, ti.quantity
      from transaction_items ti
     where ti.transaction_id = v_tx.id
     order by ti.product_id
  loop
    if v_item.quantity <= 0 then
      raise exception 'Purchase % has a non-positive line quantity', v_tx.reference
        using errcode = 'P0001';
    end if;
    perform apply_stock_movement(
      v_tx.id, v_item.product_id, v_tx.destination_warehouse_id, 'receipt',
      v_item.quantity, 'Goods received against ' || v_tx.reference
    );
  end loop;

  update transactions set status = 'received', updated_at = now() where id = v_tx.id;

  insert into audit_logs (action, entity_type, entity_id, details)
  values ('purchase.received', 'transaction', v_tx.id::text,
          jsonb_build_object('reference', v_tx.reference));
end;
$$;

-- ---------------------------------------------------------------------------
-- Sale: dispatch -> stock out of the source warehouse (blocked if short)
-- ---------------------------------------------------------------------------
create or replace function dispatch_sale(p_transaction uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tx transactions%rowtype;
  v_item record;
begin
  select * into v_tx from transactions where id = p_transaction for update;

  if not found then
    raise exception 'Transaction not found' using errcode = 'P0001';
  end if;
  if v_tx.type <> 'sale' then
    raise exception 'Only sale transactions can be dispatched' using errcode = 'P0001';
  end if;
  if v_tx.status <> 'draft' then
    raise exception 'Sale % is % and cannot be dispatched again', v_tx.reference, v_tx.status
      using errcode = 'P0001';
  end if;

  for v_item in
    select ti.product_id, ti.quantity
      from transaction_items ti
     where ti.transaction_id = v_tx.id
     order by ti.product_id
  loop
    perform apply_stock_movement(
      v_tx.id, v_item.product_id, v_tx.source_warehouse_id, 'issue',
      -v_item.quantity, 'Goods dispatched against ' || v_tx.reference
    );
  end loop;

  update transactions set status = 'dispatched', updated_at = now() where id = v_tx.id;

  insert into audit_logs (action, entity_type, entity_id, details)
  values ('sale.dispatched', 'transaction', v_tx.id::text,
          jsonb_build_object('reference', v_tx.reference));
end;
$$;

-- ---------------------------------------------------------------------------
-- Transfer: one atomic pair of movements per line
-- ---------------------------------------------------------------------------
create or replace function complete_transfer(p_transaction uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tx transactions%rowtype;
  v_item record;
  v_source_code text;
  v_dest_code text;
begin
  select * into v_tx from transactions where id = p_transaction for update;

  if not found then
    raise exception 'Transaction not found' using errcode = 'P0001';
  end if;
  if v_tx.type <> 'transfer' then
    raise exception 'Only transfer transactions can be completed' using errcode = 'P0001';
  end if;
  if v_tx.status <> 'draft' then
    raise exception 'Transfer % is % and cannot be completed again', v_tx.reference, v_tx.status
      using errcode = 'P0001';
  end if;
  if v_tx.source_warehouse_id = v_tx.destination_warehouse_id then
    raise exception 'Transfer source and destination must differ' using errcode = 'P0001';
  end if;

  select code into v_source_code from warehouses where id = v_tx.source_warehouse_id;
  select code into v_dest_code from warehouses where id = v_tx.destination_warehouse_id;

  for v_item in
    select ti.product_id, ti.quantity
      from transaction_items ti
     where ti.transaction_id = v_tx.id
     order by ti.product_id
  loop
    perform apply_stock_movement(
      v_tx.id, v_item.product_id, v_tx.source_warehouse_id, 'transfer_out',
      -v_item.quantity, 'Transfer ' || v_tx.reference || ' to ' || v_dest_code
    );
    perform apply_stock_movement(
      v_tx.id, v_item.product_id, v_tx.destination_warehouse_id, 'transfer_in',
      v_item.quantity, 'Transfer ' || v_tx.reference || ' from ' || v_source_code
    );
  end loop;

  update transactions set status = 'completed', updated_at = now() where id = v_tx.id;

  insert into audit_logs (action, entity_type, entity_id, details)
  values ('transfer.completed', 'transaction', v_tx.id::text,
          jsonb_build_object('reference', v_tx.reference));
end;
$$;

-- ---------------------------------------------------------------------------
-- Cancelling is only possible while a transaction has had no stock effect.
-- Reversals of received/dispatched documents are intentionally out of scope.
-- ---------------------------------------------------------------------------
create or replace function cancel_transaction(p_transaction uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tx transactions%rowtype;
begin
  select * into v_tx from transactions where id = p_transaction for update;

  if not found then
    raise exception 'Transaction not found' using errcode = 'P0001';
  end if;
  if v_tx.status <> 'draft' then
    raise exception
      'Transaction % is % and has already moved stock; it cannot be cancelled in this prototype',
      v_tx.reference, v_tx.status
      using errcode = 'P0001';
  end if;

  update transactions set status = 'cancelled', updated_at = now() where id = v_tx.id;

  insert into audit_logs (action, entity_type, entity_id, details)
  values ('transaction.cancelled', 'transaction', v_tx.id::text,
          jsonb_build_object('reference', v_tx.reference));
end;
$$;

-- ---------------------------------------------------------------------------
-- Product upsert including identifiers and supplier codes.
-- One call = one atomic catalogue change.
-- ---------------------------------------------------------------------------
create or replace function save_product(p_payload jsonb, p_product uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_code text;
  v_type_id uuid;
  v_item record;
  v_supplier_code text;
  v_conflict_product uuid;
  v_conflict_code text;
begin
  v_code := upper(btrim(coalesce(p_payload ->> 'code', '')));
  if v_code = '' then
    raise exception 'Product code is required' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_payload ->> 'description_english'), '') = '' then
    raise exception 'English description is required' using errcode = 'P0001';
  end if;

  if p_product is null then
    insert into products (
      code, description_english, description_spanish, description_french,
      application_brand, application_model, remarks, photo_url, unit, brand,
      low_stock_threshold
    ) values (
      v_code,
      btrim(p_payload ->> 'description_english'),
      nullif(btrim(coalesce(p_payload ->> 'description_spanish', '')), ''),
      nullif(btrim(coalesce(p_payload ->> 'description_french', '')), ''),
      nullif(btrim(coalesce(p_payload ->> 'application_brand', '')), ''),
      nullif(btrim(coalesce(p_payload ->> 'application_model', '')), ''),
      nullif(btrim(coalesce(p_payload ->> 'remarks', '')), ''),
      nullif(btrim(coalesce(p_payload ->> 'photo_url', '')), ''),
      coalesce(nullif(btrim(p_payload ->> 'unit'), ''), 'PCS'),
      nullif(btrim(coalesce(p_payload ->> 'brand', '')), ''),
      coalesce((p_payload ->> 'low_stock_threshold')::integer, 10)
    ) returning id into v_id;
  else
    if not exists (select 1 from products where id = p_product) then
      raise exception 'Product not found' using errcode = 'P0001';
    end if;

    update products set
      code = v_code,
      description_english = btrim(p_payload ->> 'description_english'),
      description_spanish = nullif(btrim(coalesce(p_payload ->> 'description_spanish', '')), ''),
      description_french = nullif(btrim(coalesce(p_payload ->> 'description_french', '')), ''),
      application_brand = nullif(btrim(coalesce(p_payload ->> 'application_brand', '')), ''),
      application_model = nullif(btrim(coalesce(p_payload ->> 'application_model', '')), ''),
      remarks = nullif(btrim(coalesce(p_payload ->> 'remarks', '')), ''),
      photo_url = nullif(btrim(coalesce(p_payload ->> 'photo_url', '')), ''),
      unit = coalesce(nullif(btrim(p_payload ->> 'unit'), ''), 'PCS'),
      brand = nullif(btrim(coalesce(p_payload ->> 'brand', '')), ''),
      low_stock_threshold = coalesce((p_payload ->> 'low_stock_threshold')::integer, 10)
    where id = p_product;

    v_id := p_product;
  end if;

  if (
    select count(*) from jsonb_to_recordset(coalesce(p_payload -> 'identifiers', '[]'::jsonb))
      as x(type_key text, value text)
  ) > 200 then
    raise exception 'A product cannot have more than 200 identifiers' using errcode = 'P0001';
  end if;

  if (
    select count(*) from jsonb_to_recordset(coalesce(p_payload -> 'suppliers', '[]'::jsonb))
      as x(supplier_id uuid, supplier_part_no text, is_preferred boolean)
  ) > 200 then
    raise exception 'A product cannot have more than 200 supplier links' using errcode = 'P0001';
  end if;

  -- Identifiers: replace the product's identifiers as a set.
  delete from product_identifiers where product_id = v_id;

  for v_item in
    select * from jsonb_to_recordset(coalesce(p_payload -> 'identifiers', '[]'::jsonb))
      as x(type_key text, value text)
  loop
    if coalesce(btrim(v_item.value), '') = '' then
      continue;
    end if;

    select id into v_type_id from identifier_types where key = lower(btrim(v_item.type_key));
    if v_type_id is null then
      raise exception 'Unknown identifier type: %', v_item.type_key using errcode = 'P0001';
    end if;

    select pi.product_id, p.code
      into v_conflict_product, v_conflict_code
      from product_identifiers pi
      join products p on p.id = pi.product_id
     where pi.identifier_type_id = v_type_id
       and normalize_code(pi.value) = normalize_code(v_item.value)
       and pi.product_id <> v_id
     limit 1;

    if v_conflict_product is not null then
      raise exception
        'Identifier "%" is already assigned to product %. Each identifier value can belong to one product only.',
        upper(btrim(v_item.value)), v_conflict_code
        using errcode = 'P0001';
    end if;

    insert into product_identifiers (product_id, identifier_type_id, value)
    values (v_id, v_type_id, btrim(v_item.value));
  end loop;

  -- Supplier links: replace as a set.
  delete from product_suppliers where product_id = v_id;

  for v_item in
    select * from jsonb_to_recordset(coalesce(p_payload -> 'suppliers', '[]'::jsonb))
      as x(supplier_id uuid, supplier_part_no text, is_preferred boolean)
  loop
    v_supplier_code := btrim(coalesce(v_item.supplier_part_no, ''));
    if coalesce(v_supplier_code, '') = '' then
      continue;
    end if;

    select ps.product_id, p.code
      into v_conflict_product, v_conflict_code
      from product_suppliers ps
      join products p on p.id = ps.product_id
     where ps.supplier_id = v_item.supplier_id
       and normalize_code(ps.supplier_part_no) = normalize_code(v_supplier_code)
       and ps.product_id <> v_id
     limit 1;

    if v_conflict_product is not null then
      raise exception
        'Supplier code "%" is already used by this supplier for product %',
        upper(v_supplier_code), v_conflict_code
        using errcode = 'P0001';
    end if;

    insert into product_suppliers (product_id, supplier_id, supplier_part_no, is_preferred)
    values (v_id, v_item.supplier_id, v_supplier_code, coalesce(v_item.is_preferred, false));
  end loop;

  insert into audit_logs (action, entity_type, entity_id, details)
  values (case when p_product is null then 'product.created' else 'product.updated' end,
          'product', v_id::text, jsonb_build_object('code', v_code));

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Universal identifier search (exact, case-insensitive).
-- Returns one row per (product, matched value, source). The caller groups
-- these into product matches, then loads the transactions for those products.
-- Partial matching is deliberately not enabled yet; keep the service boundary
-- so it can be added here without UI changes.
-- ---------------------------------------------------------------------------
create or replace function search_identifiers(p_query text)
returns table (
  product_id uuid,
  source text,
  type_key text,
  type_label text,
  matched_value text,
  supplier_name text
)
language sql
stable
as $$
  with q as (select normalize_code(coalesce(p_query, '')) as value)
  select p.id, 'product_code'::text, 'internal_code'::text, 'Internal code'::text, p.code, null::text
    from products p, q
   where q.value <> '' and normalize_code(p.code) = q.value

  union all

  select p.id, 'identifier'::text, it.key, it.label, pi.value, null::text
    from product_identifiers pi
    join identifier_types it on it.id = pi.identifier_type_id
    join products p on p.id = pi.product_id
    cross join q
   where q.value <> '' and normalize_code(pi.value) = q.value

  union all

  select ps.product_id, 'supplier_code'::text, 'supplier_code'::text, 'Supplier code'::text,
         ps.supplier_part_no, s.name
    from product_suppliers ps
    join suppliers s on s.id = ps.supplier_id
    cross join q
   where q.value <> '' and normalize_code(ps.supplier_part_no) = q.value;
$$;

-- ---------------------------------------------------------------------------
-- Derived read model for transaction lists (avoids N+1 in the client)
-- ---------------------------------------------------------------------------
create or replace view transaction_overview
with (security_invoker = true) as
select
  t.id,
  t.reference,
  t.type,
  t.status,
  t.transaction_date,
  coalesce(s.name, b.name) as party_name,
  sw.name as source_warehouse_name,
  dw.name as destination_warehouse_name,
  t.created_at,
  (select count(*) from transaction_items ti where ti.transaction_id = t.id)::integer as item_count,
  (select coalesce(sum(abs(ti.quantity)), 0) from transaction_items ti where ti.transaction_id = t.id)::integer
    as total_quantity
from transactions t
left join suppliers s on s.id = t.supplier_id
left join buyers b on b.id = t.buyer_id
left join warehouses sw on sw.id = t.source_warehouse_id
left join warehouses dw on dw.id = t.destination_warehouse_id;

-- ---------------------------------------------------------------------------
-- Movement history with running balance. The window is computed before any
-- movement-type filter, so a filtered view still shows the true balance after
-- each movement.
-- ---------------------------------------------------------------------------
create or replace function list_inventory_movements(
  p_product uuid default null,
  p_warehouse uuid default null,
  p_type text default null,
  p_limit integer default 200
)
returns table (
  id uuid,
  product_id uuid,
  product_code text,
  description text,
  warehouse_id uuid,
  warehouse_code text,
  warehouse_name text,
  movement_type text,
  quantity_delta integer,
  balance_after integer,
  transaction_id uuid,
  transaction_reference text,
  transaction_type text,
  note text,
  created_at timestamptz
)
language sql
stable
as $$
  with ledger as (
    select
      m.*,
      sum(m.quantity_delta) over (
        partition by m.product_id, m.warehouse_id
        order by m.created_at, m.id
        rows between unbounded preceding and current row
      )::integer as running_balance
    from inventory_movements m
    where (p_product is null or m.product_id = p_product)
      and (p_warehouse is null or m.warehouse_id = p_warehouse)
  )
  select
    l.id,
    l.product_id,
    p.code,
    p.description_english,
    l.warehouse_id,
    w.code,
    w.name,
    l.movement_type,
    l.quantity_delta,
    l.running_balance,
    l.transaction_id,
    t.reference,
    t.type,
    l.note,
    l.created_at
  from ledger l
  join products p on p.id = l.product_id
  join warehouses w on w.id = l.warehouse_id
  join transactions t on t.id = l.transaction_id
  where p_type is null or l.movement_type = p_type
  order by l.created_at desc, l.id desc
  limit greatest(1, least(coalesce(p_limit, 200), 1000));
$$;

-- ---------------------------------------------------------------------------
-- Recompute balances from the ledger. Used after seeding and available to the
-- service role as a consistency check.
-- ---------------------------------------------------------------------------
create or replace function rebuild_inventory_balances()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_negative integer;
begin
  select count(*) into v_negative
    from (
      select product_id, warehouse_id, sum(quantity_delta) as total
        from inventory_movements
       group by product_id, warehouse_id
      having sum(quantity_delta) < 0
    ) negatives;

  if v_negative > 0 then
    raise exception 'Ledger contains % negative balances; rebuild refused', v_negative
      using errcode = 'P0001';
  end if;

  delete from inventory_balances;

  insert into inventory_balances (product_id, warehouse_id, quantity)
  select product_id, warehouse_id, sum(quantity_delta)::integer
    from inventory_movements
   group by product_id, warehouse_id
  having sum(quantity_delta) <> 0;
end;
$$;-- ---------------------------------------------------------------------------
-- Grant policy
-- ---------------------------------------------------------------------------
-- PostgreSQL grants EXECUTE on new functions to PUBLIC by default. That is
-- dangerous for SECURITY DEFINER functions: RLS does not apply inside them, so
-- an anonymous caller could otherwise create, receive or dispatch stock. Every
-- function is therefore revoked from PUBLIC (and from the Supabase API roles)
-- and only the intended entry points are granted explicitly.
-- ---------------------------------------------------------------------------
revoke all on function next_transaction_reference(text, date)
  from public, anon, authenticated;
revoke all on function apply_stock_movement(uuid, uuid, uuid, text, integer, text)
  from public, anon, authenticated;
revoke all on function rebuild_inventory_balances()
  from public, anon, authenticated;
revoke all on function create_transaction(text, date, uuid, uuid, uuid, uuid, text, jsonb)
  from public, anon, authenticated;
revoke all on function receive_purchase(uuid) from public, anon, authenticated;
revoke all on function dispatch_sale(uuid) from public, anon, authenticated;
revoke all on function complete_transfer(uuid) from public, anon, authenticated;
revoke all on function cancel_transaction(uuid) from public, anon, authenticated;
revoke all on function save_product(jsonb, uuid) from public, anon, authenticated;
revoke all on function search_identifiers(text) from public, anon, authenticated;
revoke all on function list_inventory_movements(uuid, uuid, text, integer)
  from public, anon, authenticated;

grant execute on function create_transaction(text, date, uuid, uuid, uuid, uuid, text, jsonb)
  to authenticated, service_role;
grant execute on function receive_purchase(uuid) to authenticated, service_role;
grant execute on function dispatch_sale(uuid) to authenticated, service_role;
grant execute on function complete_transfer(uuid) to authenticated, service_role;
grant execute on function cancel_transaction(uuid) to authenticated, service_role;
grant execute on function save_product(jsonb, uuid) to authenticated, service_role;
grant execute on function search_identifiers(text) to authenticated, service_role;
grant execute on function list_inventory_movements(uuid, uuid, text, integer)
  to authenticated, service_role;

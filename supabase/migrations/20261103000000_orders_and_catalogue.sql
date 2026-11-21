-- ===========================================================================
-- Orders, catalogue measurements, multiple images, normalized search
-- ===========================================================================
-- Design notes
--  * Sales orders and purchase orders are separate records from transactions.
--    Confirming / placing an order creates its linked transaction as a draft;
--    only a dispatch or a goods receipt writes inventory movements.
--  * Partial movement is represented on the transaction status
--    (partially_dispatched / partially_received) so a transaction with some
--    stock moved can never look like an untouched draft.
--  * Every order operation is one SECURITY DEFINER function, so a failed line
--    rolls the whole receipt / dispatch back.
--  * This migration is additive: no existing row is deleted or rewritten.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Normalized search key: ignores case, spaces, hyphens and separators.
-- Stored values are never altered; only comparisons use this form.
-- ---------------------------------------------------------------------------
create or replace function normalize_search(p_value text)
returns text
language sql
immutable
strict
set search_path = public, pg_temp
as $$
  select regexp_replace(upper(btrim(p_value)), '[\s\-_./]+', '', 'g');
$$;

-- ---------------------------------------------------------------------------
-- Products: category + optional measurements. The default reorder threshold
-- is 0 (disabled); the previous hardcoded 10 is removed.
-- ---------------------------------------------------------------------------
alter table products add column if not exists category text;
alter table products add column if not exists length_value numeric(12, 3);
alter table products add column if not exists breadth_value numeric(12, 3);
alter table products add column if not exists height_value numeric(12, 3);
alter table products add column if not exists dimension_unit text not null default 'cm';
alter table products add column if not exists weight_value numeric(12, 3);
alter table products add column if not exists weight_unit text not null default 'kg';

alter table products alter column low_stock_threshold set default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'products_dimension_unit_check'
  ) then
    alter table products
      add constraint products_dimension_unit_check check (dimension_unit in ('in', 'cm'));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'products_weight_unit_check'
  ) then
    alter table products
      add constraint products_weight_unit_check check (weight_unit in ('kg', 'lb', 't'));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'products_measurements_non_negative'
  ) then
    alter table products
      add constraint products_measurements_non_negative check (
        (length_value is null or length_value >= 0)
        and (breadth_value is null or breadth_value >= 0)
        and (height_value is null or height_value >= 0)
        and (weight_value is null or weight_value >= 0)
      );
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Product images. Exactly one master per product (enforced by the partial
-- unique index). products.photo_url is kept in sync by a trigger so every
-- existing screen that renders photo_url shows the chosen master.
-- ---------------------------------------------------------------------------
create table if not exists product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products (id) on delete cascade,
  url text not null check (btrim(url) <> ''),
  is_master boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists product_images_product_idx on product_images (product_id);
create unique index if not exists product_images_one_master_key
  on product_images (product_id) where is_master;

create or replace function sync_product_master_image()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_product uuid;
  v_url text;
begin
  v_product := coalesce(new.product_id, old.product_id);

  select url into v_url
    from product_images
   where product_id = v_product and is_master
   limit 1;

  update products set photo_url = v_url where id = v_product;
  return null;
end;
$$;

drop trigger if exists product_images_sync_master on product_images;
create trigger product_images_sync_master
  after insert or update or delete on product_images
  for each row execute function sync_product_master_image();

revoke all on function sync_product_master_image() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Transaction statuses gain the partial states. A purchase may be partially
-- received; a sale may be partially dispatched. The old constraint is dropped
-- by name and re-created, so existing rows stay valid.
-- ---------------------------------------------------------------------------
alter table transactions drop constraint if exists transactions_status_check;
alter table transactions
  add constraint transactions_status_check check (
    status in (
      'draft', 'partially_received', 'received',
      'partially_dispatched', 'dispatched', 'completed', 'cancelled'
    )
  );

alter table transactions drop constraint if exists transactions_status_by_type;
alter table transactions
  add constraint transactions_status_by_type check (
    status in ('draft', 'cancelled')
    or (type = 'purchase' and status in ('received', 'partially_received'))
    or (type = 'sale' and status in ('dispatched', 'partially_dispatched'))
    or (type in ('transfer', 'adjustment') and status = 'completed')
  );

-- ---------------------------------------------------------------------------
-- Order references (SO-YYYY-NNNN / PO-YYYY-NNNN) share the counter table with
-- transaction references; the prefixes are distinct.
-- ---------------------------------------------------------------------------
create or replace function next_order_reference(p_kind text, p_date date)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_prefix text;
  v_year integer;
  v_sequence integer;
begin
  if p_kind not in ('sales_order', 'purchase_order') then
    raise exception 'Unknown order kind: %', p_kind using errcode = 'P0001';
  end if;

  v_prefix := case p_kind when 'sales_order' then 'SO' else 'PO' end;
  v_year := extract(year from p_date)::integer;

  insert into transaction_counters (prefix, year, last_value)
  values (v_prefix, v_year, 1)
  on conflict (prefix, year)
  do update set last_value = transaction_counters.last_value + 1
  returning last_value into v_sequence;

  return v_prefix || '-' || v_year::text || '-' || lpad(v_sequence::text, 4, '0');
end;
$$;

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------
create table if not exists sales_orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null,
  buyer_id uuid not null references buyers (id) on delete restrict,
  order_date date not null,
  expected_dispatch_date date,
  source_warehouse_id uuid references warehouses (id) on delete restrict,
  customer_reference text,
  terms text,
  delivery_details text,
  notes text,
  status text not null default 'draft' check (
    status in (
      'draft', 'pending_confirmation', 'confirmed',
      'partially_dispatched', 'completed', 'cancelled'
    )
  ),
  transaction_id uuid references transactions (id) on delete restrict,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sales_orders_reference_key unique (reference),
  constraint sales_orders_confirmed_needs_warehouse check (
    status in ('draft', 'pending_confirmation', 'cancelled')
    or source_warehouse_id is not null
  )
);

create table if not exists sales_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references sales_orders (id) on delete cascade,
  product_id uuid not null references products (id) on delete restrict,
  quantity integer not null check (quantity > 0),
  unit_price numeric(14, 2) check (unit_price is null or unit_price >= 0),
  processed_quantity integer not null default 0 check (processed_quantity >= 0),
  created_at timestamptz not null default now(),
  constraint sales_order_items_unique unique (order_id, product_id),
  constraint sales_order_items_processed check (processed_quantity <= quantity)
);

create table if not exists purchase_orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null,
  supplier_id uuid not null references suppliers (id) on delete restrict,
  order_date date not null,
  expected_delivery_date date,
  destination_warehouse_id uuid references warehouses (id) on delete restrict,
  terms text,
  notes text,
  status text not null default 'draft' check (
    status in (
      'draft', 'pending_confirmation', 'ordered',
      'partially_received', 'received', 'cancelled'
    )
  ),
  transaction_id uuid references transactions (id) on delete restrict,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint purchase_orders_reference_key unique (reference),
  constraint purchase_orders_placed_needs_warehouse check (
    status in ('draft', 'pending_confirmation', 'cancelled')
    or destination_warehouse_id is not null
  )
);

create table if not exists purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references purchase_orders (id) on delete cascade,
  product_id uuid not null references products (id) on delete restrict,
  quantity integer not null check (quantity > 0),
  unit_price numeric(14, 2) check (unit_price is null or unit_price >= 0),
  processed_quantity integer not null default 0 check (processed_quantity >= 0),
  created_at timestamptz not null default now(),
  constraint purchase_order_items_unique unique (order_id, product_id),
  constraint purchase_order_items_processed check (processed_quantity <= quantity)
);

create table if not exists order_events (
  id uuid primary key default gen_random_uuid(),
  order_kind text not null check (order_kind in ('sales_order', 'purchase_order')),
  order_id uuid not null,
  action text not null,
  from_status text,
  to_status text,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists order_events_order_idx on order_events (order_kind, order_id, created_at);

create index if not exists sales_orders_buyer_idx on sales_orders (buyer_id);
create index if not exists sales_orders_status_idx on sales_orders (status);
create index if not exists purchase_orders_supplier_idx on purchase_orders (supplier_id);
create index if not exists purchase_orders_status_idx on purchase_orders (status);
create index if not exists sales_order_items_order_idx on sales_order_items (order_id);
create index if not exists purchase_order_items_order_idx on purchase_order_items (order_id);

create trigger sales_orders_set_updated_at
  before update on sales_orders
  for each row execute function set_updated_at();

create trigger purchase_orders_set_updated_at
  before update on purchase_orders
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- save_product: extended with category, measurements and the image set.
-- Replaces the 0002 definition; identifier and supplier rules are unchanged.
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
  v_has_images boolean;
  v_master_ordinal integer;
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
      application_brand, application_model, remarks, photo_url, category, unit,
      brand, vendor, low_stock_threshold, length_value, breadth_value, height_value,
      dimension_unit, weight_value, weight_unit
    ) values (
      v_code,
      btrim(p_payload ->> 'description_english'),
      nullif(btrim(coalesce(p_payload ->> 'description_spanish', '')), ''),
      nullif(btrim(coalesce(p_payload ->> 'description_french', '')), ''),
      nullif(btrim(coalesce(p_payload ->> 'application_brand', '')), ''),
      nullif(btrim(coalesce(p_payload ->> 'application_model', '')), ''),
      nullif(btrim(coalesce(p_payload ->> 'remarks', '')), ''),
      nullif(btrim(coalesce(p_payload ->> 'photo_url', '')), ''),
      nullif(btrim(coalesce(p_payload ->> 'category', '')), ''),
      coalesce(nullif(btrim(p_payload ->> 'unit'), ''), 'PCS'),
      nullif(btrim(coalesce(p_payload ->> 'brand', '')), ''),
      nullif(btrim(coalesce(p_payload ->> 'vendor', '')), ''),
      coalesce((p_payload ->> 'low_stock_threshold')::integer, 0),
      (p_payload ->> 'length_value')::numeric,
      (p_payload ->> 'breadth_value')::numeric,
      (p_payload ->> 'height_value')::numeric,
      coalesce(nullif(btrim(p_payload ->> 'dimension_unit'), ''), 'cm'),
      (p_payload ->> 'weight_value')::numeric,
      coalesce(nullif(btrim(p_payload ->> 'weight_unit'), ''), 'kg')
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
      category = nullif(btrim(coalesce(p_payload ->> 'category', '')), ''),
      unit = coalesce(nullif(btrim(p_payload ->> 'unit'), ''), 'PCS'),
      brand = nullif(btrim(coalesce(p_payload ->> 'brand', '')), ''),
      vendor = nullif(btrim(coalesce(p_payload ->> 'vendor', '')), ''),
      low_stock_threshold = coalesce((p_payload ->> 'low_stock_threshold')::integer, 0),
      length_value = (p_payload ->> 'length_value')::numeric,
      breadth_value = (p_payload ->> 'breadth_value')::numeric,
      height_value = (p_payload ->> 'height_value')::numeric,
      dimension_unit = coalesce(nullif(btrim(p_payload ->> 'dimension_unit'), ''), 'cm'),
      weight_value = (p_payload ->> 'weight_value')::numeric,
      weight_unit = coalesce(nullif(btrim(p_payload ->> 'weight_unit'), ''), 'kg')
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

  -- Images are only replaced when the payload actually carries the key, so an
  -- older client that does not know about images cannot wipe them.
  v_has_images := p_payload ? 'images' and jsonb_typeof(p_payload -> 'images') = 'array';

  if v_has_images then
    if jsonb_array_length(p_payload -> 'images') > 20 then
      raise exception 'A product cannot have more than 20 images' using errcode = 'P0001';
    end if;

    if (
      select count(*) from jsonb_to_recordset(p_payload -> 'images')
        as x(url text, is_master boolean)
       where coalesce(is_master, false)
    ) > 1 then
      raise exception 'Choose a single master image' using errcode = 'P0001';
    end if;

    select min(t.ord) into v_master_ordinal
      from jsonb_array_elements(p_payload -> 'images') with ordinality as t(value, ord)
     where coalesce((t.value ->> 'is_master')::boolean, false);

    delete from product_images where product_id = v_id;

    insert into product_images (product_id, url, is_master, sort_order)
    select v_id, btrim(t.value ->> 'url'),
           coalesce((t.value ->> 'is_master')::boolean, false)
             or (v_master_ordinal is null and t.ord = 1),
           (t.ord - 1)::integer
      from jsonb_array_elements(p_payload -> 'images') with ordinality as t(value, ord)
     where coalesce(btrim(t.value ->> 'url'), '') <> '';
  end if;

  insert into audit_logs (action, entity_type, entity_id, details)
  values (case when p_product is null then 'product.created' else 'product.updated' end,
          'product', v_id::text, jsonb_build_object('code', v_code));

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Sales order functions
-- ---------------------------------------------------------------------------
create or replace function save_sales_order(p_payload jsonb, p_order uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_status text;
  v_reference text;
  v_item record;
begin
  if coalesce(btrim(p_payload ->> 'buyer_id'), '') = '' then
    raise exception 'A sales order needs a customer' using errcode = 'P0001';
  end if;
  if not exists (select 1 from buyers where id = (p_payload ->> 'buyer_id')::uuid) then
    raise exception 'Select a valid customer' using errcode = 'P0001';
  end if;
  if coalesce(jsonb_array_length(coalesce(p_payload -> 'items', '[]'::jsonb)), 0) = 0 then
    raise exception 'A sales order needs at least one product line' using errcode = 'P0001';
  end if;

  if p_order is null then
    v_reference := next_order_reference('sales_order', (p_payload ->> 'order_date')::date);
    insert into sales_orders (
      reference, buyer_id, order_date, expected_dispatch_date, source_warehouse_id,
      customer_reference, terms, delivery_details, notes, status
    ) values (
      v_reference,
      (p_payload ->> 'buyer_id')::uuid,
      (p_payload ->> 'order_date')::date,
      nullif(p_payload ->> 'expected_dispatch_date', '')::date,
      nullif(p_payload ->> 'source_warehouse_id', '')::uuid,
      nullif(btrim(coalesce(p_payload ->> 'customer_reference', '')), ''),
      nullif(btrim(coalesce(p_payload ->> 'terms', '')), ''),
      nullif(btrim(coalesce(p_payload ->> 'delivery_details', '')), ''),
      nullif(btrim(coalesce(p_payload ->> 'notes', '')), ''),
      'draft'
    ) returning id into v_id;

    insert into order_events (order_kind, order_id, action, from_status, to_status)
    values ('sales_order', v_id, 'created', null, 'draft');
  else
    select status into v_status from sales_orders where id = p_order for update;
    if v_status is null then
      raise exception 'Sales order not found' using errcode = 'P0001';
    end if;
    if v_status not in ('draft', 'pending_confirmation') then
      raise exception 'Only draft or pending sales orders can be edited' using errcode = 'P0001';
    end if;

    update sales_orders set
      buyer_id = (p_payload ->> 'buyer_id')::uuid,
      order_date = (p_payload ->> 'order_date')::date,
      expected_dispatch_date = nullif(p_payload ->> 'expected_dispatch_date', '')::date,
      source_warehouse_id = nullif(p_payload ->> 'source_warehouse_id', '')::uuid,
      customer_reference = nullif(btrim(coalesce(p_payload ->> 'customer_reference', '')), ''),
      terms = nullif(btrim(coalesce(p_payload ->> 'terms', '')), ''),
      delivery_details = nullif(btrim(coalesce(p_payload ->> 'delivery_details', '')), ''),
      notes = nullif(btrim(coalesce(p_payload ->> 'notes', '')), '')
    where id = p_order;

    v_id := p_order;
    delete from sales_order_items where order_id = v_id;
    insert into order_events (order_kind, order_id, action, from_status, to_status)
    values ('sales_order', v_id, 'edited', v_status, v_status);
  end if;

  for v_item in
    select * from jsonb_to_recordset(p_payload -> 'items')
      as x(product_id uuid, quantity integer, unit_price numeric)
  loop
    if v_item.quantity is null or v_item.quantity <= 0 then
      raise exception 'Order quantities must be positive' using errcode = 'P0001';
    end if;
    insert into sales_order_items (order_id, product_id, quantity, unit_price)
    values (v_id, v_item.product_id, v_item.quantity, v_item.unit_price);
  end loop;

  insert into audit_logs (action, entity_type, entity_id, details)
  values (case when p_order is null then 'sales_order.created' else 'sales_order.updated' end,
          'sales_order', v_id::text, jsonb_build_object('order', v_id));

  return v_id;
end;
$$;

create or replace function submit_sales_order(p_order uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
begin
  select status into v_status from sales_orders where id = p_order for update;
  if v_status is null then
    raise exception 'Sales order not found' using errcode = 'P0001';
  end if;
  if v_status <> 'draft' then
    raise exception 'Only a draft sales order can be sent for confirmation' using errcode = 'P0001';
  end if;

  update sales_orders set status = 'pending_confirmation' where id = p_order;
  insert into order_events (order_kind, order_id, action, from_status, to_status)
  values ('sales_order', p_order, 'submitted', v_status, 'pending_confirmation');
end;
$$;

create or replace function confirm_sales_order(p_order uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order sales_orders%rowtype;
  v_tx uuid;
  v_items jsonb;
begin
  select * into v_order from sales_orders where id = p_order for update;
  if not found then
    raise exception 'Sales order not found' using errcode = 'P0001';
  end if;
  if v_order.status not in ('draft', 'pending_confirmation') then
    raise exception 'Sales order % is already %', v_order.reference, v_order.status
      using errcode = 'P0001';
  end if;
  if v_order.transaction_id is not null then
    raise exception 'This sales order is already linked to a transaction' using errcode = 'P0001';
  end if;
  if v_order.source_warehouse_id is null then
    raise exception 'Choose a dispatch warehouse before confirming the order' using errcode = 'P0001';
  end if;

  select jsonb_agg(jsonb_build_object('product_id', product_id, 'quantity', quantity))
    into v_items
    from sales_order_items where order_id = p_order;

  v_tx := create_transaction(
    'sale', v_order.order_date, null, v_order.buyer_id,
    v_order.source_warehouse_id, null,
    'Sales order ' || v_order.reference, v_items
  );

  update sales_orders
     set status = 'confirmed', transaction_id = v_tx
   where id = p_order;

  insert into order_events (order_kind, order_id, action, from_status, to_status, note)
  values ('sales_order', p_order, 'confirmed', v_order.status, 'confirmed',
          'Linked transaction ' || (select reference from transactions where id = v_tx));

  insert into audit_logs (action, entity_type, entity_id, details)
  values ('sales_order.confirmed', 'sales_order', p_order::text,
          jsonb_build_object('reference', v_order.reference));
end;
$$;

create or replace function cancel_sales_order(p_order uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order sales_orders%rowtype;
  v_moved integer;
begin
  select * into v_order from sales_orders where id = p_order for update;
  if not found then
    raise exception 'Sales order not found' using errcode = 'P0001';
  end if;
  if v_order.status in ('completed', 'cancelled') then
    raise exception 'Sales order % is already %', v_order.reference, v_order.status
      using errcode = 'P0001';
  end if;

  select coalesce(sum(processed_quantity), 0) into v_moved
    from sales_order_items where order_id = p_order;

  if v_moved > 0 then
    raise exception 'Goods have already been dispatched against this order' using errcode = 'P0001';
  end if;

  if v_order.transaction_id is not null then
    if exists (select 1 from inventory_movements where transaction_id = v_order.transaction_id) then
      raise exception 'The linked transaction already moved stock' using errcode = 'P0001';
    end if;
    update transactions set status = 'cancelled' where id = v_order.transaction_id;
  end if;

  update sales_orders set status = 'cancelled' where id = p_order;
  insert into order_events (order_kind, order_id, action, from_status, to_status)
  values ('sales_order', p_order, 'cancelled', v_order.status, 'cancelled');

  insert into audit_logs (action, entity_type, entity_id, details)
  values ('sales_order.cancelled', 'sales_order', p_order::text,
          jsonb_build_object('reference', v_order.reference));
end;
$$;

create or replace function dispatch_sales_order(p_order uuid, p_items jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order sales_orders%rowtype;
  v_warehouse uuid;
  v_item record;
  v_line sales_order_items%rowtype;
  v_outstanding integer;
  v_remaining integer;
  v_moved integer := 0;
begin
  select * into v_order from sales_orders where id = p_order for update;
  if not found then
    raise exception 'Sales order not found' using errcode = 'P0001';
  end if;
  if v_order.status not in ('confirmed', 'partially_dispatched') then
    raise exception 'Confirm the sales order before recording a dispatch' using errcode = 'P0001';
  end if;
  if v_order.transaction_id is null then
    raise exception 'This sales order has no linked transaction' using errcode = 'P0001';
  end if;

  v_warehouse := v_order.source_warehouse_id;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Enter at least one dispatch quantity' using errcode = 'P0001';
  end if;

  for v_item in
    select * from jsonb_to_recordset(p_items) as x(product_id uuid, quantity integer)
     order by product_id
  loop
    if v_item.quantity is null or v_item.quantity <= 0 then
      raise exception 'Dispatch quantities must be positive' using errcode = 'P0001';
    end if;

    select * into v_line
      from sales_order_items
     where order_id = p_order and product_id = v_item.product_id
     for update;

    if not found then
      raise exception 'That product is not on this sales order' using errcode = 'P0001';
    end if;

    v_outstanding := v_line.quantity - v_line.processed_quantity;
    if v_item.quantity > v_outstanding then
      raise exception 'Only % unit(s) remain to dispatch for this line', v_outstanding
        using errcode = 'P0001';
    end if;

    perform apply_stock_movement(
      v_order.transaction_id, v_item.product_id, v_warehouse, 'issue',
      -v_item.quantity, 'Dispatch against ' || v_order.reference
    );

    update sales_order_items
       set processed_quantity = processed_quantity + v_item.quantity
     where id = v_line.id;

    v_moved := v_moved + v_item.quantity;
  end loop;

  select coalesce(sum(quantity - processed_quantity), 0) into v_remaining
    from sales_order_items where order_id = p_order;

  update sales_orders
     set status = case when v_remaining = 0 then 'completed' else 'partially_dispatched' end
   where id = p_order;

  update transactions
     set status = case when v_remaining = 0 then 'dispatched' else 'partially_dispatched' end
   where id = v_order.transaction_id;

  insert into order_events (order_kind, order_id, action, from_status, to_status, note)
  values ('sales_order', p_order, 'dispatched', v_order.status,
          case when v_remaining = 0 then 'completed' else 'partially_dispatched' end,
          v_moved::text || ' unit(s) dispatched');

  insert into audit_logs (action, entity_type, entity_id, details)
  values ('sales_order.dispatched', 'sales_order', p_order::text,
          jsonb_build_object('quantity', v_moved));
end;
$$;

-- ---------------------------------------------------------------------------
-- Purchase order functions
-- ---------------------------------------------------------------------------
create or replace function save_purchase_order(p_payload jsonb, p_order uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_status text;
  v_reference text;
  v_item record;
begin
  if coalesce(btrim(p_payload ->> 'supplier_id'), '') = '' then
    raise exception 'A purchase order needs a supplier' using errcode = 'P0001';
  end if;
  if not exists (select 1 from suppliers where id = (p_payload ->> 'supplier_id')::uuid) then
    raise exception 'Select a valid supplier' using errcode = 'P0001';
  end if;
  if coalesce(jsonb_array_length(coalesce(p_payload -> 'items', '[]'::jsonb)), 0) = 0 then
    raise exception 'A purchase order needs at least one product line' using errcode = 'P0001';
  end if;

  if p_order is null then
    v_reference := next_order_reference('purchase_order', (p_payload ->> 'order_date')::date);
    insert into purchase_orders (
      reference, supplier_id, order_date, expected_delivery_date,
      destination_warehouse_id, terms, notes, status
    ) values (
      v_reference,
      (p_payload ->> 'supplier_id')::uuid,
      (p_payload ->> 'order_date')::date,
      nullif(p_payload ->> 'expected_delivery_date', '')::date,
      nullif(p_payload ->> 'destination_warehouse_id', '')::uuid,
      nullif(btrim(coalesce(p_payload ->> 'terms', '')), ''),
      nullif(btrim(coalesce(p_payload ->> 'notes', '')), ''),
      'draft'
    ) returning id into v_id;

    insert into order_events (order_kind, order_id, action, from_status, to_status)
    values ('purchase_order', v_id, 'created', null, 'draft');
  else
    select status into v_status from purchase_orders where id = p_order for update;
    if v_status is null then
      raise exception 'Purchase order not found' using errcode = 'P0001';
    end if;
    if v_status not in ('draft', 'pending_confirmation') then
      raise exception 'Only draft or pending purchase orders can be edited' using errcode = 'P0001';
    end if;

    update purchase_orders set
      supplier_id = (p_payload ->> 'supplier_id')::uuid,
      order_date = (p_payload ->> 'order_date')::date,
      expected_delivery_date = nullif(p_payload ->> 'expected_delivery_date', '')::date,
      destination_warehouse_id = nullif(p_payload ->> 'destination_warehouse_id', '')::uuid,
      terms = nullif(btrim(coalesce(p_payload ->> 'terms', '')), ''),
      notes = nullif(btrim(coalesce(p_payload ->> 'notes', '')), '')
    where id = p_order;

    v_id := p_order;
    delete from purchase_order_items where order_id = v_id;
    insert into order_events (order_kind, order_id, action, from_status, to_status)
    values ('purchase_order', v_id, 'edited', v_status, v_status);
  end if;

  for v_item in
    select * from jsonb_to_recordset(p_payload -> 'items')
      as x(product_id uuid, quantity integer, unit_price numeric)
  loop
    if v_item.quantity is null or v_item.quantity <= 0 then
      raise exception 'Order quantities must be positive' using errcode = 'P0001';
    end if;
    insert into purchase_order_items (order_id, product_id, quantity, unit_price)
    values (v_id, v_item.product_id, v_item.quantity, v_item.unit_price);
  end loop;

  insert into audit_logs (action, entity_type, entity_id, details)
  values (case when p_order is null then 'purchase_order.created' else 'purchase_order.updated' end,
          'purchase_order', v_id::text, jsonb_build_object('order', v_id));

  return v_id;
end;
$$;

create or replace function submit_purchase_order(p_order uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
begin
  select status into v_status from purchase_orders where id = p_order for update;
  if v_status is null then
    raise exception 'Purchase order not found' using errcode = 'P0001';
  end if;
  if v_status <> 'draft' then
    raise exception 'Only a draft purchase order can be sent for confirmation' using errcode = 'P0001';
  end if;

  update purchase_orders set status = 'pending_confirmation' where id = p_order;
  insert into order_events (order_kind, order_id, action, from_status, to_status)
  values ('purchase_order', p_order, 'submitted', v_status, 'pending_confirmation');
end;
$$;

create or replace function place_purchase_order(p_order uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order purchase_orders%rowtype;
  v_tx uuid;
  v_items jsonb;
begin
  select * into v_order from purchase_orders where id = p_order for update;
  if not found then
    raise exception 'Purchase order not found' using errcode = 'P0001';
  end if;
  if v_order.status not in ('draft', 'pending_confirmation') then
    raise exception 'Purchase order % is already %', v_order.reference, v_order.status
      using errcode = 'P0001';
  end if;
  if v_order.transaction_id is not null then
    raise exception 'This purchase order is already linked to a transaction' using errcode = 'P0001';
  end if;
  if v_order.destination_warehouse_id is null then
    raise exception 'Choose the destination warehouse before placing the order' using errcode = 'P0001';
  end if;

  select jsonb_agg(jsonb_build_object('product_id', product_id, 'quantity', quantity))
    into v_items
    from purchase_order_items where order_id = p_order;

  v_tx := create_transaction(
    'purchase', v_order.order_date, v_order.supplier_id, null,
    null, v_order.destination_warehouse_id,
    'Purchase order ' || v_order.reference, v_items
  );

  update purchase_orders
     set status = 'ordered', transaction_id = v_tx
   where id = p_order;

  insert into order_events (order_kind, order_id, action, from_status, to_status, note)
  values ('purchase_order', p_order, 'ordered', v_order.status, 'ordered',
          'Linked transaction ' || (select reference from transactions where id = v_tx));

  insert into audit_logs (action, entity_type, entity_id, details)
  values ('purchase_order.placed', 'purchase_order', p_order::text,
          jsonb_build_object('reference', v_order.reference));
end;
$$;

create or replace function cancel_purchase_order(p_order uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order purchase_orders%rowtype;
  v_moved integer;
begin
  select * into v_order from purchase_orders where id = p_order for update;
  if not found then
    raise exception 'Purchase order not found' using errcode = 'P0001';
  end if;
  if v_order.status in ('received', 'cancelled') then
    raise exception 'Purchase order % is already %', v_order.reference, v_order.status
      using errcode = 'P0001';
  end if;

  select coalesce(sum(processed_quantity), 0) into v_moved
    from purchase_order_items where order_id = p_order;

  if v_moved > 0 then
    raise exception 'Goods have already been received against this order' using errcode = 'P0001';
  end if;

  if v_order.transaction_id is not null then
    if exists (select 1 from inventory_movements where transaction_id = v_order.transaction_id) then
      raise exception 'The linked transaction already moved stock' using errcode = 'P0001';
    end if;
    update transactions set status = 'cancelled' where id = v_order.transaction_id;
  end if;

  update purchase_orders set status = 'cancelled' where id = p_order;
  insert into order_events (order_kind, order_id, action, from_status, to_status)
  values ('purchase_order', p_order, 'cancelled', v_order.status, 'cancelled');

  insert into audit_logs (action, entity_type, entity_id, details)
  values ('purchase_order.cancelled', 'purchase_order', p_order::text,
          jsonb_build_object('reference', v_order.reference));
end;
$$;

create or replace function receive_purchase_order(p_order uuid, p_items jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order purchase_orders%rowtype;
  v_warehouse uuid;
  v_item record;
  v_line purchase_order_items%rowtype;
  v_outstanding integer;
  v_remaining integer;
  v_moved integer := 0;
begin
  select * into v_order from purchase_orders where id = p_order for update;
  if not found then
    raise exception 'Purchase order not found' using errcode = 'P0001';
  end if;
  if v_order.status not in ('ordered', 'partially_received') then
    raise exception 'Place the purchase order before recording a goods receipt' using errcode = 'P0001';
  end if;
  if v_order.transaction_id is null then
    raise exception 'This purchase order has no linked transaction' using errcode = 'P0001';
  end if;

  v_warehouse := v_order.destination_warehouse_id;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Enter at least one receipt quantity' using errcode = 'P0001';
  end if;

  for v_item in
    select * from jsonb_to_recordset(p_items) as x(product_id uuid, quantity integer)
     order by product_id
  loop
    if v_item.quantity is null or v_item.quantity <= 0 then
      raise exception 'Receipt quantities must be positive' using errcode = 'P0001';
    end if;

    select * into v_line
      from purchase_order_items
     where order_id = p_order and product_id = v_item.product_id
     for update;

    if not found then
      raise exception 'That product is not on this purchase order' using errcode = 'P0001';
    end if;

    v_outstanding := v_line.quantity - v_line.processed_quantity;
    if v_item.quantity > v_outstanding then
      raise exception 'Only % unit(s) remain outstanding for this line', v_outstanding
        using errcode = 'P0001';
    end if;

    perform apply_stock_movement(
      v_order.transaction_id, v_item.product_id, v_warehouse, 'receipt',
      v_item.quantity, 'Goods received against ' || v_order.reference
    );

    update purchase_order_items
       set processed_quantity = processed_quantity + v_item.quantity
     where id = v_line.id;

    v_moved := v_moved + v_item.quantity;
  end loop;

  select coalesce(sum(quantity - processed_quantity), 0) into v_remaining
    from purchase_order_items where order_id = p_order;

  update purchase_orders
     set status = case when v_remaining = 0 then 'received' else 'partially_received' end
   where id = p_order;

  update transactions
     set status = case when v_remaining = 0 then 'received' else 'partially_received' end
   where id = v_order.transaction_id;

  insert into order_events (order_kind, order_id, action, from_status, to_status, note)
  values ('purchase_order', p_order, 'received', v_order.status,
          case when v_remaining = 0 then 'received' else 'partially_received' end,
          v_moved::text || ' unit(s) received');

  insert into audit_logs (action, entity_type, entity_id, details)
  values ('purchase_order.received', 'purchase_order', p_order::text,
          jsonb_build_object('quantity', v_moved));
end;
$$;

-- ---------------------------------------------------------------------------
-- Identifier search now ignores separators, matching the client rule.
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
  with q as (select normalize_search(coalesce(p_query, '')) as value)
  select p.id, 'product_code'::text, 'internal_code'::text, 'Internal code'::text, p.code, null::text
    from products p, q
   where q.value <> '' and normalize_search(p.code) = q.value

  union all

  select p.id, 'identifier'::text, it.key, it.label, pi.value, null::text
    from product_identifiers pi
    join identifier_types it on it.id = pi.identifier_type_id
    join products p on p.id = pi.product_id
    cross join q
   where q.value <> '' and normalize_search(pi.value) = q.value

  union all

  select ps.product_id, 'supplier_code'::text, 'supplier_code'::text, 'Supplier code'::text,
         ps.supplier_part_no, s.name
    from product_suppliers ps
    join suppliers s on s.id = ps.supplier_id
    cross join q
   where q.value <> '' and normalize_search(ps.supplier_part_no) = q.value;
$$;

-- ---------------------------------------------------------------------------
-- RLS and privileges. Orders and product images are read directly and written
-- only through the functions above.
-- ---------------------------------------------------------------------------
alter table product_images enable row level security;
alter table sales_orders enable row level security;
alter table sales_order_items enable row level security;
alter table purchase_orders enable row level security;
alter table purchase_order_items enable row level security;
alter table order_events enable row level security;

create policy "product images readable by staff" on product_images
  for select to authenticated using (true);

create policy "sales orders readable by staff" on sales_orders
  for select to authenticated using (true);
create policy "sales order items readable by staff" on sales_order_items
  for select to authenticated using (true);

create policy "purchase orders readable by staff" on purchase_orders
  for select to authenticated using (true);
create policy "purchase order items readable by staff" on purchase_order_items
  for select to authenticated using (true);

create policy "order events readable by staff" on order_events
  for select to authenticated using (true);

grant select on
  product_images,
  sales_orders,
  sales_order_items,
  purchase_orders,
  purchase_order_items,
  order_events
to authenticated;

revoke all on function next_order_reference(text, date) from public, anon, authenticated;
revoke all on function save_sales_order(jsonb, uuid) from public, anon, authenticated;
revoke all on function submit_sales_order(uuid) from public, anon, authenticated;
revoke all on function confirm_sales_order(uuid) from public, anon, authenticated;
revoke all on function cancel_sales_order(uuid) from public, anon, authenticated;
revoke all on function dispatch_sales_order(uuid, jsonb) from public, anon, authenticated;
revoke all on function save_purchase_order(jsonb, uuid) from public, anon, authenticated;
revoke all on function submit_purchase_order(uuid) from public, anon, authenticated;
revoke all on function place_purchase_order(uuid) from public, anon, authenticated;
revoke all on function cancel_purchase_order(uuid) from public, anon, authenticated;
revoke all on function receive_purchase_order(uuid, jsonb) from public, anon, authenticated;

grant execute on function save_sales_order(jsonb, uuid) to authenticated, service_role;
grant execute on function submit_sales_order(uuid) to authenticated, service_role;
grant execute on function confirm_sales_order(uuid) to authenticated, service_role;
grant execute on function cancel_sales_order(uuid) to authenticated, service_role;
grant execute on function dispatch_sales_order(uuid, jsonb) to authenticated, service_role;
grant execute on function save_purchase_order(jsonb, uuid) to authenticated, service_role;
grant execute on function submit_purchase_order(uuid) to authenticated, service_role;
grant execute on function place_purchase_order(uuid) to authenticated, service_role;
grant execute on function cancel_purchase_order(uuid) to authenticated, service_role;
grant execute on function receive_purchase_order(uuid, jsonb) to authenticated, service_role;

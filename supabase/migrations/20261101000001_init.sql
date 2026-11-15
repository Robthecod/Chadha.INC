-- ===========================================================================
-- Chadha INC — ERP core schema
-- ===========================================================================
-- Design notes
--  * UUID primary keys everywhere.
--  * Inventory is a ledger. `inventory_movements` is the source of truth;
--    `inventory_balances` is a derived table maintained only inside the
--    SECURITY INVOKER functions in 0002. Nothing in the UI writes a balance.
--  * Stock-changing operations are functions so that a receipt, a dispatch or
--    a two-legged warehouse transfer is one atomic database transaction.
--  * Identifier types are rows, not columns, so new identifier types can be
--    added without a schema migration.
--  * Supplier part numbers live in product_suppliers, never in the global
--    identifier space.
-- ===========================================================================

-- gen_random_uuid() is built into PostgreSQL 13+; no extension is required.

-- ---------------------------------------------------------------------------
-- Shared updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Trigger functions do not need client EXECUTE (PostgreSQL grants it to PUBLIC
-- by default).
revoke all on function set_updated_at() from public;

-- ---------------------------------------------------------------------------
-- Canonical form for codes and identifiers: trim, collapse runs of whitespace
-- to one space, upper-case. The client applies the same rule, and the unique
-- indexes below use this function, so "ACM  0101" and "ACM 0101" cannot both
-- exist as separate products or identifiers.
-- ---------------------------------------------------------------------------
create or replace function normalize_code(p_value text)
returns text
language sql
immutable
strict
set search_path = public, pg_temp
as $$
  select upper(regexp_replace(btrim(p_value), '\s+', ' ', 'g'));
$$;

-- ---------------------------------------------------------------------------
-- profiles (Supabase Auth is not wired up yet; the table is ready for it)
-- ---------------------------------------------------------------------------
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  role text not null default 'staff' check (role in ('admin', 'manager', 'staff')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Warehouses (exactly two in the prototype, but modelled as data)
-- ---------------------------------------------------------------------------
create table warehouses (
  id uuid primary key default gen_random_uuid(),
  code text not null check (code = upper(btrim(code)) and code <> ''),
  name text not null check (btrim(name) <> ''),
  location text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint warehouses_code_key unique (code)
);

-- ---------------------------------------------------------------------------
-- Flexible identifier types. Labels are preserved exactly as supplied by the
-- business; their meanings are deliberately not interpreted.
-- ---------------------------------------------------------------------------
create table identifier_types (
  id uuid primary key default gen_random_uuid(),
  key text not null check (key = lower(btrim(key)) and key <> ''),
  label text not null check (btrim(label) <> ''),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint identifier_types_key_key unique (key)
);

-- ---------------------------------------------------------------------------
-- Products
-- ---------------------------------------------------------------------------
create table products (
  id uuid primary key default gen_random_uuid(),
  code text not null check (code = upper(btrim(code)) and code <> ''),
  description_english text not null check (btrim(description_english) <> ''),
  description_spanish text,
  description_french text,
  application_brand text,
  application_model text,
  remarks text,
  photo_url text,
  unit text not null default 'PCS' check (btrim(unit) <> ''),
  brand text,
  low_stock_threshold integer not null default 10 check (low_stock_threshold >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Unique on the canonical form, not the raw text, so whitespace variants of a
-- code are rejected as duplicates.
create unique index products_code_key on products (normalize_code(code));

create trigger products_set_updated_at
  before update on products
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- Product identifiers (OE, STGP, SSP, IBR, CML, MAN, ACS, AMS, CYM, MISC,
-- barcode — all rows, no meaning assigned).
-- ---------------------------------------------------------------------------
create table product_identifiers (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products (id) on delete cascade,
  identifier_type_id uuid not null references identifier_types (id) on delete restrict,
  value text not null check (btrim(value) <> ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One value may identify only one product per identifier type. This is what
-- prevents a second product record being created for an existing OE number.
create unique index product_identifiers_type_value_key
  on product_identifiers (identifier_type_id, normalize_code(value));

create index product_identifiers_product_idx on product_identifiers (product_id);
create index product_identifiers_value_idx on product_identifiers (normalize_code(value));

-- ---------------------------------------------------------------------------
-- Suppliers and buyers
-- ---------------------------------------------------------------------------
create table suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  contact_name text,
  email text,
  phone text,
  country text not null default 'India',
  address text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint suppliers_name_country_key unique (name, country)
);

create table buyers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  contact_name text,
  email text,
  phone text,
  country text not null,
  address text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint buyers_name_country_key unique (name, country)
);

-- ---------------------------------------------------------------------------
-- Product ↔ supplier, carrying the vendor's own code for that product.
-- A vendor's code must resolve to exactly one product for that vendor.
-- ---------------------------------------------------------------------------
create table product_suppliers (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products (id) on delete cascade,
  supplier_id uuid not null references suppliers (id) on delete restrict,
  supplier_part_no text not null check (btrim(supplier_part_no) <> ''),
  is_preferred boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_suppliers_product_supplier_key unique (product_id, supplier_id)
);

create unique index product_suppliers_supplier_code_key
  on product_suppliers (supplier_id, normalize_code(supplier_part_no));

create index product_suppliers_product_idx on product_suppliers (product_id);
create index product_suppliers_code_idx on product_suppliers (normalize_code(supplier_part_no));

-- At most one preferred supplier per product.
create unique index product_suppliers_one_preferred_key
  on product_suppliers (product_id) where is_preferred;

-- ---------------------------------------------------------------------------
-- Transaction reference counters (atomic, per type and calendar year)
-- ---------------------------------------------------------------------------
create table transaction_counters (
  prefix text not null,
  year integer not null,
  last_value integer not null default 0 check (last_value >= 0),
  primary key (prefix, year)
);

-- ---------------------------------------------------------------------------
-- Transactions (header)
-- ---------------------------------------------------------------------------
create table transactions (
  id uuid primary key default gen_random_uuid(),
  reference text not null,
  type text not null check (type in ('purchase', 'sale', 'transfer', 'adjustment')),
  status text not null default 'draft'
    check (status in ('draft', 'received', 'dispatched', 'completed', 'cancelled')),
  transaction_date date not null,
  supplier_id uuid references suppliers (id) on delete restrict,
  buyer_id uuid references buyers (id) on delete restrict,
  source_warehouse_id uuid references warehouses (id) on delete restrict,
  destination_warehouse_id uuid references warehouses (id) on delete restrict,
  notes text,
  created_by uuid references profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint transactions_reference_key unique (reference),

  -- Party must match the transaction type.
  constraint transactions_party_by_type check (
    (type = 'purchase' and supplier_id is not null and buyer_id is null)
    or (type = 'sale' and buyer_id is not null and supplier_id is null)
    or (type in ('transfer', 'adjustment') and supplier_id is null and buyer_id is null)
  ),

  -- Warehouses must match the transaction type.
  --   purchase   -> destination = receiving warehouse
  --   sale       -> source      = dispatching warehouse
  --   transfer   -> both, and different
  --   adjustment -> destination = warehouse being adjusted
  constraint transactions_warehouse_by_type check (
    (type = 'purchase' and destination_warehouse_id is not null and source_warehouse_id is null)
    or (type = 'sale' and source_warehouse_id is not null and destination_warehouse_id is null)
    or (type = 'transfer' and source_warehouse_id is not null
        and destination_warehouse_id is not null
        and source_warehouse_id <> destination_warehouse_id)
    or (type = 'adjustment' and destination_warehouse_id is not null
        and source_warehouse_id is null)
  ),

  -- Only the stock-bearing status is valid for each type.
  constraint transactions_status_by_type check (
    status in ('draft', 'cancelled')
    or (type = 'purchase' and status = 'received')
    or (type = 'sale' and status = 'dispatched')
    or (type in ('transfer', 'adjustment') and status = 'completed')
  )
);

create trigger transactions_set_updated_at
  before update on transactions
  for each row execute function set_updated_at();

create index transactions_date_idx on transactions (transaction_date desc, created_at desc);
create index transactions_type_idx on transactions (type);
create index transactions_status_idx on transactions (status);
create index transactions_supplier_idx on transactions (supplier_id);
create index transactions_buyer_idx on transactions (buyer_id);
create index transactions_reference_search_idx on transactions (upper(reference));

-- ---------------------------------------------------------------------------
-- Transaction line items
-- ---------------------------------------------------------------------------
create table transaction_items (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references transactions (id) on delete cascade,
  product_id uuid not null references products (id) on delete restrict,
  quantity integer not null check (quantity <> 0),
  created_at timestamptz not null default now(),
  constraint transaction_items_unique_product unique (transaction_id, product_id)
);

create index transaction_items_transaction_idx on transaction_items (transaction_id);
create index transaction_items_product_idx on transaction_items (product_id);

-- ---------------------------------------------------------------------------
-- Inventory ledger. Signed delta. Never updated or deleted by the app.
-- ---------------------------------------------------------------------------
create table inventory_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products (id) on delete restrict,
  warehouse_id uuid not null references warehouses (id) on delete restrict,
  movement_type text not null
    check (movement_type in ('receipt', 'issue', 'transfer_in', 'transfer_out', 'adjustment')),
  quantity_delta integer not null check (quantity_delta <> 0),
  transaction_id uuid not null references transactions (id) on delete restrict,
  note text,
  created_by uuid references profiles (id),
  created_at timestamptz not null default now(),

  -- Direction is implied by the movement type, so a receipt can never be
  -- stored as a negative quantity or an issue as a positive one.
  constraint inventory_movements_sign check (
    (movement_type in ('receipt', 'transfer_in') and quantity_delta > 0)
    or (movement_type in ('issue', 'transfer_out') and quantity_delta < 0)
    or movement_type = 'adjustment'
  )
);

create index inventory_movements_product_warehouse_idx
  on inventory_movements (product_id, warehouse_id, created_at desc);
create index inventory_movements_transaction_idx on inventory_movements (transaction_id);
create index inventory_movements_created_at_idx on inventory_movements (created_at desc);
create index inventory_movements_warehouse_idx on inventory_movements (warehouse_id);

-- ---------------------------------------------------------------------------
-- Derived balance table. Maintained by 0002 functions only.
-- The non-negative check is a last line of defence against negative stock.
-- ---------------------------------------------------------------------------
create table inventory_balances (
  product_id uuid not null references products (id) on delete cascade,
  warehouse_id uuid not null references warehouses (id) on delete restrict,
  quantity integer not null default 0 check (quantity >= 0),
  updated_at timestamptz not null default now(),
  primary key (product_id, warehouse_id)
);

-- ---------------------------------------------------------------------------
-- Documents (files live in private Supabase Storage; metadata lives here)
-- ---------------------------------------------------------------------------
create table documents (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references transactions (id) on delete cascade,
  file_name text not null check (btrim(file_name) <> ''),
  file_type text not null,
  file_size bigint not null check (file_size >= 0),
  storage_path text,
  is_placeholder boolean not null default false,
  notes text,
  uploaded_by uuid references profiles (id),
  uploaded_at timestamptz not null default now(),
  constraint documents_locator check (is_placeholder or storage_path is not null)
);

create index documents_transaction_idx on documents (transaction_id);
create index documents_uploaded_at_idx on documents (uploaded_at desc);

-- ---------------------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------------------
create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references profiles (id),
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb,
  created_at timestamptz not null default now()
);

create index audit_logs_entity_idx on audit_logs (entity_type, entity_id);
create index audit_logs_created_at_idx on audit_logs (created_at desc);

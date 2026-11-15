-- ===========================================================================
-- Row level security + private document storage
-- ===========================================================================
-- Least-privilege model:
--   * All catalogue and stock writes go through the SECURITY DEFINER functions
--     in 0002, so clients only need SELECT on those tables. This also means a
--     client cannot bypass auditing or the identifier/vendor-code rules.
--   * Suppliers, buyers and document metadata are written directly and are
--     therefore granted INSERT/UPDATE/DELETE with RLS policies.
--   * Inventory ledger, balances, counters and audit log are read-only (or
--     completely hidden from clients), which prevents forged stock or history.
--   * Profiles are self-service only; users may change their name, never their
--     role.
-- ===========================================================================

alter table profiles enable row level security;
alter table warehouses enable row level security;
alter table identifier_types enable row level security;
alter table products enable row level security;
alter table product_identifiers enable row level security;
alter table product_suppliers enable row level security;
alter table suppliers enable row level security;
alter table buyers enable row level security;
alter table transactions enable row level security;
alter table transaction_items enable row level security;
alter table inventory_movements enable row level security;
alter table inventory_balances enable row level security;
alter table documents enable row level security;
alter table audit_logs enable row level security;
alter table transaction_counters enable row level security;

-- Read-only reference data ---------------------------------------------------
create policy "warehouses readable by staff" on warehouses
  for select to authenticated using (true);

create policy "identifier types readable by staff" on identifier_types
  for select to authenticated using (true);

-- Catalogue: writes only through save_product() ------------------------------
create policy "products readable by staff" on products
  for select to authenticated using (true);

create policy "identifiers readable by staff" on product_identifiers
  for select to authenticated using (true);

create policy "product suppliers readable by staff" on product_suppliers
  for select to authenticated using (true);

-- Partners: direct writes are the normal workflow ----------------------------
create policy "suppliers readable by staff" on suppliers
  for select to authenticated using (true);
create policy "suppliers insertable by staff" on suppliers
  for insert to authenticated with check (true);
create policy "suppliers updatable by staff" on suppliers
  for update to authenticated using (true) with check (true);
create policy "suppliers deletable by staff" on suppliers
  for delete to authenticated using (true);

create policy "buyers readable by staff" on buyers
  for select to authenticated using (true);
create policy "buyers insertable by staff" on buyers
  for insert to authenticated with check (true);
create policy "buyers updatable by staff" on buyers
  for update to authenticated using (true) with check (true);
create policy "buyers deletable by staff" on buyers
  for delete to authenticated using (true);

-- Transactions: read-only, created and advanced by functions ----------------
create policy "transactions readable by staff" on transactions
  for select to authenticated using (true);
create policy "transaction items readable by staff" on transaction_items
  for select to authenticated using (true);

-- Documents: metadata is written directly, files stay in private storage ----
create policy "documents readable by staff" on documents
  for select to authenticated using (true);
create policy "documents insertable by staff" on documents
  for insert to authenticated with check (true);
create policy "documents deletable by staff" on documents
  for delete to authenticated using (true);

-- Inventory: read-only for clients, writes only through SECURITY DEFINER
-- functions (which run as the owner and are therefore not subject to RLS).
create policy "movements readable by staff" on inventory_movements
  for select to authenticated using (true);
create policy "balances readable by staff" on inventory_balances
  for select to authenticated using (true);

-- Audit log is append-only from functions; staff may read it.
create policy "audit readable by staff" on audit_logs
  for select to authenticated using (true);

-- transaction_counters intentionally has no client policy: no direct access.

-- Profiles: a user sees their own row and may change their name, not their role.
create policy "own profile readable" on profiles
  for select to authenticated using (id = auth.uid());
create policy "own profile updatable" on profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Table privileges ----------------------------------------------------------
grant usage on schema public to authenticated;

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
  documents,
  audit_logs,
  profiles
to authenticated;

grant insert, update, delete on suppliers, buyers to authenticated;
grant insert, delete on documents to authenticated;

-- Column-level update stops a user promoting their own profile.role to admin.
grant update (full_name, updated_at) on profiles to authenticated;

grant select on transaction_overview to authenticated;

-- Profiles are created by a trigger when a user signs up (Auth ready).
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.email))
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Trigger functions never need client EXECUTE.
revoke all on function handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ---------------------------------------------------------------------------
-- Private storage bucket for business documents.
-- No public URLs: the app requests short-lived signed URLs.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents',
  'documents',
  false,
  10485760, -- 10 MB, enforced by Storage as well as by the app
  array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "documents objects readable by staff"
  on storage.objects for select to authenticated
  using (bucket_id = 'documents');

create policy "documents objects uploadable by staff"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'documents');

create policy "documents objects removable by staff"
  on storage.objects for delete to authenticated
  using (bucket_id = 'documents');

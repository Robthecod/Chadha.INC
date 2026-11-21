# Chadha INC — ERP prototype

A working ERP prototype for a fictional automotive components trading and export
business based in India. It covers the catalogue, two-warehouse inventory,
purchase/sales/transfer/adjustment transactions, universal identifier search and
transaction documents.

The bundled demo dataset is fictional. Real catalogue data is added through the
Excel import, and demo rows can be removed from **Data management** once a
backup has been taken.

---

## 1. Stack

| Area | Choice |
| --- | --- |
| UI | React 18 + TypeScript |
| Build | Vite 6 |
| Styling | Tailwind CSS 3, Inter, Lucide icons |
| Validation | Zod |
| Database | PostgreSQL (Supabase schema + PL/pgSQL functions) |
| Cloud access | `@supabase/supabase-js` |
| Auth | Supabase Auth email/password (cloud mode); no sign-in in local demo mode |
| Files | Supabase Storage (private bucket) with a local fallback |
| Routing | React Router (hash routing, static-host friendly) |

---

## 2. Prerequisites

- Node.js 20+ (tested on Node 24)
- npm 10+
- Chrome, only if you want to run the browser verification script
- Optional: a Supabase project and the Supabase CLI for cloud mode

---

## 3. Install and run (local demo mode)

```bash
npm install
cp .env.example .env.local   # leave the Supabase values empty
npm run dev
```

Open <http://localhost:5173>.

With no Supabase credentials the app starts in **local demo mode** and opens
directly: there is no sign-in screen because there is no auth backend. Cloud
mode requires a real Supabase Auth session — see
[5.2](#52-supabase-auth).

- It seeds itself on first load with the fictional sample data.
- In dev/preview, the workspace is saved to `data/local-state.json` in the
  project. Products, stock, transactions and settings survive server restarts,
  a different browser or port, and clearing site data. Product photos uploaded
  through the product form are saved to `data/product-photos/` and served from
  the same dev server. Both paths are gitignored and are not served as static
  assets.
- The browser keeps a mirror in `localStorage` (`vertex-erp:state:v1`) for
  offline/static fallback. Document blobs still live under
  `vertex-erp:document:*` in that browser.
- A persistent amber banner and the sidebar footer say **Local demo mode**.
  This is not production storage and is not shared between people.
- If the workspace file becomes unreadable, the error screen offers
  **Reset demo data**, which clears the file and rebuilds the seed. Take a
  backup first from **Data management**.

To force local mode even when credentials exist, set `VITE_DEMO_MODE=true`.

---

## 4. Environment variables

Copy `.env.example` to `.env.local`:

| Variable | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon/public key (never a service-role key) |
| `VITE_DEMO_MODE` | `true` forces local demo mode, ignoring credentials |

Cloud mode is used only when both the URL and the anon key are present and
`VITE_DEMO_MODE` is not `true`. Anything else falls back to local demo mode
rather than a half-configured client.

---

## 5. Supabase configuration

### 5.1 Create the project and apply migrations

Either use the CLI:

```bash
supabase link --project-ref <your-project-ref>
supabase db push          # applies supabase/migrations/*.sql
supabase db reset         # optional: reapply migrations AND supabase/seed.sql
```

or paste the files from `supabase/migrations/` into the SQL editor in order:

1. `20261101000001_init.sql` — tables, constraints, indexes, triggers.
2. `20261101000002_functions.sql` — reference counters, ledger functions,
   product upsert, identifier search, transaction overview view.
3. `20261101000003_rls.sql` — row level security, profile trigger, private
   storage bucket `documents` and its policies.
4. `20261102000000_operational_data.sql` — `vendor` / `is_demo` columns,
   product archiving, atomic Excel-batch import and demo summary/removal
   functions.
5. `20261103000000_orders_and_catalogue.sql` — product category, dimensions and
   weight, `product_images` with a master-image trigger, sales/purchase orders
   and their partial receipt/dispatch functions, separator-insensitive search
   and the new RLS grants. The low-stock default changes from 10 to 0 here.

`supabase/seed.sql` is generated from the same dataset as the local demo. Run it
after the migrations, or let `supabase db reset` do it automatically.

**Storage:** migration 0003 creates a private `documents` bucket with a 10 MB
size limit and a server-side MIME allow-list (PDF, JPEG, PNG, XLSX, DOCX). If
your project restricts DDL on storage, create a private bucket named
`documents` manually with the same limits. The app also checks the extension
and reported MIME type before uploading. Files are only ever opened through
short-lived signed URLs (120 seconds); no public URL is used.

**Auth:** the schema contains `profiles`, a `handle_new_user()` trigger on
`auth.users`, and RLS policies scoped to `authenticated`. Create an email/password
user under **Authentication → Users** in the Supabase dashboard before signing
in; the trigger creates the matching `profiles` row. An anonymous client cannot
read data.
For a throw-away evaluation project only, you may apply
`supabase/optional/demo-anon-access.sql`. It grants anonymous SELECT on the
business tables, EXECUTE on the validated stock/catalogue functions, and
INSERT/UPDATE/DELETE on partners and document metadata only. It deliberately
does **not** grant direct writes to products, identifiers, transactions, the
inventory ledger, balances, counters or the audit log. It is outside
`supabase/migrations/` so it is never applied automatically. **Do not use it
with real data.**

Then create `.env.local`:

```bash
VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
VITE_DEMO_MODE=false
```

Reload the app. The sidebar footer switches to **Supabase cloud**, and the
workspace shows a sign-in screen until Supabase Auth returns a session.

### 5.2 Supabase Auth

Cloud mode uses real Supabase Auth email/password sign-in:

1. Create the user in Supabase under **Authentication → Users** (email plus
   password, confirmed). The `handle_new_user()` trigger inserts the matching
   `profiles` row.
2. Enter that email and password on the app's **Sign in** screen.

Session handling:

- `supabase.auth.signInWithPassword()` establishes the session.
- `supabase.auth.getSession()` restores a persisted session on page load, and
  `onAuthStateChange` keeps the UI in sync with sign-in, sign-out, token refresh
  and auth events in other tabs.
- The session is persisted by `supabase-js` in browser storage and the access
  token is refreshed automatically. It is a normal Supabase JWT; RLS grants data
  access to the `authenticated` role, so the login screen is not what protects
  the database.
- Database initialisation waits for a session. Without one, no cloud queries run.
- **Sign out** in the sidebar footer calls `supabase.auth.signOut()` (and clears
  the local session as a fallback if the server is unreachable).
- `detectSessionInUrl` is disabled because the app uses `HashRouter`; email
  confirmation and recovery links are not handled in-app yet. Confirm users in
  the Supabase dashboard.

Local demo mode (`VITE_DEMO_MODE=true` or no credentials) has **no sign-in**: its
data lives in `data/local-state.json`, `data/product-photos/` and that browser's
storage, and is not protected by Supabase Auth or RLS.

Still not built:

- sign-up, invite and password-reset UI,
- populating `transactions.created_by`,
  `inventory_movements.created_by`, `documents.uploaded_by` and
  `audit_logs.actor_id`,
- role checks beyond the coarse `authenticated` policies.

Do not treat the prototype's authorisation model as production-ready.

---

## 6. Database design

### 6.1 Tables

| Table | Purpose |
| --- | --- |
| `warehouses` | Physical locations (two seeded) |
| `identifier_types` | Flexible identifier vocabulary: OE, STGP, SSP, IBR, CML, MAN, ACS, AMS, CYM, MISC, barcode |
| `products` | Stable internal id, internal `code`, descriptions, category, unit, brand, vendor, application, dimensions, weight, threshold, archive and demo flags |
| `product_identifiers` | One row per identifier value; unique per type across the catalogue |
| `product_images` | Every picture for a product; at most one row per product is the master, which drives `products.photo_url` |
| `suppliers` / `buyers` | Partner records with contact, country, address, notes |
| `product_suppliers` | Many-to-many link carrying each vendor's own part number |
| `sales_orders` / `sales_order_items` | Customer orders with agreed quantities, prices and terms; transition to transactions |
| `purchase_orders` / `purchase_order_items` | Vendor orders with negotiated quantities and expected delivery; partial receipts tracked per line |
| `order_events` | Append-only order history (created, edited, submitted, confirmed, ordered, dispatched, received, cancelled) |
| `transactions` | Header: reference, type, status, date, party, warehouses, notes |
| `transaction_items` | Line items: one product per transaction, quantity |
| `inventory_movements` | Append-only ledger: product, warehouse, type, signed delta, transaction, note, timestamp |
| `inventory_balances` | Derived per product/warehouse balance, maintained only by functions |
| `documents` | File metadata linked to a transaction; binaries live in Storage |
| `profiles` | Supabase Auth user profile (id = `auth.users.id`) |
| `audit_logs` | Append-only audit entries written by functions |
| `transaction_counters` | Atomic per-type, per-year reference sequence |

All primary keys are UUIDs. Foreign keys, check constraints, unique indexes and
timestamps are defined in the migration. Indexes cover identifier values,
barcode/OE lookups, transaction dates, statuses, parties, movement history and
document links.

### 6.2 Key relationships

```
products 1 ── * product_identifiers * ── 1 identifier_types
products 1 ── * product_suppliers   * ── 1 suppliers
products 1 ── * product_images
sales_orders 1 ── * sales_order_items * ── 1 products
purchase_orders 1 ── * purchase_order_items * ── 1 products
sales_orders / purchase_orders 1 ── 0..1 transactions
transactions 1 ── * transaction_items * ── 1 products
transactions 1 ── * inventory_movements
transactions 1 ── * documents
products 1 ── * inventory_movements * ── 1 warehouses
products 1 ── * inventory_balances  * ── 1 warehouses
```

- A product can have many identifiers and many suppliers.
- A supplier can supply many products and has a distinct part number per product.
- A transaction has many line items and many documents.
- A product has stock in each warehouse; balances are derived from the ledger.

### 6.3 Inventory is a ledger, not a number

`inventory_movements` is the source of truth. A movement's `quantity_delta` is
signed and its direction is constrained by its type:

- `receipt` and `transfer_in` must be positive.
- `issue` and `transfer_out` must be negative.
- `adjustment` may be either, but never zero.

Local mode derives every balance from the ledger at read time. Supabase
maintains `inventory_balances` incrementally inside the stock functions, with
`quantity >= 0` as a database-level backstop, and `rebuild_inventory_balances()`
recomputes it from the ledger (used by the seed and as a consistency check).
A test asserts that the balance table equals the ledger sum.

### 6.4 Atomic stock operations

All stock changes run inside PL/pgSQL functions and therefore in one database
transaction:

| Function | Effect |
| --- | --- |
| `create_transaction(...)` | Draft purchase/sale/transfer; adjustment applied immediately |
| `receive_purchase(id)` | All receipt movements + status → `received` |
| `dispatch_sale(id)` | All issue movements + status → `dispatched`; blocked if any line is short |
| `complete_transfer(id)` | `transfer_out` + `transfer_in` for every line + status → `completed` |
| `cancel_transaction(id)` | Drafts only; never touches stock |
| `apply_stock_movement(...)` | Internal only; locks the product row and writes ledger + balance |
| `list_inventory_movements(...)` | Joined movement history with a SQL window-function running balance |
| `save_sales_order(...)` / `save_purchase_order(...)` | Create or edit a draft/pending order; no stock effect |
| `confirm_sales_order(id)` | Confirms the order and creates its linked sale transaction as a draft |
| `dispatch_sales_order(id, items)` | Posts issue movements for the sent quantities, keeps the rest outstanding |
| `place_purchase_order(id)` | Records the order with the vendor and creates its linked draft purchase transaction |
| `receive_purchase_order(id, items)` | Posts receipt movements for the arrived quantities; only these increase stock |
| `cancel_sales_order` / `cancel_purchase_order` | Cancels only when no stock has moved on the linked transaction |

The local adapter mirrors this by applying each operation to a deep clone and
persisting only if every rule passes.

### 6.5 Workflow model

The prototype uses a deliberately small workflow that can grow later:

- **Purchase** — draft → *receive goods* → received.
- **Sale** — draft → *dispatch goods* → dispatched.
- **Transfer** — draft → *complete transfer* → completed (both legs).
- **Adjustment** — applied at creation, status completed.

Creating a purchase or sale has **no stock effect**. The stock event is an
explicit action on the transaction, so order confirmation, partial receipts,
dispatch notes and returns can be inserted later without changing the ledger.

### 6.5.1 Sales and purchase orders

Orders are deliberately separate records from transactions:

- **Sales order** — draft → pending confirmation → confirmed → partially
  dispatched → completed (or cancelled). Confirming creates the linked sale
  transaction in `draft`. A dispatch posts issue movements for the quantities
  actually sent and sets the transaction to `partially_dispatched` or
  `dispatched`.
- **Purchase order** — draft → pending confirmation → ordered → partially
  received → received (or cancelled). Placing creates the linked purchase
  transaction in `draft`. A goods receipt posts receipt movements into the
  destination warehouse and sets the transaction to `partially_received` or
  `received`.

Per-line `processed_quantity` holds what actually moved, so outstanding
quantities are always `quantity - processed_quantity`. Confirmation is idempotent
in practice: a second call is rejected rather than creating a duplicate
transaction. Every transition is written to `order_events` and `audit_logs`.

### 6.6 Transaction references

Generated inside the database from `transaction_counters` using an atomic
upsert: `PREFIX-YYYY-NNNN` (`PUR`, `SAL`, `TRF`, `ADJ`), unique per type and
calendar year. The local adapter derives the same sequence from existing
records.

### 6.7 Universal identifier search

`search_identifiers(query)` performs an exact, case-insensitive match that
ignores spaces, hyphens and separators (`OE-12345`, `OE12345` and `OE 12345` are
the same key). Stored values are never changed. It carries `normalize_search()`
and mirrors the client's `normalizeSearch()`. Matching covers three sources:

1. the product's internal `code`,
2. every `product_identifiers` value (all identifier types),
3. every `product_suppliers.supplier_part_no` (vendor codes).

The UI shows **all** matching products with the identifier source that matched
each one (including the supplier name for vendor codes), then every transaction
containing those products, newest first. When several products match, the
result is not narrowed silently. Transaction references are searched in a
separate category. Partial/fuzzy search and extra filters are intentionally not
enabled yet; the service boundary is in place to add them.

---

## 7. Architecture

```
src/
  types/domain.ts          Domain types shared by adapters and UI
  data/
    adapter.ts             The persistence contract
    db.ts                  Chooses Supabase or local demo mode
    local/                 File/localStorage adapter, ledger helpers, read models
    supabase/              Supabase adapter + client
    seed/                  Fictional dataset and seed builder (single source)
  lib/                     Formatting, errors, references, Zod schemas
  hooks/useAsync.ts        Loading/error-aware data hook
  state/AppDataContext.tsx Adapter + global refresh version
  components/ui/           Buttons, fields, table, modal, toast, states
  components/layout/       Sidebar, shell, mode banner
  features/                Dashboard, products, inventory, transactions,
                           search, partners, documents
supabase/
  migrations/              Schema, functions, RLS/storage
  seed.sql                 Generated sample data
  optional/                Evaluation-only anon policies
scripts/
  generate-seed-sql.ts     Regenerates supabase/seed.sql
  verify-acceptance.ts     Tests A–I against the local adapter
  verify-supabase-sql.ts   Applies the SQL to an in-process Postgres
  verify-ui.ts             Browser smoke test of the main workflows
```

The UI never imports Supabase or `localStorage` directly; everything goes
through `DataAdapter`. Switching storage backend is configuration, not a
rewrite.

### Pages

| Route | Page |
| --- | --- |
| `/` | Dashboard |
| `/products` | Catalogue, detail, add/edit with identifiers and vendor codes |
| `/inventory` | Stock by product/warehouse/combined, movement ledger, stock actions |
| `/transactions` | All transactions, filters, type tabs |
| `/transactions/new` | Draft purchase / sale / transfer |
| `/transactions/:id` | Detail, stock event, documents |
| `/search` | Identifier and reference search |
| `/suppliers` | Supplier records and supplied products |
| `/buyers` | Buyer records |
| `/documents` | Document registry |
| `/data` | Demo-record summary, backup and safe demo removal |

---

## 7.1 Excel import and real data

Products can be loaded from an `.xlsx` workbook without fixed column
positions:

1. Open **Products → Import**.
2. Select an `.xlsx` file and choose the sheet if the workbook has several.
3. Check the suggested column mapping. The HERO CODE is the ERP product code;
   OE, STGP, SSP, IBR, CML, MAN, ACS, AMS, CYM, MISC and barcode columns map to
   their identifier types, and the three descriptions, application, remarks,
   photo URL, unit, brand and VENDOR are preserved. Every mapping stays
   editable. Embedded worksheet images are matched to the row they are anchored
   on; a PHOTO URL in that row takes precedence.
4. Review each row. Existing product codes or identifiers block the row — the
   importer never overwrites or merges by similar descriptions. Potential
   description duplicates are warnings only.
5. Confirm. The whole batch is written atomically; if any row conflicts at the
   database, nothing from the batch is committed.

Limits and caveats:

- Only `.xlsx` is read in the browser. Save legacy `.xls` files as `.xlsx`
  first.
- Embedded JPG, PNG, WebP, GIF, BMP and TIFF images are extracted and converted
  to JPEG when the import is confirmed. Images float over a row but are matched
  by their top-left anchor; floating images that are not anchored to a data row
  and unsupported formats such as EMF/WMF are skipped with a warning.
- A PHOTO URL is used when the mapped cell contains a link. Non-URL PHOTO text
  falls back to the embedded image on that row, if there is one.
- Photo upload failures do not roll back the catalogue rows; the import result
  reports which rows were saved without a photo.
- Existing product codes remain blocked. The importer does not merge photos into
  products that are already in the catalogue; use the product edit form to add a
  photo to an existing product.
- Multi-value identifier cells (for example `A / B` or `A + B`) are stored
  verbatim as one value; they are not split.
- Low stock threshold is not in the sample sheet and defaults to 10.
- The import creates catalogue rows only. It does **not** create opening stock,
  purchases or sales.

Re-importing the same sheet is safe: every existing code is blocked rather than
overwritten. In dev/preview the imported catalogue is written to
`data/local-state.json`, so you do not need to import the workbook again after
restarting the server.

### Demo data removal

**Data management** (`/data`) lists exactly which records are marked as demo,
with counts and labels. Before removal:

1. Click **Download local backup** in local mode. In cloud mode, take a Supabase
   dashboard/CLI backup and tick the confirmation box.
2. Review the record list.
3. Click **Remove demonstration data** and confirm.

Only rows explicitly marked `is_demo` are deleted, together with their
identifiers, supplier links, movement rows and demo documents. Warehouses,
identifier types, configuration and every user-created row stay. Removal is
blocked, without deleting anything, if one of your own transactions uses a demo
product, supplier or buyer. Archived products are retained; use archive/restore
on the product detail instead of deleting history.

---

## 8. Sample data

Seeded once in local mode and generated into `supabase/seed.sql`:

- **20 products** across brakes, filtration, clutch, bearings, suspension,
  steering, engine, electrical and hydraulic categories.
- **5 fictional suppliers** in India.
- **2 buyers**: Drakensberg Motor Spares (South Africa) and Al Noor Auto Trading
  (UAE).
- **Exactly 2 warehouses**: `WH1` Bhiwandi, `WH2` Opera House, Mumbai, Maharashtra, India.
- Multiple identifiers on many products, including **OE-12345** for
  `ACM-BRK-0101`.
- Four products with two suppliers and two different vendor codes each.
- **19 transactions**: 8 purchases, 6 sales, 3 transfers, 2 adjustments
  (including one draft purchase and one draft sale).
- **56 ledger movements** across both warehouses (receipts, issues, transfers,
  signed adjustments).
- **5 placeholder documents** attached to transactions (metadata only, no file).

Every seeded row carries an explicit `is_demo` marker; nothing is identified as
demo by name or description. The local v1→v2 state migration marks only the
deterministic seed UUIDs.

Every seed operation is applied in chronological order against the ledger
rules, so the sample data cannot overdraw a warehouse. Balances displayed on the
dashboard, inventory and search results are all derived from the same
movements. Total seeded stock is **2,647 units**.

Regenerate the SQL after editing `src/data/seed/dataset.ts`:

```bash
npm run seed:sql
```

---

## 9. Verification

```bash
npm run typecheck     # TypeScript
npm run build         # production build
npm run verify        # acceptance tests A–J on the local adapter
npm run verify:sql    # migrations + seed + SQL functions on PGlite
npm run verify:ui     # browser smoke test (needs `npm run dev` running)
```

### What the scripts cover

- `verify` (28 checks): seed counts and ledger consistency, identifier search
  from internal code / OE / vendor codes, duplicate identifier rejection,
  two suppliers with distinct codes, receipt +100, transfer ±20, dispatch −30,
  newest-first search, reference search separation, document upload and read
  back, blocked over-dispatch with no balance or ledger change, blocked negative
  adjustment, persistence across a new adapter instance, unique references,
  atomic product import with vendor/unit preservation, archive/restore, and
  demo removal that keeps user products.
- `verify:sql` (27 checks): applies the real migrations and generated seed to
  an in-process PostgreSQL (PGlite), then repeats the receipt, transfer,
  dispatch, over-dispatch rollback, adjustment, duplicate constraints
  (including whitespace variants of codes and identifiers), identifier search,
  movement running balances and balance-vs-ledger checks against the PL/pgSQL
  functions. It also stubs the Supabase `auth`/`storage` schemas, applies
  `0003_rls.sql` and the optional demo script, and uses `SET ROLE` to prove
  that anonymous callers cannot execute the stock functions or forge ledger and
  balance rows, that authenticated staff cannot write stock directly, and that
  a staff profile cannot promote itself to another role. It also covers vendor
  persistence, archive/restore, atomic import with rollback on a duplicate, and
  demo summary/removal inside a rolled-back transaction.
- `verify:ui` (11 checks): local-mode opening without a sign-in gate, dashboard
  rendering and demo-mode labelling, sidebar navigation, OE/vendor/reference
  search, receiving stock through the form, blocked over-dispatch through the
  UI, document upload surviving a reload, mobile navigation and no console
  errors. Uses the installed Chrome via `playwright-core`; no browser download
  is required. The suite sets `vertex-erp:disable-file-store` so it never reads
  or overwrites the real `data/local-state.json`. Supabase Auth needs a live
  project, so it is not exercised here.

### What is not covered

- The Supabase adapter has not been run against a live Supabase project here.
  PostgREST response shapes, real `auth.users` sign-in and Storage signed URLs
  still need a live project check. The SQL itself, including the policies in
  `0003_rls.sql`, is tested on real PostgreSQL semantics (PGlite) with stubbed
  Supabase schemas.
- Storage object policies are created but not exercised against real Supabase
  Storage; the bucket limits and MIME allow-list are enforced by Storage itself.
- No load, performance or concurrency stress testing.
- `npm audit` reports no known vulnerabilities at the versions in
  `package-lock.json` (React Router 7, Zod 4). Re-run it after dependency
  changes.

---

## 10. Acceptance tests

| Test | Where it is verified |
| --- | --- |
| A. Product identification (OE-12345 + internal + vendor code) | `npm run verify`, `npm run verify:ui` |
| B. Multiple suppliers with distinct codes | `npm run verify`, `npm run verify:sql` |
| C. Receipt of 100 units | `npm run verify`, `npm run verify:sql`, receive form in UI |
| D. Transfer 20 units between warehouses | `npm run verify`, `npm run verify:sql` |
| E. Dispatch 30 units | `npm run verify`, `npm run verify:sql` |
| F. Search OE-12345, newest first | `npm run verify`, `npm run verify:ui` |
| G. Attach and open an invoice | `npm run verify`, `npm run verify:ui` |
| H. Over-dispatch fails without changing stock | `npm run verify`, `npm run verify:sql`, `npm run verify:ui` |
| I. Data survives a refresh | `npm run verify`, `npm run verify:ui` (page reload) |

---

## 11. Completed features

- Catalogue CRUD with English/Spanish/French descriptions, category, brand,
  vendor, application, optional dimensions (in/cm) and weight (kg/lbs/t), unit,
  remarks and a configurable low-stock threshold that defaults to 0 (disabled).
- Excel product import with editable column mapping, row validation, duplicate
  blocking, an atomic product write and embedded row images converted to JPEG.
  TIFF images (including the supplied product workbook) are supported.
- Multiple images per product with exactly one master; the master drives the
  product list, detail gallery, search results and PDF export. Uploads are
  resized to a 1600px JPEG and can also be attached by URL.
- Product archive/restore that keeps history, plus an archived-product filter.
- Explicit demo markers, a record-level demo summary, local/cloud backup gates
  and safe demo-only removal.
- Sales Orders: draft → pending → confirmed → partially dispatched → completed,
  with a linked transaction, traced dispatch quantities and an event history.
- Purchase Orders: draft → pending → ordered → partially received → received,
  with negotiated terms, partial receipts and warehouse-level stock increases.
- Dashboard built around expected incoming and outgoing quantities, separated
  from actual stock on hand, with recently confirmed orders and pending counts.
- Customisable catalogue PDF export: product selection (including select-all
  matching the current search), per-field chooser, product-card preview and
  browser print/PDF output.
- Transactions category filter (product category) replacing the previous vendor
  filter; identifier search ignores hyphens, spaces and case.
- Flexible identifier model with exact labels and per-type uniqueness.
- Many-to-many supplier links with vendor-specific part numbers and a preferred
  supplier flag.
- Two-warehouse stock with combined and per-warehouse views, search, low-stock
  filter and per-product thresholds.
- Append-only movement ledger; every balance is derived from it.
- Receipts, issues, transfers and adjustments through validated forms.
- Draft purchase/sale/transfer documents with explicit receive/dispatch/
  transfer stock events; cancellation restricted to drafts.
- Atomic multi-line operations in PostgreSQL and equivalent local behaviour.
- Negative stock blocked in the database, the adapter and the UI.
- Automatic unique references (`PUR-YYYY-NNNN`, `SAL-…`, `TRF-…`, `ADJ-…`).
- Universal exact identifier search across internal code, all identifier types
  and supplier codes, with multi-match handling.
- Separate transaction reference search.
- Transaction documents with metadata, upload/download/delete, private storage
  support, short-lived signed URLs in cloud mode and local fallback.
- Supplier and buyer records with linked-product visibility for suppliers.
- Document registry page.
- Supabase Auth email/password sign-in, persisted session restoration, token
  refresh handling, sign-out, and deferred cloud initialisation until a session
  exists.
- Responsive shell with desktop sidebar and compact mobile navigation.
- Loading, empty and error states; real success/failure notifications only after
  awaited operations.
- Audit log table written by all SQL stock/catalogue functions.
- Generated SQL seed and three verification suites.

---

## 12. Known limitations and outstanding tasks

### Security model (what is enforced)

- **No trust in the client for stock.** Catalogue and stock writes go through
  `SECURITY DEFINER` PL/pgSQL functions that lock product rows, validate every
  line and write the ledger and audit entry atomically. Clients receive only
  `SELECT` on products, transactions, movements and balances.
- **Function privileges are explicit.** PostgreSQL grants `EXECUTE` to `PUBLIC`
  by default, which would let `anon` call a definer function and bypass RLS.
  All functions are revoked from `PUBLIC`, `anon` and `authenticated`, then only
  the intended entry points are granted to `authenticated`/`service_role`. The
  optional demo script re-grants them to `anon` deliberately.
- **No direct ledger writes.** `anon` and `authenticated` have no `INSERT`,
  `UPDATE` or `DELETE` privilege on `inventory_movements`,
  `inventory_balances`, `transactions`, `products`, `product_identifiers`,
  `product_suppliers`, `transaction_counters` or `audit_logs`.
- **Profiles cannot self-escalate.** Column-level grants allow a user to update
  only their own `full_name` and `updated_at`; `profiles.role` is not writable
  by `authenticated`.
- **Duplicate detection is canonical.** Codes and identifiers are compared
  case-insensitively with trimmed, collapsed whitespace, in the app and in
  unique indexes, so whitespace variants cannot create a second product or
  identifier.
- **Documents are private.** The bucket is private, has a 10 MB limit and a MIME
  allow-list, and downloads use 120-second signed URLs. Uploads require both a
  supported extension and a compatible reported MIME type.
- **Bounded inputs.** Transaction/adjustment lines are capped at 200, identifiers
  at 40 and supplier links at 50 in validation, with matching limits in SQL.
- **Authentication is Supabase Auth.** Cloud mode requires a valid Supabase
  session; every cloud query runs as `authenticated` and is subject to RLS.
  Local demo mode has no authentication by design (its data is browser-local).
  The login screen itself is not a security boundary — the JWT and RLS are.

### Prototype limitations

- **Local workspace storage is not production storage.** The dev server writes
  state to an unencrypted `data/local-state.json` for one user, with no
  concurrency control or remote backup. Document blobs remain in browser
  `localStorage` and are capped at 1.5 MB each, so clearing site data removes
  attachments even though catalogue rows are kept. Product image uploads use
  `data/product-photos/` through the dev/preview server; the JSON backup does
  not contain those files, and a static or hosted deployment has no upload
  endpoint. Attach images by URL there, or add a Supabase Storage uploader.
  It is deliberately labelled in the UI.
- **Supabase Auth is implemented but not exercised against a live project here.**
  Sign-in, session restore, refresh and sign-out need a real project check. There
  is no sign-up, invite or password-reset UI. `created_by` / `uploaded_by` /
  `actor_id` remain null.
- **Embedded Excel images depend on sheet anchors.** Images are matched by the
  worksheet row of their top-left anchor; floating or unanchored images,
  EMF/WMF files, and pasted objects without a raster image are skipped. `.xls`
  files must be saved as `.xlsx` first.
- **No opening balances or transactions were supplied with the product sheet.**
  Importing products does not create stock, purchases or sales; those need a
  separate transaction or stock-entry step. Transaction pricing and reversal
  workflows remain unimplemented.
- **No reversal workflow.** Received purchases and dispatched sales cannot be
  cancelled or reversed; only drafts can be cancelled. Returns, credit notes
  and corrections are future work. Partial receipts and partial dispatches are
  supported through purchase/sales orders.
- **No accounting, tax, Tally, payroll, shipping or export documentation.**
  Billing is a navigation placeholder only. Order lines can carry an agreed
  unit price, but transactions themselves still have no monetary fields and no
  invoice document is generated by the ERP.
- **No batch, manufacturing-date or expiry tracking**, as required.
- **Exact identifier search only** (separator- and case-insensitive). No
  partial/fuzzy search, date filters or
  advanced query builder yet.
- **Client-side list limits** (200–500 rows) instead of server-side pagination.
- **Sample documents are placeholders** with no file behind them; they are
  labelled and cannot be opened until a real file is uploaded.
- **Timezone:** movement timestamps are stored in UTC and rendered in local time.
- **Single-currency, single-company** assumption.
- **Supabase cloud path is implemented but not exercised end-to-end** in this
  environment. RLS and function privileges are covered by `verify:sql`; real
  Storage policies and the live adapter are not.
- **Coarse authorisation.** Every authenticated user is treated as staff; there
  are no separate roles/permissions beyond `profiles.role`, and no rate
  limiting. Raw database error messages are surfaced to the UI.
- **No security headers or CSP** are configured in the Vite prototype; add them
  at the hosting layer in production.

### Suggested next steps

1. Add Supabase Auth invites, sign-up and password-reset flows, then set actor
   columns from the signed-in user.
2. Verify migrations, RLS, storage policies and the Supabase adapter against a
   real project; add integration tests there.
3. Add reversals/returns and split the workflow into order confirmation, goods
   receipt, dispatch and invoicing stages.
4. Add pagination, saved views and advanced search filters.
5. Add product image uploads (currently a URL field) and a document type field.
6. Add stock reconciliation reports (ledger vs balance) to the UI.

### Business assumptions made

- "Vendor" and "supplier" are the same party.
- An identifier value can belong to only one product per identifier type; vendor
  part numbers are unique per supplier.
- Low stock means total stock across active warehouses ≤ the product threshold;
  a threshold of 0 disables the warning.
- Quantities are whole numbers with no unit conversion.
- An adjustment applies to one warehouse; its `destination_warehouse_id` is the
  warehouse being adjusted (documented in the schema comment).
- "Issue stock" is a negative adjustment with a mandatory reason.
- Purchases require a supplier; sales require a buyer; transfers require two
  different warehouses.

---

## 13. Scripts reference

| Command | Description |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | Typecheck and production build |
| `npm run preview` | Preview the production build |
| `npm run typecheck` | TypeScript project check |
| `npm run seed:sql` | Regenerate `supabase/seed.sql` from the shared dataset |
| `npm run verify` | Adapter acceptance tests A–I |
| `npm run verify:sql` | Schema + seed + stock functions on in-process PostgreSQL |
| `npm run verify:ui` | Browser smoke test against a running dev server |
| `LOCAL_DATA_FILE=...` | Optional dev-server override for the local workspace file path |
| `LOCAL_PHOTO_DIR=...` | Optional dev-server override for the uploaded product photo folder |
| `npm run desktop` | Run the app as a desktop window against the current build |
| `npm run desktop:build` | Build `release/Chadha-INC-ERP-Setup-<version>.exe` and the portable exe |
| `npm run icon` | Regenerate `build/icon.ico` + `build/icon.png` from `logo.png` |
| `npm run prepare:seed` | Stage `data/local-state.json` + photos as the desktop app's first-run workspace |

## 14. Desktop app (.exe) and working from another device

The same app ships as a Windows desktop application. `npm run desktop:build`
produces two files in `release/`:

| File | Use |
| --- | --- |
| `Chadha-INC-ERP-Setup-0.1.0.exe` | Installer — Start-menu and desktop shortcuts |
| `Chadha-INC-ERP-Portable-0.1.0.exe` | Single file, no install |

**How it runs.** Electron starts a small HTTP server on port `4317` (falling back
to `4318`, `4319`, … if that is taken), bound to `0.0.0.0`, and opens a window
pointed at it. The server serves the built app and the same
`/__local-data/*` endpoints the dev server provides, so there is one shared
workspace file rather than per-browser storage.

**Where the data lives.** `%APPDATA%\chadha-inc-erp\workspace\` —
`local-state.json` plus `product-photos\`. It is separate from the repo's
`data/` folder, so installing, updating or moving the app never touches it.

**First launch carries the catalogue over.** `npm run desktop:build` stages the
current `data/local-state.json` and `data/product-photos/` into the build, and
the app copies them into its workspace the first time it starts. After that a
marker file (`.seeded-from-bundle`) stops it happening again, so a workspace you
later reset stays reset. To move data across after the first launch, copy
`data/local-state.json` into that folder while the app is closed.

**Using it from a MacBook on the same Wi-Fi.** Open the **Workspace** menu and
choose *Copy address for other devices* (it looks like
`http://192.168.1.24:4317/`), then open that URL in the MacBook's browser. Both
devices read and write the same workspace, because the state lives on the
Windows machine, not in the browser.

Notes:

- The Windows PC must be on and the app must be running; closing it stops the
  server.
- The first launch may raise a Windows Firewall prompt — allow access on
  **Private** networks, otherwise the MacBook cannot connect.
- Both machines must be on the same network, and client isolation on guest
  Wi-Fi will block it.
- There is no login on the LAN address, so only use it on a network you trust.
- Set `ERP_PORT` to fix a different port.

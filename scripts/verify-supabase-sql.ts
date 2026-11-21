/**
 * Validates the real PostgreSQL schema and stock functions using PGlite, an
 * in-process Postgres build. This is a development check only and is not part
 * of the browser bundle.
 *
 * Run: npm run verify:sql
 *
 * It applies 0001_init.sql, 0002_functions.sql and the generated seed, then
 * repeats the inventory acceptance tests against the SQL functions. It also
 * stubs the Supabase auth/storage schemas, applies 0003_rls.sql and the
 * optional demo script, and switches role with SET ROLE to prove that anon
 * cannot call the SECURITY DEFINER stock functions or forge ledger rows.
 * Storage object policies and real Supabase Auth are still only exercised on a
 * live project — see README.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

let passed = 0;
let failed = 0;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function test(name: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
    passed += 1;
    console.log(`  PASS  ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`  FAIL  ${name}`);
    console.error(`        ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function main(): Promise<void> {
  const db = new PGlite();

  // Supabase provides these roles and the auth/storage schemas; stub them
  // locally closely enough to run the RLS migration and role checks.
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create or replace function auth.uid()
    returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create schema storage;
    create table storage.buckets (
      id text primary key,
      name text,
      public boolean not null default false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    create table storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text,
      name text,
      owner uuid
    );
  `);

  console.log('\nApplying migrations');
  await db.exec(read('supabase/migrations/20261101000001_init.sql'));
  await db.exec(read('supabase/migrations/20261101000002_functions.sql'));
  await db.exec(read('supabase/migrations/20261102000000_operational_data.sql'));
  await db.exec(read('supabase/migrations/20261103000000_orders_and_catalogue.sql'));
  await db.exec(read('supabase/seed.sql'));

  const first = await db.query<{ products: number; warehouses: number; transactions: number; movements: number; total_stock: number }>(
    `select
       (select count(*) from products)::int as products,
       (select count(*) from warehouses)::int as warehouses,
       (select count(*) from transactions)::int as transactions,
       (select count(*) from inventory_movements)::int as movements,
       (select coalesce(sum(quantity), 0) from inventory_balances)::int as total_stock`,
  );
  const counts = first.rows[0];
  assert(counts.products === 20, `Expected 20 products, got ${counts.products}`);
  assert(counts.warehouses === 2, `Expected 2 warehouses, got ${counts.warehouses}`);
  assert(counts.transactions === 19, `Expected 19 transactions, got ${counts.transactions}`);
  assert(counts.movements === 56, `Expected 56 movements, got ${counts.movements}`);
  console.log(`  PASS  migrations and generated seed applied (${counts.total_stock} units)`);

  const product = await db.query<{ id: string; code: string }>(
    `select p.id, p.code
       from products p
       join product_identifiers pi on pi.product_id = p.id
       join identifier_types it on it.id = pi.identifier_type_id
      where it.key = 'oe_part_no' and upper(pi.value) = 'OE-12345'`,
  );
  assert(product.rows.length === 1, 'OE-12345 did not resolve to exactly one product');
  const productId = product.rows[0].id;
  const productCode = product.rows[0].code;

  const warehouse = await db.query<{ id: string; code: string }>(
    `select id, code from warehouses order by code`,
  );
  const wh1 = warehouse.rows.find((row) => row.code === 'WH1')!.id;
  const wh2 = warehouse.rows.find((row) => row.code === 'WH2')!.id;

  const balance = async (warehouseId: string) => {
    const result = await db.query<{ quantity: number }>(
      `select coalesce(quantity, 0)::int as quantity
         from inventory_balances where product_id = $1 and warehouse_id = $2`,
      [productId, warehouseId],
    );
    return result.rows[0]?.quantity ?? 0;
  };

  console.log('\nSQL schema and constraints');
  await test('ledger balances equal the sum of movements', async () => {
    const result = await db.query<{ mismatches: number }>(
      `with ledger as (
         select product_id, warehouse_id, sum(quantity_delta)::int as total
           from inventory_movements group by product_id, warehouse_id
       )
       select count(*)::int as mismatches
         from ledger l
         left join inventory_balances b
           on b.product_id = l.product_id and b.warehouse_id = l.warehouse_id
        where b.quantity is distinct from l.total`,
    );
    assert(result.rows[0].mismatches === 0, 'Balance table drifted from the ledger');
  });

  await test('a second product cannot reuse an existing OE number', async () => {
    let message = '';
    try {
      await db.query(`select save_product($1::jsonb)`, [
        JSON.stringify({
          code: 'SQL-TEST-DUP',
          description_english: 'Duplicate identifier',
          unit: 'PCS',
          low_stock_threshold: 0,
          identifiers: [{ type_key: 'oe_part_no', value: 'OE-12345' }],
          suppliers: [],
        }),
      ]);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    assert(message.includes('already assigned'), `Expected duplicate error, got: ${message}`);
    const check = await db.query(`select 1 from products where code = 'SQL-TEST-DUP'`);
    assert(check.rows.length === 0, 'Duplicate product was created');
  });

  await test('whitespace variants of a code or identifier are duplicates', async () => {
    await db.query(`select save_product($1::jsonb)`, [
      JSON.stringify({
        code: 'SQL  SPACE',
        description_english: 'Whitespace product',
        unit: 'PCS',
        low_stock_threshold: 0,
        identifiers: [{ type_key: 'misc_part_no', value: 'NORM  123' }],
        suppliers: [],
      }),
    ]);

    let codeMessage = '';
    try {
      await db.query(`select save_product($1::jsonb)`, [
        JSON.stringify({
          code: 'SQL SPACE',
          description_english: 'Whitespace duplicate code',
          unit: 'PCS',
          low_stock_threshold: 0,
          identifiers: [],
          suppliers: [],
        }),
      ]);
    } catch (error) {
      codeMessage = error instanceof Error ? error.message : String(error);
    }
    assert(
      codeMessage.includes('duplicate key'),
      `Expected duplicate product-code error, got: ${codeMessage}`,
    );

    let identifierMessage = '';
    try {
      await db.query(`select save_product($1::jsonb)`, [
        JSON.stringify({
          code: 'SQL SPACE 2',
          description_english: 'Whitespace duplicate identifier',
          unit: 'PCS',
          low_stock_threshold: 0,
          identifiers: [{ type_key: 'misc_part_no', value: 'NORM 123' }],
          suppliers: [],
        }),
      ]);
    } catch (error) {
      identifierMessage = error instanceof Error ? error.message : String(error);
    }
    assert(
      identifierMessage.includes('already assigned'),
      `Expected duplicate identifier error, got: ${identifierMessage}`,
    );
  });

  await test('the same supplier code cannot be reused for a second product', async () => {
    let message = '';
    try {
      await db.query(`select save_product($1::jsonb)`, [
        JSON.stringify({
          code: 'SQL-TEST-VENDOR',
          description_english: 'Duplicate vendor code',
          unit: 'PCS',
          low_stock_threshold: 0,
          identifiers: [],
          suppliers: [
            {
              supplier_id: (
                await db.query<{ id: string }>(`select supplier_id as id from product_suppliers limit 1`)
              ).rows[0].id,
              supplier_part_no: 'SBS-BP-778',
              is_preferred: false,
            },
          ],
        }),
      ]);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    assert(message.includes('Supplier code'), `Expected supplier-code error, got: ${message}`);
  });

  console.log('\nIdentifier search');
  await test('search_identifiers finds identifier, internal code and vendor code', async () => {
    const queries = ['OE-12345', productCode, 'SBS-BP-778'];
    for (const query of queries) {
      const result = await db.query<{ product_id: string; source: string }>(
        `select product_id, source from search_identifiers($1)`,
        [query],
      );
      const match = result.rows.find((row) => row.product_id === productId);
      assert(match, `${query} did not resolve to the product`);
    }

    const vendor = await db.query<{ source: string }>(
      `select source from search_identifiers('CBT-12345') where product_id = $1`,
      [productId],
    );
    assert(
      vendor.rows.some((row) => row.source === 'supplier_code'),
      'Vendor code was not reported as a supplier-code match',
    );
  });

  console.log('\nOperational data: vendor, import, archive, demo markers');
  await test('seed rows are explicitly marked as demo data', async () => {
    const result = await db.query<{ products: number; transactions: number; suppliers: number; seeded: number }>(
      `select
         (select count(*) from products where is_demo)::int as products,
         (select count(*) from transactions where is_demo)::int as transactions,
         (select count(*) from suppliers where is_demo)::int as suppliers,
         (select count(*) from products where code = 'ACM-BRK-0101' and is_demo)::int as seeded`,
    );
    assert(result.rows[0].products === 20, `Expected 20 demo seed products, got ${result.rows[0].products}`);
    assert(result.rows[0].transactions === 19, 'Seed transactions are missing the demo marker');
    assert(result.rows[0].suppliers === 5, 'Seed suppliers are missing the demo marker');
    assert(result.rows[0].seeded === 1, 'A known seed product is missing the demo marker');
  });

  const vendorPayload = {
    code: 'TEST-VENDOR-1',
    description_english: 'Vendor round-trip test',
    unit: 'SET OF 6',
    brand: 'TEST BRAND',
    vendor: 'TEST VENDOR',
    low_stock_threshold: 3,
    identifiers: [],
    suppliers: [],
  };

  await test('save_product stores vendor and archive keeps the row', async () => {
    const created = await db.query<{ id: string }>(
      `select save_product($1::jsonb) as id`,
      [JSON.stringify(vendorPayload)],
    );
    const id = created.rows[0].id;

    let row = await db.query<{ vendor: string; unit: string; is_active: boolean }>(
      `select vendor, unit, is_active from products where id = $1::uuid`,
      [id],
    );
    assert(row.rows[0].vendor === 'TEST VENDOR', 'Vendor was not stored');
    assert(row.rows[0].unit === 'SET OF 6', 'Unit was not preserved');

    await db.query(`select set_product_active($1::uuid, false)`, [id]);
    row = await db.query<{ vendor: string; unit: string; is_active: boolean }>(
      `select vendor, unit, is_active from products where id = $1::uuid`,
      [id],
    );
    assert(row.rows[0].is_active === false, 'Archive did not set is_active = false');
    assert(row.rows[0].vendor === 'TEST VENDOR', 'Archive dropped the vendor');

    await db.query(`select set_product_active($1::uuid, true)`, [id]);
    row = await db.query<{ vendor: string; unit: string; is_active: boolean }>(
      `select vendor, unit, is_active from products where id = $1::uuid`,
      [id],
    );
    assert(row.rows[0].is_active === true, 'Restore did not set is_active = true');
  });

  await test('import_products inserts a whole batch atomically', async () => {
    const batch = [
      { ...vendorPayload, code: 'IMP-1', vendor: 'VENDOR A' },
      { ...vendorPayload, code: 'IMP-2', vendor: 'VENDOR B' },
    ];
    const imported = await db.query<{ count: number }>(
      `select count(*)::int as count from import_products($1::jsonb)`,
      [JSON.stringify(batch)],
    );
    assert(imported.rows[0].count === 2, 'Import did not return both rows');

    const vendors = await db.query<{ code: string; vendor: string }>(
      `select code, vendor from products where code in ('IMP-1', 'IMP-2') order by code`,
    );
    assert(vendors.rows.length === 2, 'Imported products were not persisted');
    assert(vendors.rows[0].vendor === 'VENDOR A', 'Imported vendor A was lost');

    let message = '';
    try {
      await db.query(
        `select import_products($1::jsonb)`,
        [JSON.stringify([{ ...vendorPayload, code: 'IMP-3' }, { ...vendorPayload, code: 'IMP-1' }])],
      );
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    assert(message !== '', 'A batch containing an existing code was accepted');

    const partial = await db.query<{ count: number }>(
      `select count(*)::int as count from products where code = 'IMP-3'`,
    );
    assert(partial.rows[0].count === 0, 'A failed import left a partial row behind');
  });

  await test('demo summary counts only explicitly marked rows', async () => {
    const result = await db.query<{ summary: { products: number; transactions: number; suppliers: number; blockers: string[] } }>(
      `select demo_data_summary() as summary`,
    );
    const summary = result.rows[0].summary;
    assert(summary.products === 20, `Expected 20 demo products, got ${summary.products}`);
    assert(summary.transactions === 19, `Expected 19 demo transactions, got ${summary.transactions}`);
    assert(summary.suppliers === 5, `Expected 5 demo suppliers, got ${summary.suppliers}`);
    assert(summary.blockers.length === 0, `Unexpected demo removal blockers: ${summary.blockers.join(' ')}`);
  });

  await test('remove_demo_data deletes demo rows and spares user rows', async () => {
    const before = await db.query<{ products: number }>(
      `select count(*)::int as products from products`,
    );
    await db.exec('begin');
    try {
      const removed = await db.query<{ result: { products: number; transactions: number } }>(
        `select remove_demo_data() as result`,
      );
      assert(removed.rows[0].result.products === 20, 'Removal did not report 20 demo products');

      const remaining = await db.query<{ products: number; demo: number; transactions: number }>(
        `select
           (select count(*) from products)::int as products,
           (select count(*) from products where is_demo)::int as demo,
           (select count(*) from transactions)::int as transactions`,
      );
      assert(remaining.rows[0].demo === 0, 'Demo rows survived removal');
      assert(
        remaining.rows[0].products === before.rows[0].products - 20,
        `Expected ${before.rows[0].products - 20} user products to survive, got ${remaining.rows[0].products}`,
      );
      assert(remaining.rows[0].transactions === 0, 'Demo transactions survived removal');
    } finally {
      await db.exec('rollback');
    }

    const restored = await db.query<{ products: number }>(
      `select count(*)::int as products from products`,
    );
    assert(restored.rows[0].products === before.rows[0].products, 'Rollback did not restore the seed');
  });

  console.log('\nStock functions');
  const beforeWh1 = await balance(wh1);
  const beforeWh2 = await balance(wh2);

  await test('purchase draft has no stock effect; receive adds 100', async () => {
    const created = await db.query<{ create_transaction: string }>(
      `select create_transaction('purchase', current_date, $1::uuid, null, null, $2::uuid, 'SQL test receipt', $3::jsonb)`,
      [
        (await db.query<{ id: string }>(`select id from suppliers order by name limit 1`)).rows[0].id,
        wh1,
        JSON.stringify([{ product_id: productId, quantity: 100 }]),
      ],
    );
    const transactionId = created.rows[0].create_transaction;
    assert((await balance(wh1)) === beforeWh1, 'Draft purchase changed stock');

    await db.query(`select receive_purchase($1::uuid)`, [transactionId]);
    assert((await balance(wh1)) === beforeWh1 + 100, 'Receipt did not add 100 units');

    let message = '';
    try {
      await db.query(`select receive_purchase($1::uuid)`, [transactionId]);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    assert(message.includes('cannot be received'), `Double receipt not blocked: ${message}`);
  });

  await test('transfer moves 20 units and writes both legs atomically', async () => {
    const created = await db.query<{ create_transaction: string }>(
      `select create_transaction('transfer', current_date, null, null, $1::uuid, $2::uuid, 'SQL test transfer', $3::jsonb)`,
      [wh1, wh2, JSON.stringify([{ product_id: productId, quantity: 20 }])],
    );
    const transactionId = created.rows[0].create_transaction;
    await db.query(`select complete_transfer($1::uuid)`, [transactionId]);

    assert((await balance(wh1)) === beforeWh1 + 80, 'Source warehouse did not decrease by 20');
    assert((await balance(wh2)) === beforeWh2 + 20, 'Destination warehouse did not increase by 20');

    const legs = await db.query<{ movement_type: string; quantity_delta: number }>(
      `select movement_type, quantity_delta from inventory_movements where transaction_id = $1::uuid order by movement_type`,
      [transactionId],
    );
    assert(legs.rows.length === 2, `Expected 2 transfer legs, got ${legs.rows.length}`);
  });

  await test('dispatch 30 units decreases the source warehouse', async () => {
    const before = await balance(wh2);
    const created = await db.query<{ create_transaction: string }>(
      `select create_transaction('sale', current_date, null, $1::uuid, $2::uuid, null, 'SQL test dispatch', $3::jsonb)`,
      [
        (await db.query<{ id: string }>(`select id from buyers limit 1`)).rows[0].id,
        wh2,
        JSON.stringify([{ product_id: productId, quantity: 30 }]),
      ],
    );
    await db.query(`select dispatch_sale($1::uuid)`, [created.rows[0].create_transaction]);
    assert((await balance(wh2)) === before - 30, 'Dispatch did not decrease stock by 30');
  });

  await test('over-dispatch is rejected and rolls back all lines', async () => {
    const available = await balance(wh2);
    const ledgerBefore = await db.query<{ count: number }>(
      `select count(*)::int as count from inventory_movements`,
    );

    const created = await db.query<{ create_transaction: string }>(
      `select create_transaction('sale', current_date, null, $1::uuid, $2::uuid, null, 'SQL overdraw', $3::jsonb)`,
      [
        (await db.query<{ id: string }>(`select id from buyers limit 1`)).rows[0].id,
        wh2,
        JSON.stringify([
          { product_id: productId, quantity: Math.max(available, 1) },
          {
            product_id: (await db.query<{ id: string }>(
              `select p.id from products p where p.id <> $1::uuid limit 1`,
              [productId],
            )).rows[0].id,
            quantity: 2,
          },
        ]),
      ],
    );

    let message = '';
    try {
      await db.query(`select dispatch_sale($1::uuid)`, [created.rows[0].create_transaction]);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    assert(message.includes('Insufficient stock'), `Expected insufficient stock, got: ${message}`);

    const ledgerAfter = await db.query<{ count: number }>(
      `select count(*)::int as count from inventory_movements`,
    );
    assert(
      ledgerAfter.rows[0].count === ledgerBefore.rows[0].count,
      'Partial movements were written by the failed dispatch',
    );
    assert((await balance(wh2)) === available, 'Balance changed after a rejected dispatch');

    const status = await db.query<{ status: string }>(
      `select status from transactions where id = $1::uuid`,
      [created.rows[0].create_transaction],
    );
    assert(status.rows[0].status === 'draft', 'Rejected sale did not stay in draft');
  });

  await test('negative adjustment is blocked below zero', async () => {
    const available = await balance(wh1);
    let message = '';
    try {
      await db.query(
        `select create_transaction('adjustment', current_date, null, null, null, $1::uuid, 'SQL adjustment test', $2::jsonb)`,
        [wh1, JSON.stringify([{ product_id: productId, quantity: -(available + 1) }])],
      );
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    assert(message.includes('Insufficient stock'), `Expected insufficient stock, got: ${message}`);
    assert((await balance(wh1)) === available, 'Balance changed after a rejected adjustment');
  });

  await test('movement history returns a correct running balance', async () => {
    const all = await db.query<{ quantity_delta: number; balance_after: number }>(
      `select quantity_delta, balance_after from list_inventory_movements($1::uuid, $2::uuid, null, 1000)`,
      [productId, wh1],
    );
    assert(all.rows.length > 0, 'No movements returned for the product/warehouse');

    const ascending = [...all.rows].reverse();
    let running = 0;
    for (const row of ascending) {
      running += Number(row.quantity_delta);
      assert(
        Number(row.balance_after) === running,
        `Running balance ${row.balance_after} does not match cumulative ${running}`,
      );
    }
    assert(running === (await balance(wh1)), 'Final running balance does not match the balance table');

    const receipts = await db.query<{ balance_after: number }>(
      `select balance_after from list_inventory_movements($1::uuid, $2::uuid, 'receipt', 1000)`,
      [productId, wh1],
    );
    assert(receipts.rows.length > 0, 'Receipt filter returned no movements');
    assert(
      receipts.rows.every((row) => Number(row.balance_after) >= 0),
      'Filtered movement view lost the running balance',
    );
  });

  await test('transaction references are unique and follow the format', async () => {
    const result = await db.query<{ reference: string; duplicates: number }>(
      `select reference, count(*) over (partition by reference)::int as duplicates
         from transactions order by reference`,
    );
    for (const row of result.rows) {
      assert(/^(PUR|SAL|TRF|ADJ)-\d{4}-\d{4}$/.test(row.reference), `Bad reference ${row.reference}`);
      assert(row.duplicates === 1, `Duplicate reference ${row.reference}`);
    }

    const counters = await db.query<{ prefix: string; last_value: number }>(
      `select prefix, last_value from transaction_counters`,
    );
    assert(counters.rows.length >= 4, 'Expected a counter for each transaction type');
  });

  console.log('\nOrders and catalogue');
  await test('identifier search ignores separators in SQL', async () => {
    const result = await db.query<{ product_id: string; source: string }>(
      `select product_id, source from search_identifiers('oe12345')`,
    );
    assert(result.rows.length > 0, 'oe12345 found nothing');
    assert(
      result.rows.some((row) => row.source === 'identifier'),
      'The identifier source was not matched',
    );
  });

  await test('sales order confirmation creates a draft transaction and dispatch moves only sent units', async () => {
    const buyer = (
      await db.query<{ id: string }>(`select id from buyers order by name limit 1`)
    ).rows[0].id;
    const before = await balance(wh1);

    const created = await db.query<{ save_sales_order: string }>(
      `select save_sales_order($1::jsonb, null)`,
      [
        JSON.stringify({
          buyer_id: buyer,
          order_date: new Date().toISOString().slice(0, 10),
          source_warehouse_id: wh1,
          items: [{ product_id: productId, quantity: 5, unit_price: 100 }],
        }),
      ],
    );
    const orderId = created.rows[0].save_sales_order;
    assert((await balance(wh1)) === before, 'Creating a sales order moved stock');

    await db.query(`select confirm_sales_order($1::uuid)`, [orderId]);
    assert((await balance(wh1)) === before, 'Confirming a sales order moved stock');

    const linked = await db.query<{ status: string; reference: string }>(
      `select t.status, t.reference from transactions t
         join sales_orders so on so.transaction_id = t.id where so.id = $1::uuid`,
      [orderId],
    );
    assert(linked.rows[0]?.status === 'draft', 'Linked sale transaction is not a draft');
    assert(/^SAL-\d{4}-\d{4}$/.test(linked.rows[0]?.reference ?? ''), 'Bad sale reference');

    await db.query(`select dispatch_sales_order($1::uuid, $2::jsonb)`, [
      orderId,
      JSON.stringify([{ product_id: productId, quantity: 2 }]),
    ]);
    assert((await balance(wh1)) === before - 2, 'Partial dispatch did not reduce stock by 2');

    const partial = await db.query<{ status: string }>(
      `select status from sales_orders where id = $1::uuid`,
      [orderId],
    );
    assert(partial.rows[0]?.status === 'partially_dispatched', 'Order is not partially dispatched');

    let message = '';
    try {
      await db.query(`select dispatch_sales_order($1::uuid, $2::jsonb)`, [
        orderId,
        JSON.stringify([{ product_id: productId, quantity: 4 }]),
      ]);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    assert(message !== '', 'Dispatching beyond the outstanding quantity was accepted');

    await db.query(`select dispatch_sales_order($1::uuid, $2::jsonb)`, [
      orderId,
      JSON.stringify([{ product_id: productId, quantity: 3 }]),
    ]);
    assert((await balance(wh1)) === before - 5, 'Full dispatch did not reduce stock by 5');

    const completed = await db.query<{ status: string }>(
      `select status from sales_orders where id = $1::uuid`,
      [orderId],
    );
    assert(completed.rows[0]?.status === 'completed', 'Order did not complete');
  });

  await test('purchase receipt increases stock only by the received quantity', async () => {
    const supplier = (
      await db.query<{ id: string }>(`select id from suppliers order by name limit 1`)
    ).rows[0].id;
    const before = await balance(wh2);

    const created = await db.query<{ save_purchase_order: string }>(
      `select save_purchase_order($1::jsonb, null)`,
      [
        JSON.stringify({
          supplier_id: supplier,
          order_date: new Date().toISOString().slice(0, 10),
          destination_warehouse_id: wh2,
          items: [{ product_id: productId, quantity: 10, unit_price: 50 }],
        }),
      ],
    );
    const orderId = created.rows[0].save_purchase_order;
    await db.query(`select place_purchase_order($1::uuid)`, [orderId]);
    assert((await balance(wh2)) === before, 'Placing a purchase order moved stock');

    await db.query(`select receive_purchase_order($1::uuid, $2::jsonb)`, [
      orderId,
      JSON.stringify([{ product_id: productId, quantity: 4 }]),
    ]);
    assert((await balance(wh2)) === before + 4, 'Partial receipt added the wrong quantity');

    const outstanding = await db.query<{ outstanding: number }>(
      `select sum(quantity - processed_quantity)::int as outstanding
         from purchase_order_items where order_id = $1::uuid`,
      [orderId],
    );
    assert(outstanding.rows[0]?.outstanding === 6, 'Outstanding quantity is not 6');

    await db.query(`select receive_purchase_order($1::uuid, $2::jsonb)`, [
      orderId,
      JSON.stringify([{ product_id: productId, quantity: 6 }]),
    ]);
    assert((await balance(wh2)) === before + 10, 'Full receipt added the wrong quantity');

    const received = await db.query<{ status: string }>(
      `select status from purchase_orders where id = $1::uuid`,
      [orderId],
    );
    assert(received.rows[0]?.status === 'received', 'Purchase order is not received');
  });

  await test('the master image drives products.photo_url', async () => {
    const base = {
      code: 'IMG-SQL-0001',
      description_english: 'Image master test',
      unit: 'PCS',
      low_stock_threshold: 0,
      identifiers: [],
      suppliers: [],
    };

    const created = await db.query<{ save_product: string }>(
      `select save_product($1::jsonb, null)`,
      [
        JSON.stringify({
          ...base,
          images: [
            { url: 'https://example.com/a.jpg', is_master: true },
            { url: 'https://example.com/b.jpg', is_master: false },
          ],
        }),
      ],
    );
    const product = created.rows[0].save_product;

    const first = await db.query<{ photo_url: string | null }>(
      `select photo_url from products where id = $1::uuid`,
      [product],
    );
    assert(first.rows[0]?.photo_url === 'https://example.com/a.jpg', 'Master was not mirrored');

    await db.query(`select save_product($1::jsonb, $2::uuid)`, [
      JSON.stringify({
        ...base,
        images: [
          { url: 'https://example.com/a.jpg', is_master: false },
          { url: 'https://example.com/b.jpg', is_master: true },
        ],
      }),
      product,
    ]);

    const second = await db.query<{ photo_url: string | null }>(
      `select photo_url from products where id = $1::uuid`,
      [product],
    );
    assert(second.rows[0]?.photo_url === 'https://example.com/b.jpg', 'New master was not mirrored');

    const masters = await db.query<{ count: number }>(
      `select count(*)::int as count from product_images where product_id = $1::uuid and is_master`,
      [product],
    );
    assert(masters.rows[0]?.count === 1, 'There must be exactly one master image');
  });

  console.log('\nRole privileges and row level security');
  await db.exec(read('supabase/migrations/20261101000003_rls.sql'));

  const staffId = '11111111-1111-4111-8111-111111111111';
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data) values ($1::uuid, 'staff@example.test', '{}'::jsonb)`,
    [staffId],
  );

  const roleCall = async (
    role: 'anon' | 'authenticated',
    run: () => Promise<unknown>,
  ): Promise<string> => {
    await db.exec(`set role ${role}`);
    try {
      await run();
      return '';
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    } finally {
      await db.exec('reset role');
    }
  };

  await test('anonymous cannot execute the stock functions', async () => {
    const message = await roleCall('anon', () =>
      db.query(
        `select create_transaction('purchase', current_date, null, null, null, $1::uuid, 'anon', '[]'::jsonb)`,
        [wh1],
      ),
    );
    assert(
      message.toLowerCase().includes('permission denied'),
      `Anonymous call was not rejected: ${message}`,
    );
  });

  await test('anonymous cannot forge ledger or balance rows', async () => {
    const movementMessage = await roleCall('anon', () =>
      db.query(
        `insert into inventory_movements (product_id, warehouse_id, movement_type, quantity_delta)
         values ($1::uuid, $2::uuid, 'adjustment', 1000)`,
        [productId, wh1],
      ),
    );
    assert(
      movementMessage.toLowerCase().includes('permission denied'),
      `Anonymous movement insert was not rejected: ${movementMessage}`,
    );

    const balanceMessage = await roleCall('anon', () =>
      db.query(`update inventory_balances set quantity = 999999 where product_id = $1::uuid`, [productId]),
    );
    assert(
      balanceMessage.toLowerCase().includes('permission denied'),
      `Anonymous balance update was not rejected: ${balanceMessage}`,
    );
  });

  await test('authenticated staff read the catalogue but cannot write stock directly', async () => {
    await db.exec('set role authenticated');
    try {
      const readable = await db.query<{ count: number }>(
        `select count(*)::int as count from products`,
      );
      assert(readable.rows[0].count >= 20, 'Authenticated staff could not read products');
    } finally {
      await db.exec('reset role');
    }

    const productMessage = await roleCall('authenticated', () =>
      db.query(`update products set brand = 'forged' where id = $1::uuid`, [productId]),
    );
    assert(
      productMessage.toLowerCase().includes('permission denied'),
      `Direct product write was not rejected: ${productMessage}`,
    );

    const movementMessage = await roleCall('authenticated', () =>
      db.query(
        `insert into inventory_movements (product_id, warehouse_id, movement_type, quantity_delta)
         values ($1::uuid, $2::uuid, 'adjustment', 500)`,
        [productId, wh1],
      ),
    );
    assert(
      movementMessage.toLowerCase().includes('permission denied'),
      `Direct movement write was not rejected: ${movementMessage}`,
    );
  });

  await test('authenticated staff can still receive stock through the function', async () => {
    const before = await balance(wh2);
    await db.exec('set role authenticated');
    try {
      const created = await db.query<{ create_transaction: string }>(
        `select create_transaction('purchase', current_date, $1::uuid, null, null, $2::uuid, 'RLS receipt', $3::jsonb)`,
        [
          (await db.query<{ id: string }>(`select id from suppliers order by name limit 1`)).rows[0].id,
          wh2,
          JSON.stringify([{ product_id: productId, quantity: 5 }]),
        ],
      );
      await db.query(`select receive_purchase($1::uuid)`, [created.rows[0].create_transaction]);
    } finally {
      await db.exec('reset role');
    }
    assert((await balance(wh2)) === before + 5, 'Authenticated receipt did not change stock');
  });

  await test('a staff profile cannot promote itself to another role', async () => {
    await db.exec('set role authenticated');
    try {
      await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [staffId]);

      const own = await db.query<{ role: string }>(`select role from profiles where id = $1::uuid`, [staffId]);
      assert(own.rows.length === 1, 'Staff could not read their own profile');
      assert(own.rows[0].role === 'staff', `Unexpected initial role ${own.rows[0].role}`);

      let promotionMessage = '';
      try {
        await db.query(`update profiles set role = 'admin' where id = $1::uuid`, [staffId]);
      } catch (error) {
        promotionMessage = error instanceof Error ? error.message : String(error);
      }
      assert(
        promotionMessage.toLowerCase().includes('permission denied'),
        `Role self-escalation was not rejected: ${promotionMessage}`,
      );

      await db.query(`update profiles set full_name = 'Staff Member' where id = $1::uuid`, [staffId]);
      const updated = await db.query<{ full_name: string; role: string }>(
        `select full_name, role from profiles where id = $1::uuid`,
        [staffId],
      );
      assert(updated.rows[0].full_name === 'Staff Member', 'Own-profile name update failed');
      assert(updated.rows[0].role === 'staff', 'Role changed during a name update');
    } finally {
      await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
      await db.exec('reset role');
    }
  });

  await test('the demo anon script grants reads and functions but not ledger writes', async () => {
    await db.exec(read('supabase/optional/demo-anon-access.sql'));

    await db.exec('set role anon');
    try {
      const readable = await db.query<{ count: number }>(`select count(*)::int as count from products`);
      assert(readable.rows[0].count >= 20, 'Demo anon could not read products');

      const search = await db.query<{ product_id: string }>(
        `select product_id from search_identifiers('OE-12345')`,
      );
      assert(search.rows.some((row) => row.product_id === productId), 'Demo anon search failed');
    } finally {
      await db.exec('reset role');
    }

    const message = await roleCall('anon', () =>
      db.query(
        `insert into inventory_movements (product_id, warehouse_id, movement_type, quantity_delta)
         values ($1::uuid, $2::uuid, 'adjustment', 1000)`,
        [productId, wh1],
      ),
    );
    assert(
      message.toLowerCase().includes('permission denied'),
      `Demo anon could still write the ledger: ${message}`,
    );
  });

  await db.close();
  console.log(`\n${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error('SQL verification crashed:', error);
  process.exitCode = 1;
});

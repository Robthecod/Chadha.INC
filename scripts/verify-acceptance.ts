/**
 * Acceptance tests A–I against the local adapter.
 *
 * Run with: npm run verify
 *
 * This exercises the same adapter, validation and ledger rules the browser
 * uses. A second adapter instance over the same storage simulates a page
 * refresh for the persistence test.
 */
import { createLocalAdapter } from '../src/data/local/localAdapter';
import { MemoryStorage } from '../src/data/local/storage';
import { errorMessage } from '../src/lib/errors';
import { todayIsoDate } from '../src/lib/utils';
import {
  buildImportFields,
  buildImportPreview,
} from '../src/features/products/import/importModel';
import type { DataAdapter } from '../src/data/adapter';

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
    console.error(`        ${errorMessage(error)}`);
  }
}

async function quantity(
  db: DataAdapter,
  productId: string,
  warehouseCode: string,
): Promise<number> {
  const [inventory, warehouses] = await Promise.all([db.listInventory(), db.listWarehouses()]);
  const warehouse = warehouses.find((entry) => entry.code === warehouseCode);
  assert(warehouse, `Warehouse ${warehouseCode} not found`);
  const row = inventory.find((entry) => entry.productId === productId);
  assert(row, 'Product not found in inventory');
  return row.byWarehouse.find((entry) => entry.warehouseId === warehouse.id)?.quantity ?? 0;
}

async function main(): Promise<void> {
  const storage = new MemoryStorage();
  const db = createLocalAdapter(storage);
  await db.init();

  const today = todayIsoDate();

  console.log('\nSeed integrity');
  await test('seed contains the expected fictional dataset', async () => {
    const [products, suppliers, buyers, warehouses, transactions] = await Promise.all([
      db.listProducts(),
      db.listSuppliers(),
      db.listBuyers(),
      db.listWarehouses(),
      db.listTransactions({ limit: 500 }),
    ]);

    assert(products.length >= 15 && products.length <= 20, `Expected 15–20 products, got ${products.length}`);
    assert(suppliers.length === 5, `Expected 5 suppliers, got ${suppliers.length}`);
    assert(buyers.length === 2, `Expected 2 buyers, got ${buyers.length}`);
    assert(buyers.some((buyer) => buyer.country === 'South Africa'), 'Expected a South African buyer');
    assert(warehouses.length === 2, `Expected exactly 2 warehouses, got ${warehouses.length}`);
    assert(transactions.length >= 15 && transactions.length <= 20, `Expected 15–20 transactions, got ${transactions.length}`);

    const movements = await db.listMovements({ limit: 500 });
    assert(movements.length > 0, 'Expected seeded movements');

    // Every balance readable through the UI must equal the ledger sum.
    const inventory = await db.listInventory();
    for (const row of inventory) {
      for (const entry of row.byWarehouse) {
        const ledgerSum = movements
          .filter(
            (movement) =>
              movement.productId === row.productId && movement.warehouseId === entry.warehouseId,
          )
          .reduce((sum, movement) => sum + movement.quantityDelta, 0);
        assert(
          ledgerSum === entry.quantity,
          `Balance for ${row.code} in ${entry.warehouseId} is ${entry.quantity} but ledger sums to ${ledgerSum}`,
        );
        assert(entry.quantity >= 0, `Negative stock for ${row.code}`);
      }
    }

    const dashboard = await db.getDashboard();
    const inventoryTotal = inventory.reduce((sum, row) => sum + row.total, 0);
    assert(
      dashboard.totalStock === inventoryTotal,
      `Dashboard stock ${dashboard.totalStock} does not match inventory ${inventoryTotal}`,
    );
    for (const transaction of transactions) {
      assert(
        transaction.lines.length === transaction.itemCount && transaction.itemCount > 0,
        `Transaction ${transaction.reference} claims ${transaction.itemCount} lines but returned ${transaction.lines.length}`,
      );
    }
  });

  await test('at least three products are supplied by multiple suppliers', async () => {
    const products = await db.listProducts();
    const multi = products.filter((product) => product.suppliers.length > 1);
    assert(multi.length >= 3, `Expected ≥3 multi-supplier products, got ${multi.length}`);
  });

  const products = await db.listProducts();
  const p1 = products.find((product) => product.code === 'ACM-BRK-0101');
  assert(p1, 'Seed product ACM-BRK-0101 is missing');
  const oeIdentifier = p1.identifiers.find((identifier) => identifier.value === 'OE-12345');
  assert(oeIdentifier, 'Seed product is missing OE-12345');

  console.log('\nTest A — product identification');
  await test('OE-12345, internal code and vendor codes resolve to the same product', async () => {
    for (const query of ['OE-12345', 'ACM-BRK-0101', 'SBS-BP-778', 'CBT-12345']) {
      const result = await db.searchByIdentifier(query);
      assert(result.products.length >= 1, `No product found for ${query}`);
      assert(
        result.products[0].productId === p1.id,
        `${query} resolved to ${result.products[0].code}, expected ACM-BRK-0101`,
      );
      assert(
        result.transactions.length > 0,
        `${query} resolved to a product but no transactions were returned`,
      );
    }
  });

  await test('a new product is found by all three of its identifier sources', async () => {
    const created = await db.saveProduct({
      code: 'ACM-TST-9001',
      descriptionEnglish: 'Test Brake Pad Set',
      unit: 'SET',
      lowStockThreshold: 5,
      identifiers: [
        { typeKey: 'oe_part_no', value: 'OE-99999' },
        { typeKey: 'barcode_number', value: '8901234599999' },
      ],
      suppliers: [
        { supplierId: (await db.listSuppliers())[0].id, supplierPartNo: 'VENDOR-TEST-01' },
      ],
    });

    for (const query of ['OE-99999', 'ACM-TST-9001', '8901234599999', 'VENDOR-TEST-01']) {
      const result = await db.searchByIdentifier(query);
      assert(
        result.products.some((product) => product.productId === created.id),
        `${query} did not resolve to the new product`,
      );
    }
  });

  await test('the same identifier cannot be assigned to a second product', async () => {
    let message = '';
    try {
      await db.saveProduct({
        code: 'ACM-TST-9002',
        descriptionEnglish: 'Duplicate identifier attempt',
        unit: 'PCS',
        lowStockThreshold: 0,
        identifiers: [{ typeKey: 'oe_part_no', value: 'OE-99999' }],
        suppliers: [],
      });
    } catch (error) {
      message = errorMessage(error);
    }
    assert(message.includes('already assigned'), `Expected a duplicate-identifier error, got: ${message}`);
    const productsAfter = await db.listProducts();
    assert(
      !productsAfter.some((product) => product.code === 'ACM-TST-9002'),
      'The rejected product was still created',
    );
  });

  console.log('\nTest B — multiple suppliers');
  await test('two vendor codes for the same product both resolve to it', async () => {
    const product = (await db.listProducts()).find((entry) => entry.code === 'ACM-BRK-0101');
    assert(product && product.suppliers.length === 2, 'Expected two supplier links on ACM-BRK-0101');
    const codes = product.suppliers.map((link) => link.supplierPartNo);
    assert(new Set(codes).size === 2, 'Supplier codes are not distinct');
    for (const code of codes) {
      const result = await db.searchByIdentifier(code);
      assert(
        result.products.length === 1 && result.products[0].productId === product.id,
        `Vendor code ${code} did not resolve to exactly one product`,
      );
      assert(
        result.products[0].matches.some((match) => match.source === 'supplier_code'),
        `Vendor code ${code} was not reported as a supplier-code match`,
      );
    }
  });

  console.log('\nTests C–E — receipt, transfer, dispatch');
  const beforeReceiptWh1 = await quantity(db, p1.id, 'WH1');

  const purchase = await db.createTransaction({
    type: 'purchase',
    transactionDate: today,
    supplierId: (await db.listSuppliers())[0].id,
    destinationWarehouseId: (await db.listWarehouses()).find((warehouse) => warehouse.code === 'WH1')!.id,
    notes: 'Acceptance test receipt',
    items: [{ productId: p1.id, quantity: 100 }],
  });

  await test('C. draft purchase does not change stock, receipt adds 100', async () => {
    assert(purchase.status === 'draft', 'Purchase was not created as a draft');
    assert(
      (await quantity(db, p1.id, 'WH1')) === beforeReceiptWh1,
      'Creating the purchase changed stock',
    );
    const received = await db.receiveTransaction(purchase.id);
    assert(received.status === 'received', 'Purchase did not move to received');
    assert(
      (await quantity(db, p1.id, 'WH1')) === beforeReceiptWh1 + 100,
      'WH1 did not increase by 100',
    );
  });

  await test('receiving the same purchase twice is rejected', async () => {
    let rejected = false;
    try {
      await db.receiveTransaction(purchase.id);
    } catch {
      rejected = true;
    }
    assert(rejected, 'Double receipt was allowed');
    assert(
      (await quantity(db, p1.id, 'WH1')) === beforeReceiptWh1 + 100,
      'Double receipt changed stock',
    );
  });

  const beforeTransferWh1 = await quantity(db, p1.id, 'WH1');
  const beforeTransferWh2 = await quantity(db, p1.id, 'WH2');
  const transfer = await db.createTransaction({
    type: 'transfer',
    transactionDate: today,
    sourceWarehouseId: (await db.listWarehouses()).find((warehouse) => warehouse.code === 'WH1')!.id,
    destinationWarehouseId: (await db.listWarehouses()).find((warehouse) => warehouse.code === 'WH2')!.id,
    notes: 'Acceptance test transfer',
    items: [{ productId: p1.id, quantity: 20 }],
  });

  await test('D. completing a transfer reduces source by 20 and increases destination by 20', async () => {
    assert((await quantity(db, p1.id, 'WH1')) === beforeTransferWh1, 'Draft transfer changed source');
    await db.completeTransfer(transfer.id);
    assert(
      (await quantity(db, p1.id, 'WH1')) === beforeTransferWh1 - 20,
      'Source warehouse did not decrease by 20',
    );
    assert(
      (await quantity(db, p1.id, 'WH2')) === beforeTransferWh2 + 20,
      'Destination warehouse did not increase by 20',
    );

    const detail = await db.getTransaction(transfer.id);
    assert(detail, 'Transfer could not be reloaded');
    const movements = (await db.listMovements({ productId: p1.id, limit: 500 })).filter(
      (movement) => movement.transactionId === transfer.id,
    );
    const out = movements.filter((movement) => movement.movementType === 'transfer_out');
    const inbound = movements.filter((movement) => movement.movementType === 'transfer_in');
    assert(out.length === 1 && out[0].quantityDelta === -20, 'Missing transfer_out leg');
    assert(inbound.length === 1 && inbound[0].quantityDelta === 20, 'Missing transfer_in leg');
  });

  const beforeDispatchWh2 = await quantity(db, p1.id, 'WH2');
  const sale = await db.createTransaction({
    type: 'sale',
    transactionDate: today,
    buyerId: (await db.listBuyers())[0].id,
    sourceWarehouseId: (await db.listWarehouses()).find((warehouse) => warehouse.code === 'WH2')!.id,
    notes: 'Acceptance test dispatch',
    items: [{ productId: p1.id, quantity: 30 }],
  });

  await test('E. dispatching 30 units reduces warehouse stock by 30', async () => {
    assert((await quantity(db, p1.id, 'WH2')) === beforeDispatchWh2, 'Draft sale changed stock');
    const dispatched = await db.dispatchTransaction(sale.id);
    assert(dispatched.status === 'dispatched', 'Sale did not move to dispatched');
    assert(
      (await quantity(db, p1.id, 'WH2')) === beforeDispatchWh2 - 30,
      'WH2 did not decrease by 30',
    );
  });

  console.log('\nTest F — transaction search');
  await test('OE-12345 returns every transaction containing the product, newest first', async () => {
    const result = await db.searchByIdentifier('OE-12345');
    assert(result.products.length === 1, 'Identifier should resolve to one product');
    assert(result.transactions.length > 0, 'No transactions returned');

    for (const transaction of result.transactions) {
      assert(
        transaction.lines.some((line) => line.productCode === p1.code),
        `Transaction ${transaction.reference} does not contain the product`,
      );
    }

    for (let index = 1; index < result.transactions.length; index += 1) {
      assert(
        result.transactions[index - 1].transactionDate >= result.transactions[index].transactionDate,
        'Results are not sorted newest first',
      );
    }

    const references = new Set(result.transactions.map((transaction) => transaction.reference));
    for (const reference of [purchase.reference, transfer.reference, sale.reference]) {
      assert(references.has(reference), `${reference} missing from search results`);
    }
    assert(
      result.transactions[0].transactionDate === today,
      'The newest transaction is not first',
    );
  });

  await test('transaction reference search is separate from identifier search', async () => {
    const byReference = await db.searchByReference(sale.reference);
    assert(byReference.length === 1 && byReference[0].id === sale.id, 'Reference search failed');
    const asIdentifier = await db.searchByIdentifier(sale.reference);
    assert(asIdentifier.products.length === 0, 'A reference must not match a product identifier');
  });

  console.log('\nTest G — documents');
  await test('an invoice can be attached and read back from the transaction', async () => {
    const pdf = new File(['%PDF-1.4\n% Acceptance test invoice\n%%EOF\n'], 'invoice-test.pdf', {
      type: 'application/pdf',
    });

    const document = await db.uploadDocument({
      transactionId: sale.id,
      file: pdf,
      notes: 'Acceptance test invoice',
    });
    assert(document.fileName === 'invoice-test.pdf', 'Document name was not stored');
    assert(!document.isPlaceholder, 'Uploaded document was marked as a placeholder');

    const detail = await db.getTransaction(sale.id);
    assert(detail, 'Transaction could not be reloaded');
    assert(
      detail.documents.some((entry) => entry.id === document.id),
      'Document is not linked to the transaction',
    );

    const url = await db.getDocumentUrl(document.id);
    assert(url.startsWith('data:application/pdf'), 'Document content is not readable');

    const allDocuments = await db.listDocuments();
    assert(
      allDocuments.some((entry) => entry.id === document.id),
      'Document missing from the registry',
    );
  });

  await test('unsupported file types are rejected', async () => {
    let message = '';
    try {
      await db.uploadDocument({
        transactionId: sale.id,
        file: new File(['plain text'], 'notes.txt', { type: 'text/plain' }),
      });
    } catch (error) {
      message = errorMessage(error);
    }
    assert(message.includes('Only PDF'), `Expected a file-type error, got: ${message}`);
    const detail = await db.getTransaction(sale.id);
    assert(detail?.documents.length === 1, 'Rejected upload changed the document list');
  });

  console.log('\nTest H — negative stock protection');
  await test('dispatching more than available fails without changing any balance', async () => {
    const available = await quantity(db, p1.id, 'WH2');
    const inventoryBefore = await db.listInventory();
    const movementsBefore = (await db.listMovements({ limit: 500 })).length;

    const oversized = await db.createTransaction({
      type: 'sale',
      transactionDate: today,
      buyerId: (await db.listBuyers())[0].id,
      sourceWarehouseId: (await db.listWarehouses()).find((warehouse) => warehouse.code === 'WH2')!.id,
      notes: 'Overdraw test',
      items: [{ productId: p1.id, quantity: available + 1 }],
    });

    let message = '';
    try {
      await db.dispatchTransaction(oversized.id);
    } catch (error) {
      message = errorMessage(error);
    }

    assert(message.includes('Insufficient stock'), `Expected insufficient stock, got: ${message}`);
    assert(message.includes('No stock was changed'), 'Error message should confirm no change');

    const inventoryAfter = await db.listInventory();
    const movementsAfter = (await db.listMovements({ limit: 500 })).length;
    assert(
      JSON.stringify(inventoryAfter) === JSON.stringify(inventoryBefore),
      'Inventory changed after a blocked dispatch',
    );
    assert(movementsAfter === movementsBefore, 'Movements were written despite the failure');

    const failed = await db.getTransaction(oversized.id);
    assert(failed?.status === 'draft', 'Failed sale should remain a draft');
  });

  await test('a negative adjustment cannot take stock below zero', async () => {
    const available = await quantity(db, p1.id, 'WH1');
    const warehouse = (await db.listWarehouses()).find((entry) => entry.code === 'WH1')!;
    const inventoryBefore = await db.listInventory();

    let message = '';
    try {
      await db.createAdjustment({
        transactionDate: today,
        warehouseId: warehouse.id,
        notes: 'Negative adjustment test',
        items: [{ productId: p1.id, quantity: -(available + 1) }],
      });
    } catch (error) {
      message = errorMessage(error);
    }

    assert(message.includes('Insufficient stock'), `Expected insufficient stock, got: ${message}`);
    assert(
      JSON.stringify(await db.listInventory()) === JSON.stringify(inventoryBefore),
      'Inventory changed after a blocked adjustment',
    );
  });

  console.log('\nTest I — persistence');
  await test('reload keeps products, stock, transactions and documents', async () => {
    const balancesBefore = await db.listInventory();
    const transactionsBefore = await db.listTransactions({ limit: 500 });
    const movementsBefore = (await db.listMovements({ limit: 500 })).length;

    const reloaded = createLocalAdapter(storage);
    await reloaded.init();

    const balancesAfter = await reloaded.listInventory();
    const transactionsAfter = await reloaded.listTransactions({ limit: 500 });

    assert(
      JSON.stringify(balancesBefore) === JSON.stringify(balancesAfter),
      'Inventory did not survive a reload',
    );
    assert(
      transactionsAfter.length === transactionsBefore.length,
      'Transactions did not survive a reload',
    );
    assert(
      (await reloaded.listMovements({ limit: 500 })).length === movementsBefore,
      'Movements did not survive a reload',
    );

    const documents = await reloaded.listDocuments();
    assert(documents.length > 0, 'Documents did not survive a reload');
    const saved = documents.find((document) => document.fileName === 'invoice-test.pdf');
    assert(saved, 'The uploaded test invoice is missing after reload');
    assert(
      (await reloaded.getDocumentUrl(saved.id)).startsWith('data:application/pdf'),
      'Document content is not readable after reload',
    );
  });

  await test('transaction references remain unique', async () => {
    const transactions = await db.listTransactions({ limit: 500 });
    const references = transactions.map((transaction) => transaction.reference);
    assert(
      new Set(references).size === references.length,
      'Duplicate transaction references found',
    );
    for (const reference of references) {
      assert(
        /^(PUR|SAL|TRF|ADJ)-\d{4}-\d{4}$/.test(reference),
        `Reference ${reference} does not follow PREFIX-YYYY-NNNN`,
      );
    }
  });

  console.log('\nTest J — operational data');
  await test('product import preserves vendor and unit, and rejects a batch atomically', async () => {
    const fresh = createLocalAdapter(new MemoryStorage());
    await fresh.init();

    const base = {
      descriptionEnglish: 'Imported product',
      unit: 'SET OF 6',
      brand: 'IMPORT BRAND',
      vendor: 'APA',
      lowStockThreshold: 5,
      identifiers: [],
      suppliers: [],
    };

    const imported = await fresh.importProducts([
      { ...base, code: 'IMP-0001' },
      { ...base, code: 'IMP-0002', vendor: 'VENDOR B' },
    ]);
    assert(imported.length === 2, `Expected 2 imported products, got ${imported.length}`);

    const products = await fresh.listProducts();
    const first = products.find((product) => product.code === 'IMP-0001');
    assert(first, 'IMP-0001 was not created');
    assert(first.vendor === 'APA', `Vendor was not preserved, got ${first.vendor}`);
    assert(first.unit === 'SET OF 6', `Unit was not preserved, got ${first.unit}`);
    assert(first.isDemo === false, 'Imported products must not be marked as demo');

    let message = '';
    try {
      await fresh.importProducts([
        { ...base, code: 'IMP-0003' },
        { ...base, code: 'IMP-0001' },
      ]);
    } catch (error) {
      message = errorMessage(error);
    }
    assert(message !== '', 'A batch containing an existing code was accepted');
    assert(
      !(await fresh.listProducts()).some((product) => product.code === 'IMP-0003'),
      'A rejected import left a partial product behind',
    );
  });

  await test('archiving keeps the product and its history, and can be undone', async () => {
    const fresh = createLocalAdapter(new MemoryStorage());
    await fresh.init();
    const product = (await fresh.listProducts())[0];

    const archived = await fresh.setProductActive(product.id, false);
    assert(archived.isActive === false, 'Archive did not clear isActive');
    assert(
      (await fresh.listProducts()).some((entry) => entry.id === product.id),
      'Archived product disappeared from storage',
    );

    const restored = await fresh.setProductActive(product.id, true);
    assert(restored.isActive === true, 'Restore did not set isActive');
  });

  await test('demo removal deletes only demo rows and keeps user products', async () => {
    const fresh = createLocalAdapter(new MemoryStorage());
    await fresh.init();

    const summary = await fresh.getDemoSummary();
    assert(summary.products === 20, `Expected 20 demo products, got ${summary.products}`);
    assert(summary.transactions === 19, `Expected 19 demo transactions, got ${summary.transactions}`);
    assert(summary.blockers.length === 0, `Unexpected blockers: ${summary.blockers.join(' ')}`);

    await fresh.saveProduct({
      code: 'USER-REAL-0001',
      descriptionEnglish: 'User-owned product',
      unit: 'PCS',
      lowStockThreshold: 0,
      identifiers: [],
      suppliers: [],
    });

    const backup = await fresh.exportBackup();
    assert(backup.length > 100, 'The backup was empty');

    const removed = await fresh.removeDemoData();
    assert(removed.products === 20, `Removal reported ${removed.products} products`);
    assert(removed.transactions === 19, `Removal reported ${removed.transactions} transactions`);

    const products = await fresh.listProducts();
    assert(products.length === 1, `Expected only the user product to remain, got ${products.length}`);
    assert(products[0].code === 'USER-REAL-0001', 'The user product was not preserved');
    assert((await fresh.listTransactions({ limit: 500 })).length === 0, 'Demo transactions survived');
  });

  console.log('\nTest K — sales orders');
  await test('confirming a sales order records it without moving stock, and dispatch moves only what is sent', async () => {
    const fresh = createLocalAdapter(new MemoryStorage());
    await fresh.init();

    const [products, buyers, warehouses] = await Promise.all([
      fresh.listProducts(),
      fresh.listBuyers(),
      fresh.listWarehouses(),
    ]);
    const product = products.find((row) => row.totalStock > 10);
    assert(product, 'Expected a seeded product with stock');
    const buyer = buyers[0];
    const warehouse = warehouses.find((row) => row.code === 'WH1');
    assert(buyer && warehouse, 'Seed buyers or warehouses missing');

    const before = await quantity(fresh, product.id, 'WH1');

    const draft = await fresh.saveSalesOrder({
      buyerId: buyer.id,
      orderDate: today,
      expectedDispatchDate: today,
      sourceWarehouseId: warehouse.id,
      items: [{ productId: product.id, quantity: 5, unitPrice: 1200 }],
    });
    assert(draft.status === 'draft', `Expected draft, got ${draft.status}`);
    assert(/^SO-\d{4}-\d{4}$/.test(draft.reference), `Bad reference ${draft.reference}`);
    assert((await quantity(fresh, product.id, 'WH1')) === before, 'Creating an order moved stock');

    const pending = await fresh.submitSalesOrder(draft.id);
    assert(pending.status === 'pending_confirmation', 'Submit did not set pending');

    const confirmed = await fresh.confirmSalesOrder(draft.id);
    assert(confirmed.status === 'confirmed', 'Confirm did not set confirmed');
    assert(confirmed.transactionId, 'Confirmed order has no linked transaction');
    assert((await quantity(fresh, product.id, 'WH1')) === before, 'Confirming moved stock');

    const transactions = await fresh.listTransactions({ limit: 500 });
    const linked = transactions.find((row) => row.id === confirmed.transactionId);
    assert(linked, 'The linked transaction is not in the Transactions list');
    assert(linked.status === 'draft', `Linked transaction should be draft, got ${linked.status}`);

    let duplicateError = '';
    try {
      await fresh.confirmSalesOrder(draft.id);
    } catch (error) {
      duplicateError = errorMessage(error);
    }
    assert(duplicateError !== '', 'Confirming twice was accepted; it could duplicate the transaction');

    const partial = await fresh.dispatchSalesOrder(draft.id, {
      items: [{ productId: product.id, quantity: 2 }],
    });
    assert(partial.status === 'partially_dispatched', `Expected partial, got ${partial.status}`);
    assert(partial.dispatchedQuantity === 2, `Expected 2 dispatched, got ${partial.dispatchedQuantity}`);
    assert(partial.outstandingQuantity === 3, `Expected 3 outstanding, got ${partial.outstandingQuantity}`);
    assert(
      (await quantity(fresh, product.id, 'WH1')) === before - 2,
      'Partial dispatch did not reduce stock by exactly 2',
    );

    let overError = '';
    try {
      await fresh.dispatchSalesOrder(draft.id, {
        items: [{ productId: product.id, quantity: 4 }],
      });
    } catch (error) {
      overError = errorMessage(error);
    }
    assert(overError !== '', 'Dispatching more than outstanding was accepted');

    const completed = await fresh.dispatchSalesOrder(draft.id, {
      items: [{ productId: product.id, quantity: 3 }],
    });
    assert(completed.status === 'completed', `Expected completed, got ${completed.status}`);
    assert(
      (await quantity(fresh, product.id, 'WH1')) === before - 5,
      'Full dispatch did not reduce stock by exactly 5',
    );

    const finalTransactions = await fresh.listTransactions({ limit: 500 });
    const finalLinked = finalTransactions.find((row) => row.id === confirmed.transactionId);
    assert(finalLinked?.status === 'dispatched', 'The linked transaction did not become dispatched');
  });

  console.log('\nTest K — purchase orders');
  await test('only received quantities increase stock and partial receipts stay outstanding', async () => {
    const fresh = createLocalAdapter(new MemoryStorage());
    await fresh.init();

    const [products, suppliers, warehouses] = await Promise.all([
      fresh.listProducts(),
      fresh.listSuppliers(),
      fresh.listWarehouses(),
    ]);
    const product = products[0];
    const supplier = suppliers[0];
    const warehouse = warehouses.find((row) => row.code === 'WH2');
    assert(supplier && warehouse, 'Seed supplier or warehouse missing');

    const before = await quantity(fresh, product.id, 'WH2');

    const draft = await fresh.savePurchaseOrder({
      supplierId: supplier.id,
      orderDate: today,
      expectedDeliveryDate: today,
      destinationWarehouseId: warehouse.id,
      items: [{ productId: product.id, quantity: 10, unitPrice: 300 }],
    });
    assert(draft.status === 'draft', `Expected draft, got ${draft.status}`);
    assert(/^PO-\d{4}-\d{4}$/.test(draft.reference), `Bad reference ${draft.reference}`);
    assert((await quantity(fresh, product.id, 'WH2')) === before, 'Creating a PO moved stock');

    await fresh.submitPurchaseOrder(draft.id);
    const ordered = await fresh.placePurchaseOrder(draft.id);
    assert(ordered.status === 'ordered', `Expected ordered, got ${ordered.status}`);
    assert((await quantity(fresh, product.id, 'WH2')) === before, 'Placing a PO moved stock');

    const dashboardAfterOrder = await fresh.getDashboard();
    assert(
      dashboardAfterOrder.incoming.lines.some((line) => line.purchaseOrderId === draft.id),
      'Placed purchase order is missing from incoming goods',
    );
    assert(
      dashboardAfterOrder.incoming.totalQuantity >= 10,
      'Placed order quantity is missing from the incoming total',
    );

    const partial = await fresh.receivePurchaseOrder(draft.id, {
      items: [{ productId: product.id, quantity: 4 }],
    });
    assert(partial.status === 'partially_received', `Expected partial, got ${partial.status}`);
    assert(partial.receivedQuantity === 4, `Expected 4 received, got ${partial.receivedQuantity}`);
    assert(partial.outstandingQuantity === 6, `Expected 6 outstanding, got ${partial.outstandingQuantity}`);
    assert(
      (await quantity(fresh, product.id, 'WH2')) === before + 4,
      'Partial receipt did not add exactly the received quantity',
    );

    const dashboardAfterPartial = await fresh.getDashboard();
    const incomingLine = dashboardAfterPartial.incoming.lines.find(
      (line) => line.purchaseOrderId === draft.id,
    );
    assert(incomingLine?.outstandingQuantity === 6, 'Dashboard still counts received units');

    let overError = '';
    try {
      await fresh.receivePurchaseOrder(draft.id, {
        items: [{ productId: product.id, quantity: 7 }],
      });
    } catch (error) {
      overError = errorMessage(error);
    }
    assert(overError !== '', 'Receiving more than outstanding was accepted');

    const received = await fresh.receivePurchaseOrder(draft.id, {
      items: [{ productId: product.id, quantity: 6 }],
    });
    assert(received.status === 'received', `Expected received, got ${received.status}`);
    assert(
      (await quantity(fresh, product.id, 'WH2')) === before + 10,
      'Full receipt did not add exactly the ordered quantity',
    );

    const dashboardFinal = await fresh.getDashboard();
    assert(
      !dashboardFinal.incoming.lines.some((line) => line.purchaseOrderId === draft.id),
      'A fully received order is still counted as incoming',
    );

    const linked = (await fresh.listTransactions({ limit: 500 })).find(
      (row) => row.id === received.transactionId,
    );
    assert(linked?.status === 'received', 'The linked purchase transaction did not become received');
  });

  console.log('\nTest L — catalogue, search and dashboard');
  await test('identifier search ignores hyphens, spaces and case', async () => {
    for (const query of ['OE-12345', 'OE12345', 'oe 12345']) {
      const result = await db.searchByIdentifier(query);
      assert(
        result.products.some((product) => product.code === 'ACM-BRK-0101'),
        `Search for "${query}" did not find ACM-BRK-0101`,
      );
      assert(result.transactions.length > 0, `Search for "${query}" found no transactions`);
    }

    const stored = (await db.listProducts()).find((product) => product.code === 'ACM-BRK-0101');
    assert(
      stored?.identifiers.some((identifier) => identifier.value === 'OE-12345'),
      'Search normalisation changed the stored identifier',
    );
  });

  await test('transactions filter by product category without a type filter', async () => {
    const products = await db.listProducts();
    const brakes = products.filter((product) => product.category === 'Brakes');
    assert(brakes.length > 0, 'Seed products have no Brakes category');

    const rows = await db.listTransactions({ category: 'Brakes', limit: 500 });
    assert(rows.length > 0, 'Category filter returned no transactions');

    for (const row of rows) {
      const productCodes = row.lines.map((line) => line.productCode);
      assert(
        productCodes.some((code) => brakes.some((product) => product.code === code)),
        `Transaction ${row.reference} has no Brakes product`,
      );
    }
  });

  await test('dimensions, weight and master image survive an edit', async () => {
    const fresh = createLocalAdapter(new MemoryStorage());
    await fresh.init();

    const created = await fresh.saveProduct({
      code: 'DIM-0001',
      descriptionEnglish: 'Measured component',
      category: 'Bearings',
      unit: 'PCS',
      lowStockThreshold: 0,
      lengthValue: 12.5,
      breadthValue: 4,
      heightValue: 1.25,
      dimensionUnit: 'in',
      weightValue: 2.4,
      weightUnit: 'lb',
      images: [
        { url: 'https://example.com/one.jpg', isMaster: true },
        { url: 'https://example.com/two.jpg', isMaster: false },
      ],
      identifiers: [],
      suppliers: [],
    });

    assert(created.lengthValue === 12.5 && created.dimensionUnit === 'in', 'Dimensions not stored');
    assert(created.weightValue === 2.4 && created.weightUnit === 'lb', 'Weight not stored');
    assert(created.images.length === 2, `Expected 2 images, got ${created.images.length}`);
    assert(created.photoUrl === 'https://example.com/one.jpg', 'Master image is not the photo');

    const updated = await fresh.saveProduct(
      {
        code: 'DIM-0001',
        descriptionEnglish: 'Measured component',
        category: 'Bearings',
        unit: 'PCS',
        lowStockThreshold: 0,
        lengthValue: 12.5,
        breadthValue: 4,
        heightValue: 1.25,
        dimensionUnit: 'cm',
        weightValue: 2.4,
        weightUnit: 'kg',
        images: [
          { url: 'https://example.com/one.jpg', isMaster: false },
          { url: 'https://example.com/two.jpg', isMaster: true },
        ],
        identifiers: [],
        suppliers: [],
      },
      created.id,
    );

    assert(updated.dimensionUnit === 'cm', 'Dimension unit was not editable');
    assert(updated.weightUnit === 'kg', 'Weight unit was not editable');
    assert(updated.photoUrl === 'https://example.com/two.jpg', 'Changing master did not update the photo');
    assert(
      updated.images.find((image) => image.isMaster)?.url === 'https://example.com/two.jpg',
      'The stored master flag did not change',
    );
    assert(
      updated.images.filter((image) => image.isMaster).length === 1,
      'Exactly one image must be master',
    );
  });

  await test('imported workbook images become a master plus additional images, and ambiguity is flagged', async () => {
    const fields = buildImportFields([]);
    const mapping = {
      ...Object.fromEntries(fields.map((field) => [field.key, null])),
      code: 0,
      descriptionEnglish: 1,
      unit: 2,
      photoUrl: 3,
    } as Record<string, number | null>;

    const image = (fileName: string, column: number) => ({
      sheetName: 'Sheet1',
      sourceRow: 2,
      column,
      fileName,
      mimeType: 'image/jpeg',
      blob: new Blob(['pixels'], { type: 'image/jpeg' }),
    });

    const rows = [{ sourceRow: 2, cells: ['IMG-IMP-1', 'Imported image product', 'PCS', ''] }];

    const clear = buildImportPreview(rows, {
      fields,
      mapping,
      existingProducts: [],
      images: [image('front.jpg', 3), image('side.jpg', 3)],
    });
    const clearRow = clear.rows[0];
    assert(clearRow.embeddedPhoto?.fileName === 'front.jpg', 'The first mapped image is not the master');
    assert(
      clearRow.additionalPhotos.length === 1 && clearRow.additionalPhotos[0].fileName === 'side.jpg',
      'The second image was not kept as an additional picture',
    );

    const ambiguous = buildImportPreview(rows, {
      fields,
      mapping: { ...mapping, photoUrl: null },
      existingProducts: [],
      images: [image('one.jpg', 3), image('two.jpg', 4)],
    });
    const ambiguousRow = ambiguous.rows[0];
    assert(ambiguousRow.embeddedPhoto === null, 'An ambiguous row guessed a master image');
    assert(ambiguousRow.additionalPhotos.length === 0, 'Ambiguous images were attached anyway');
    assert(
      ambiguousRow.warnings.some((warning) => warning.includes('no PHOTO column')),
      'The ambiguous association was not flagged for review',
    );
  });

  await test('dashboard expected totals exclude completed movements', async () => {
    const fresh = createLocalAdapter(new MemoryStorage());
    await fresh.init();

    const [products, buyers, suppliers, warehouses] = await Promise.all([
      fresh.listProducts(),
      fresh.listBuyers(),
      fresh.listSuppliers(),
      fresh.listWarehouses(),
    ]);
    const product = products.find((row) => row.totalStock > 20);
    assert(product, 'Expected a product with stock');
    const warehouse = warehouses.find((row) => row.code === 'WH1');
    assert(warehouse && buyers[0] && suppliers[0], 'Seed partners or warehouses missing');

    const sales = await fresh.saveSalesOrder({
      buyerId: buyers[0].id,
      orderDate: today,
      sourceWarehouseId: warehouse.id,
      items: [{ productId: product.id, quantity: 8 }],
    });
    await fresh.confirmSalesOrder(sales.id);

    const purchase = await fresh.savePurchaseOrder({
      supplierId: suppliers[0].id,
      orderDate: today,
      destinationWarehouseId: warehouse.id,
      items: [{ productId: product.id, quantity: 12 }],
    });
    await fresh.placePurchaseOrder(purchase.id);

    const dashboard = await fresh.getDashboard();
    const outgoing = dashboard.outgoing.lines.find((line) => line.salesOrderId === sales.id);
    const incoming = dashboard.incoming.lines.find((line) => line.purchaseOrderId === purchase.id);
    assert(outgoing?.outstandingQuantity === 8, 'Outgoing outstanding is wrong');
    assert(incoming?.outstandingQuantity === 12, 'Incoming outstanding is wrong');
    assert(dashboard.pendingSalesOrders === 0, 'Confirmed sales order still counted as pending');
    assert(dashboard.pendingPurchaseOrders === 0, 'Placed purchase order still counted as pending');

    await fresh.dispatchSalesOrder(sales.id, {
      items: [{ productId: product.id, quantity: 3 }],
    });
    await fresh.receivePurchaseOrder(purchase.id, {
      items: [{ productId: product.id, quantity: 5 }],
    });

    const partial = await fresh.getDashboard();
    assert(
      partial.outgoing.lines.find((line) => line.salesOrderId === sales.id)?.outstandingQuantity === 5,
      'Outgoing did not drop by the dispatched quantity',
    );
    assert(
      partial.incoming.lines.find((line) => line.purchaseOrderId === purchase.id)
        ?.outstandingQuantity === 7,
      'Incoming did not drop by the received quantity',
    );
  });

  console.log(`\n${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error('Verification crashed:', error);
  process.exitCode = 1;
});

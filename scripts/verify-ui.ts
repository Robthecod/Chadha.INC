/**
 * Browser verification against the running dev server.
 *
 * Run the dev server first (npm run dev), then: npm run verify:ui
 * Uses the locally installed Chrome; no browsers are downloaded.
 */
import { chromium, type Page } from 'playwright-core';

const BASE = process.env.VERIFY_BASE_URL ?? 'http://localhost:5173';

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

async function go(page: Page, hash: string): Promise<void> {
  await page.goto(`${BASE}/#${hash}`, { waitUntil: 'networkidle' });
}

async function main(): Promise<void> {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  // Keep this run on the in-memory browser fixture. Without this flag the dev
  // server would load and overwrite the real data/local-state.json workspace.
  await context.addInitScript(() => {
    try {
      window.localStorage.setItem('vertex-erp:disable-file-store', '1');
    } catch {
      // Storage-disabled pages will fail on their own below.
    }
  });

  const page = await context.newPage();

  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(error.message));

  await page.goto(BASE, { waitUntil: 'networkidle' });

  console.log('\nApplication shell');
  await test('dashboard renders with seeded totals and the local workspace label', async () => {
    await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
    const body = page.locator('body');
    const text = (await body.innerText()).toUpperCase();
    assert(text.includes('LOCAL WORKSPACE'), 'Local workspace is not labelled');
    assert(text.includes('STOCK ON HAND'), 'Stock on hand card missing');
    assert(text.includes('INCOMING') && text.includes('OUTGOING'), 'Expected goods sections missing');
    assert(text.includes('ACM-BRK-0101') || text.includes('RECENTLY RECORDED TRANSACTIONS'), 'Dashboard data missing');
    const content = await body.innerText();
    assert(/2,647/.test(content), `Expected seeded total stock 2,647, saw: ${content.slice(0, 600)}`);
    assert(
      (await page.getByRole('heading', { name: 'Sign in', exact: true }).count()) === 0,
      'Local workspace should open without a sign-in gate',
    );
  });

  await test('sidebar navigates to every page without errors', async () => {
    for (const label of [
      'Products',
      'Inventory',
      'Transactions',
      'Sales',
      'Sales Orders',
      'Purchase Orders',
      'Billing',
      'Transaction Search',
      'Suppliers',
      'Buyers',
      'Documents',
    ]) {
      await page.getByRole('link', { name: label, exact: true }).first().click();
      await page.waitForLoadState('networkidle');
      const heading = page.locator('h1').first();
      await heading.waitFor();
      const headingText = (await heading.innerText()).trim();
      assert(headingText.length > 0, `${label} page has no heading`);
    }
  });

  console.log('\nOrder modules');
  await test('sales and purchase orders open their create form and billing is an explicit placeholder', async () => {
    await go(page, '/sales-orders');
    await page.getByRole('heading', { name: 'Sales Orders', exact: true }).waitFor();
    await page.getByRole('button', { name: 'New sales order' }).click();
    const salesDialog = page.getByRole('dialog');
    await salesDialog.waitFor();
    assert(
      (await salesDialog.innerText()).includes('never changes stock'),
      'Sales order form does not state the stock rule',
    );
    await salesDialog.getByRole('button', { name: 'Cancel' }).click();

    await go(page, '/purchase-orders');
    await page.getByRole('heading', { name: 'Purchase Orders', exact: true }).waitFor();
    await page.getByRole('button', { name: 'New purchase order' }).click();
    const purchaseDialog = page.getByRole('dialog');
    await purchaseDialog.waitFor();
    await purchaseDialog.getByRole('button', { name: 'Cancel' }).click();

    await go(page, '/billing');
    await page.getByRole('heading', { name: 'Billing', exact: true }).waitFor();
    const billingText = await page.locator('body').innerText();
    assert(billingText.includes('Billing is not configured'), 'Billing placeholder is missing');
  });

  console.log('\nCatalogue export');
  await test('select all matching selects only the filtered products and previews exactly those', async () => {
    await go(page, '/products/catalogue');
    await page.getByRole('heading', { name: 'Catalogue PDF', exact: true }).waitFor();
    await page
      .getByLabel('Search products for the catalogue')
      .fill('Brakes');
    await page.getByRole('button', { name: 'Select all matching' }).click();

    const summary = await page.getByText(/matching · \d+ selected/).innerText();
    const match = summary.match(/(\d+) matching · (\d+) selected/);
    assert(match, `Could not read the selection summary: ${summary}`);
    assert(
      Number(match[1]) === Number(match[2]),
      `Select all selected ${match[2]} of ${match[1]} matching products`,
    );
    assert(Number(match[1]) > 0, 'The Brakes search matched no products');

    await page.getByRole('button', { name: /^Preview / }).click();
    await page.getByRole('heading', { name: 'Catalogue preview' }).waitFor();
    const previewText = await page.locator('body').innerText();
    assert(previewText.includes('Brake Pad Set'), 'Selected brake product is missing from the preview');
    assert(
      !previewText.includes('Oil Filter'),
      'A product outside the search was included in the preview',
    );
    assert(
      (await page.getByRole('button', { name: 'Export PDF' }).count()) === 1,
      'Export PDF button is missing from the preview',
    );
  });

  console.log('\nUniversal search');
  await test('OE-12345 finds the product, every identifier source and its transactions', async () => {
    await go(page, '/search');
    await page.getByLabel('Product identifier').fill('OE-12345');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByText('Matched products').waitFor();

    const text = await page.locator('body').innerText();
    assert(text.includes('ACM-BRK-0101'), 'Product code missing from search results');
    assert(text.includes('OE PART NO'), 'Matched identifier type not shown');
    assert(text.includes('Transactions containing these products'), 'Transaction section missing');
    assert(/PUR-2026-\d{4}/.test(text), 'No transaction reference in results');

    const resultCount = await page.locator('tbody tr').count();
    assert(resultCount > 0, 'Transaction results table is empty');
  });

  await test('vendor code resolves to the same product and is labelled as a supplier code', async () => {
    await go(page, '/search');
    await page.getByLabel('Product identifier').fill('SBS-BP-778');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByText('Matched products').waitFor();
    const text = await page.locator('body').innerText();
    assert(text.includes('ACM-BRK-0101'), 'Vendor code search did not find the product');
    assert(text.toUpperCase().includes('SUPPLIER CODE'), 'Supplier-code source not labelled');
    assert(text.includes('Shakti Brake Systems'), 'Supplier name not shown with the vendor code');
  });

  await test('transaction reference search is a separate category', async () => {
    await go(page, '/search');
    await page.getByRole('button', { name: 'Transaction reference' }).click();
    await page.getByLabel('Transaction reference').fill('PUR-2026-0001');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByText('Transaction reference results').waitFor();
    const text = await page.locator('body').innerText();
    assert(text.includes('PUR-2026-0001'), 'Reference not found in reference search');
  });

  console.log('\nInventory workflow');
  let stockBefore = 0;
  await test('receiving stock through the inventory form increases the balance', async () => {
    await go(page, '/inventory');
    await page.getByRole('heading', { name: 'Stock & movements' }).waitFor();

    // Read the WH1 quantity for ACM-BRK-0101 from the combined table.
    const row = page.locator('tbody tr', { hasText: 'ACM-BRK-0101' }).first();
    // Columns in the combined view: Product | WH1 | WH2 | Total | Threshold | Status
    const wh1Cell = await row.locator('td').nth(1).innerText();
    stockBefore = Number(wh1Cell.replace(/,/g, '').trim());
    assert(stockBefore > 0, `Could not read WH1 stock, cell text: ${wh1Cell}`);

    await page.getByRole('button', { name: 'Receive stock' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    await dialog.getByLabel('Product 1').selectOption({ label: 'ACM-BRK-0101 — Brake Pad Set — Front Axle' });
    await dialog.getByLabel('Quantity 1').fill('7');
    await dialog.getByRole('button', { name: 'Receive into warehouse' }).click();

    await page.getByText('Stock received').waitFor({ timeout: 8000 });
    await page.waitForLoadState('networkidle');

    // The table refetches after the mutation; poll until the new balance is rendered.
    await page.waitForFunction(
      (expected: string) => {
        const row = Array.from(document.querySelectorAll('tbody tr')).find((element) =>
          element.textContent?.includes('ACM-BRK-0101'),
        );
        const cell = row?.querySelectorAll('td')[1];
        return cell?.textContent?.replace(/,/g, '').trim() === expected;
      },
      String(stockBefore + 7),
      { timeout: 8000 },
    );

    const updatedRow = page.locator('tbody tr', { hasText: 'ACM-BRK-0101' }).first();
    const updatedCell = await updatedRow.locator('td').nth(1).innerText();
    const stockAfter = Number(updatedCell.replace(/,/g, '').trim());
    assert(stockAfter === stockBefore + 7, `Expected ${stockBefore + 7}, got ${stockAfter}`);
  });

  console.log('\nStock protection in the browser');
  await test('over-dispatch is blocked and the transaction stays a draft', async () => {
    await go(page, '/transactions/new?type=sale');
    await page.getByRole('heading', { name: 'New transaction' }).waitFor();

    await page.getByLabel('Product 1').selectOption({ label: 'ACM-BRK-0101 — Brake Pad Set — Front Axle' });
    await page.getByLabel('Quantity 1').fill('999999');
    await page.getByRole('button', { name: /Save draft sale/ }).click();

    await page.waitForURL(/#\/transactions\/[0-9a-f-]{36}/, { timeout: 8000 });
    const referenceText = await page.locator('h1').first().innerText();
    assert(/^SAL-\d{4}-\d{4}$/.test(referenceText.trim()), `Unexpected reference ${referenceText}`);
    assert((await page.locator('body').innerText()).includes('Draft'), 'New sale is not a draft');

    await page.getByRole('button', { name: 'Dispatch goods' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Dispatch goods' }).click();

    await page.getByText('The operation failed').waitFor({ timeout: 8000 });
    const text = await page.locator('body').innerText();
    assert(text.includes('Insufficient stock'), 'Insufficient-stock error not shown');
    assert(text.includes('Draft'), 'Transaction should still be a draft after a blocked dispatch');
  });

  console.log('\nTransaction detail and documents');
  await test('a document can be attached from a transaction and survives a reload', async () => {
    await go(page, '/transactions');
    await page.getByRole('textbox', { name: 'Search transactions' }).fill('SAL-2026-0001');
    await page.locator('tbody tr').first().click();
    await page.waitForURL(/#\/transactions\/[0-9a-f-]{36}/);
    await page.getByRole('heading', { name: /SAL-2026-0001/ }).waitFor();

    const detailUrl = page.url();

    await page.setInputFiles('input[type="file"]', {
      name: 'ui-invoice.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n% UI smoke test\n%%EOF\n'),
    });
    await page.getByLabel('Document note').fill('Browser smoke test');
    await page.getByRole('button', { name: 'Upload', exact: true }).click();
    await page.getByText('Document attached').waitFor({ timeout: 8000 });
    await page.getByRole('main').getByText('ui-invoice.pdf').waitFor();

    const downloadPromise = page.waitForEvent('download', { timeout: 8000 });
    await page.getByRole('main').getByRole('button', { name: 'Open', exact: true }).first().click();
    const download = await downloadPromise;
    assert(
      download.suggestedFilename() === 'ui-invoice.pdf',
      `Unexpected download name: ${download.suggestedFilename()}`,
    );

    await page.reload({ waitUntil: 'networkidle' });
    await page.goto(detailUrl, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: /SAL-2026-0001/ }).waitFor();
    const text = await page.locator('body').innerText();
    assert(text.includes('ui-invoice.pdf'), 'Uploaded document did not persist across a reload');
  });

  await test('the seeded transactions show the stock workflow state', async () => {
    await go(page, '/transactions');
    await page.getByText('PUR-2026-0001').first().waitFor({ timeout: 8000 });
    const text = await page.locator('body').innerText();
    assert(text.includes('PUR-2026-0001'), 'Seeded purchase missing from list');
    assert(text.includes('TRF-2026-0001'), 'Seeded transfer missing from list');
    assert(text.includes('Received'), 'Received status not shown');
  });

  console.log('\nResponsive layout');
  await test('mobile navigation works at 390px width', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Open navigation' }).click();
    const drawer = page.locator('div.fixed.inset-0.z-40');
    await drawer.waitFor();
    await drawer.getByRole('link', { name: 'Products', exact: true }).click();
    await page.getByRole('heading', { name: 'Products', exact: true }).waitFor();
  });

  await test('no uncaught console errors during the run', async () => {
    const relevant = consoleErrors.filter(
      (message) =>
        !message.includes('Download the React DevTools') &&
        !message.includes('favicon') &&
        !message.includes('net::ERR'),
    );
    assert(relevant.length === 0, `Console errors:\n${relevant.join('\n')}`);
  });

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error('UI verification crashed:', error);
  process.exitCode = 1;
});

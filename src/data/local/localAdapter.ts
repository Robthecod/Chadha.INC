import type { DataAdapter } from '@/data/adapter';
import { buildSeedState, demoSeedIds } from '@/data/seed/build';
import {
  buyerSchema,
  companySchema,
  productSchema,
  supplierSchema,
  transactionSchema,
  adjustmentSchema,
  salesOrderSchema,
  purchaseOrderSchema,
  orderMovementSchema,
  validateDocumentFile,
  MAX_LOCAL_DOCUMENT_BYTES,
} from '@/lib/validation';
import {
  BusinessError,
  looseCode,
  matchesIdentifier,
  normalizeCode,
  normalizeSearch,
} from '@/lib/errors';
import { newId, nowIso } from '@/lib/utils';
import type {
  AdjustmentInput,
  Buyer,
  BuyerInput,
  Company,
  CompanyInput,
  DashboardData,
  DemoDataSummary,
  DemoRemovalResult,
  DocumentRecord,
  IdentifierMatch,
  IdentifierSearchResult,
  IdentifierType,
  InventoryRow,
  MovementFilter,
  MovementRecord,
  OrderMovementInput,
  ProductInput,
  ProductRecord,
  PurchaseOrderDetail,
  PurchaseOrderInput,
  PurchaseOrderSummary,
  SalesOrderDetail,
  SalesOrderInput,
  SalesOrderSummary,
  Supplier,
  SupplierInput,
  TransactionDetail,
  TransactionFilter,
  TransactionInput,
  TransactionSummary,
  UUID,
  Warehouse,
} from '@/types/domain';
import { z } from 'zod';
import {
  appendMovement,
  deriveBalances,
  emptyState,
  nextOrderReference,
  nextReference,
  recordAudit,
  STATE_VERSION,
  type Balances,
  type LocalCompany,
  type LocalOrderLine,
  type LocalPurchaseOrder,
  type LocalPurchaseReceipt,
  type LocalSalesOrder,
  type LocalState,
  type LocalTransaction,
} from './state';
import {
  runningBalances,
  toDocumentRecord,
  toMovementRecord,
  toProductRecord,
  toTransactionDetail,
  toTransactionSummary,
} from './readModels';
import {
  DOCUMENT_PREFIX,
  STATE_KEY,
  resetLocalDemoStorage,
  type StorageLike,
} from './storage';
import { createDevFileStore, type RemoteStateStore } from './fileStore';

const DEFAULT_LIMIT = 200;

function parseInput<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new BusinessError(first?.message ?? 'Invalid input.', 'VALIDATION');
  }
  return result.data as z.output<T>;
}

async function fileToDataUrl(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return `data:${file.type || 'application/octet-stream'};base64,${btoa(binary)}`;
}

/**
 * Local workspace adapter. During dev/preview it persists to the project's
 * data/local-state.json (with a localStorage mirror); a static host falls back
 * to browser storage. It is deliberately labelled in the UI and is not a
 * production data store.
 *
 * Mutations run against a deep clone and are persisted before being committed
 * to memory, so a failed rule check or a failed write never leaves the UI
 * showing unsaved changes.
 */
export function createLocalAdapter(
  storage: StorageLike,
  remote: RemoteStateStore | null = null,
): DataAdapter {
  let state: LocalState = emptyState();
  let mutationQueue: Promise<unknown> = Promise.resolve();

  async function persist(next: LocalState): Promise<void> {
    const raw = JSON.stringify(next);

    if (remote) {
      // The project file is the durable copy. Keep the browser mirror best
      // effort so document storage and offline fallback keep working.
      await remote.save(raw);
      try {
        storage.setItem(STATE_KEY, raw);
      } catch {
        // Browser quota does not affect the saved workspace file.
      }
      return;
    }

    try {
      storage.setItem(STATE_KEY, raw);
    } catch {
      throw new BusinessError(
        'Local browser storage is full. Remove some documents or reset the demo data.',
        'STORAGE_FULL',
      );
    }
  }

  function mutate<T>(work: (draft: LocalState, balances: Balances) => T): Promise<T> {
    // Serialise mutations so two quick actions cannot both start from the same
    // in-memory snapshot while the previous write is still in flight.
    const run = mutationQueue.then(async () => {
      const draft = structuredClone(state);
      const balances = deriveBalances(draft);
      const result = work(draft, balances);
      await persist(draft);
      state = draft;
      return result;
    });

    mutationQueue = run.catch(() => undefined);
    return run;
  }

  function requireActiveWarehouse(draft: LocalState, id: string | null | undefined): Warehouse {
    const warehouse = draft.warehouses.find((item) => item.id === id);
    if (!warehouse) throw new BusinessError('Select a valid warehouse.', 'VALIDATION');
    return warehouse;
  }

  function requireProducts(draft: LocalState, ids: string[]): void {
    for (const id of ids) {
      if (!draft.products.some((product) => product.id === id)) {
        throw new BusinessError('One of the selected products no longer exists.', 'VALIDATION');
      }
    }
  }

  function transactionDetailAfter(draft: LocalState, transaction: LocalTransaction): TransactionDetail {
    return toTransactionDetail(draft, transaction);
  }

  function requireTransaction(draft: LocalState, id: string): LocalTransaction {
    const transaction = draft.transactions.find((item) => item.id === id);
    if (!transaction) throw new BusinessError('Transaction not found.', 'NOT_FOUND');
    return transaction;
  }

  function audit(
    draft: LocalState,
    action: string,
    entityType: string,
    entityId: string | null,
    details: Record<string, unknown> | null,
  ): void {
    recordAudit(draft, newId(), action, entityType, entityId, details, nowIso());
  }

  // -- Orders -----------------------------------------------------------------

  function requireBuyer(draft: LocalState, id: string | null | undefined) {
    const buyer = draft.buyers.find((item) => item.id === id);
    if (!buyer) throw new BusinessError('Select a valid customer.', 'VALIDATION');
    return buyer;
  }

  function requireSupplier(draft: LocalState, id: string | null | undefined) {
    const supplier = draft.suppliers.find((item) => item.id === id);
    if (!supplier) throw new BusinessError('Select a valid supplier.', 'VALIDATION');
    return supplier;
  }

  function recordOrderEvent(
    draft: LocalState,
    orderKind: 'sales_order' | 'purchase_order',
    orderId: string,
    action: string,
    fromStatus: string | null,
    toStatus: string | null,
    note: string | null,
  ): void {
    draft.orderEvents.push({
      id: newId(),
      orderKind,
      orderId,
      action,
      fromStatus,
      toStatus,
      note,
      createdAt: nowIso(),
    });
  }

  function orderHistory(
    draft: LocalState,
    orderKind: 'sales_order' | 'purchase_order',
    orderId: string,
  ) {
    return draft.orderEvents
      .filter((event) => event.orderKind === orderKind && event.orderId === orderId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((event) => ({
        id: event.id,
        action: event.action,
        fromStatus: event.fromStatus,
        toStatus: event.toStatus,
        note: event.note,
        createdAt: event.createdAt,
      }));
  }

  /** The company new documents belong to when the form does not choose one. */
  function defaultCompanyId(draft: LocalState): string | null {
    return draft.companies.find((company) => company.isDefault)?.id ?? draft.companies[0]?.id ?? null;
  }

  function salesOrderSummary(draft: LocalState, order: LocalSalesOrder): SalesOrderSummary {
    const lines = draft.salesOrderLines.filter((line) => line.orderId === order.id);
    const buyer = draft.buyers.find((item) => item.id === order.buyerId);
    const warehouse = draft.warehouses.find((item) => item.id === order.sourceWarehouseId);
    const transaction = draft.transactions.find((item) => item.id === order.transactionId);
    const totalQuantity = lines.reduce((sum, line) => sum + line.quantity, 0);
    const dispatchedQuantity = lines.reduce((sum, line) => sum + line.processedQuantity, 0);

    return {
      id: order.id,
      reference: order.reference,
      buyerId: order.buyerId,
      buyerName: buyer?.name ?? 'Unknown customer',
      orderDate: order.orderDate,
      expectedDispatchDate: order.expectedDispatchDate,
      sourceWarehouseId: order.sourceWarehouseId,
      sourceWarehouseCode: warehouse?.code ?? null,
      status: order.status,
      lineCount: lines.length,
      totalQuantity,
      dispatchedQuantity,
      outstandingQuantity: totalQuantity - dispatchedQuantity,
      companyId: order.companyId,
      companyName: draft.companies.find((item) => item.id === order.companyId)?.name ?? null,
      transactionId: order.transactionId,
      transactionReference: transaction?.reference ?? null,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
    };
  }

  function purchaseOrderSummary(
    draft: LocalState,
    order: LocalPurchaseOrder,
  ): PurchaseOrderSummary {
    const lines = draft.purchaseOrderLines.filter((line) => line.orderId === order.id);
    const supplier = draft.suppliers.find((item) => item.id === order.supplierId);
    const warehouse = draft.warehouses.find((item) => item.id === order.destinationWarehouseId);
    const transaction = draft.transactions.find((item) => item.id === order.transactionId);
    const totalQuantity = lines.reduce((sum, line) => sum + line.quantity, 0);
    const receivedQuantity = lines.reduce((sum, line) => sum + line.processedQuantity, 0);

    return {
      id: order.id,
      reference: order.reference,
      supplierId: order.supplierId,
      supplierName: supplier?.name ?? 'Unknown supplier',
      orderDate: order.orderDate,
      expectedDeliveryDate: order.expectedDeliveryDate,
      destinationWarehouseId: order.destinationWarehouseId,
      destinationWarehouseCode: warehouse?.code ?? null,
      status: order.status,
      lineCount: lines.length,
      totalQuantity,
      receivedQuantity,
      outstandingQuantity: totalQuantity - receivedQuantity,
      companyId: order.companyId,
      companyName: draft.companies.find((item) => item.id === order.companyId)?.name ?? null,
      parentOrderId: order.parentOrderId,
      parentReference:
        draft.purchaseOrders.find((item) => item.id === order.parentOrderId)?.reference ?? null,
      transactionId: order.transactionId,
      transactionReference: transaction?.reference ?? null,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
    };
  }

  function orderLineViews(draft: LocalState, lines: LocalOrderLine[]) {
    return lines
      .map((line) => {
        const product = draft.products.find((item) => item.id === line.productId);
        return {
          id: line.id,
          productId: line.productId,
          productCode: product?.code ?? '—',
          description: product?.descriptionEnglish ?? 'Unknown product',
          unit: product?.unit ?? 'PCS',
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          processedQuantity: line.processedQuantity,
          outstandingQuantity: line.quantity - line.processedQuantity,
        };
      })
      .sort((a, b) => a.productCode.localeCompare(b.productCode));
  }

  function salesOrderDetail(draft: LocalState, order: LocalSalesOrder): SalesOrderDetail {
    return {
      ...salesOrderSummary(draft, order),
      customerReference: order.customerReference,
      terms: order.terms,
      deliveryDetails: order.deliveryDetails,
      notes: order.notes,
      lines: orderLineViews(
        draft,
        draft.salesOrderLines.filter((line) => line.orderId === order.id),
      ),
      history: orderHistory(draft, 'sales_order', order.id),
    };
  }

  function purchaseOrderDetail(
    draft: LocalState,
    order: LocalPurchaseOrder,
  ): PurchaseOrderDetail {
    return {
      ...purchaseOrderSummary(draft, order),
      terms: order.terms,
      notes: order.notes,
      lines: orderLineViews(
        draft,
        draft.purchaseOrderLines.filter((line) => line.orderId === order.id),
      ),
      history: orderHistory(draft, 'purchase_order', order.id),
      receipts: draft.purchaseReceipts
        .filter((receipt) => receipt.orderId === order.id)
        .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt))
        .map((receipt) => {
          const lines = draft.purchaseReceiptLines.filter((line) => line.receiptId === receipt.id);
          return {
            id: receipt.id,
            invoiceNumber: receipt.invoiceNumber,
            invoiceDate: receipt.invoiceDate,
            receivedAt: receipt.receivedAt,
            note: receipt.note,
            totalQuantity: lines.reduce((sum, line) => sum + line.quantity, 0),
            lines: lines.map((line) => ({
              productId: line.productId,
              productCode: draft.products.find((item) => item.id === line.productId)?.code ?? '—',
              quantity: line.quantity,
            })),
          };
        }),
    };
  }

  function replaceOrderLines(
    draft: LocalState,
    collection: 'sales' | 'purchase',
    orderId: string,
    items: { productId: string; quantity: number; unitPrice?: number | null }[],
  ): void {
    requireProducts(
      draft,
      items.map((item) => item.productId),
    );

    const lines: LocalOrderLine[] = items.map((item) => ({
      id: newId(),
      orderId,
      productId: item.productId,
      quantity: item.quantity,
      unitPrice: item.unitPrice ?? null,
      processedQuantity: 0,
    }));

    if (collection === 'sales') {
      draft.salesOrderLines = draft.salesOrderLines.filter((line) => line.orderId !== orderId).concat(lines);
    } else {
      draft.purchaseOrderLines = draft.purchaseOrderLines
        .filter((line) => line.orderId !== orderId)
        .concat(lines);
    }
  }

  function insertTransaction(
    draft: LocalState,
    input: TransactionInput,
    status: LocalTransaction['status'],
    now: string,
  ): LocalTransaction {
    const id = newId();
    const transaction: LocalTransaction = {
      id,
      reference: nextReference(draft, input.type, input.transactionDate),
      type: input.type,
      companyId: input.companyId ?? defaultCompanyId(draft),
      status,
      transactionDate: input.transactionDate,
      supplierId: input.supplierId ?? null,
      buyerId: input.buyerId ?? null,
      sourceWarehouseId: input.sourceWarehouseId ?? null,
      destinationWarehouseId: input.destinationWarehouseId ?? null,
      notes: input.notes?.trim() || null,
      isDemo: false,
      createdAt: now,
      updatedAt: now,
    };

    draft.transactions.push(transaction);

    input.items.forEach((item) => {
      draft.transactionItems.push({
        id: newId(),
        transactionId: id,
        productId: item.productId,
        quantity: item.quantity,
      });
    });

    audit(draft, 'transaction.created', 'transaction', id, {
      reference: transaction.reference,
      type: transaction.type,
      status,
    });

    return transaction;
  }

  function applyAdjustment(
    draft: LocalState,
    balances: Balances,
    input: AdjustmentInput,
  ): TransactionDetail {
    const warehouse = requireActiveWarehouse(draft, input.warehouseId);
    requireProducts(
      draft,
      input.items.map((item) => item.productId),
    );

    const transaction = insertTransaction(
      draft,
      {
        type: 'adjustment',
        transactionDate: input.transactionDate,
        supplierId: null,
        buyerId: null,
        sourceWarehouseId: null,
        destinationWarehouseId: warehouse.id,
        notes: input.notes,
        items: input.items,
      },
      'completed',
      nowIso(),
    );

    input.items.forEach((item) => {
      appendMovement(
        draft,
        {
          id: newId(),
          productId: item.productId,
          warehouseId: warehouse.id,
          movementType: 'adjustment',
          quantityDelta: item.quantity,
          transactionId: transaction.id,
          note: input.notes,
          createdAt: nowIso(),
        },
        balances,
      );
    });

    audit(draft, 'adjustment.applied', 'transaction', transaction.id, {
      reference: transaction.reference,
    });

    return transactionDetailAfter(draft, transaction);
  }

  function computeDemoSummary(draft: LocalState): DemoDataSummary {
    const demoProducts = new Set(
      draft.products.filter((product) => product.isDemo).map((product) => product.id),
    );
    const demoTransactions = new Set(
      draft.transactions.filter((tx) => tx.isDemo).map((tx) => tx.id),
    );
    const demoSuppliers = new Set(
      draft.suppliers.filter((supplier) => supplier.isDemo).map((supplier) => supplier.id),
    );
    const demoBuyers = new Set(
      draft.buyers.filter((buyer) => buyer.isDemo).map((buyer) => buyer.id),
    );

    const blockers: string[] = [];

    const userItemsOnDemoProducts = draft.transactionItems.filter((item) => {
      const tx = draft.transactions.find((row) => row.id === item.transactionId);
      return tx && !tx.isDemo && demoProducts.has(item.productId);
    });
    if (userItemsOnDemoProducts.length > 0) {
      blockers.push(
        `${userItemsOnDemoProducts.length} line(s) in your own transactions use demo products. Remove or correct those transactions first.`,
      );
    }

    const userTxOnDemoParty = draft.transactions.filter(
      (tx) =>
        !tx.isDemo &&
        ((tx.supplierId && demoSuppliers.has(tx.supplierId)) ||
          (tx.buyerId && demoBuyers.has(tx.buyerId))),
    );
    if (userTxOnDemoParty.length > 0) {
      blockers.push(
        `${userTxOnDemoParty.length} of your transactions use a demo supplier or buyer. Remove or correct those transactions first.`,
      );
    }

    const userDocsOnDemoTx = draft.documents.filter(
      (document) => !document.isDemo && demoTransactions.has(document.transactionId as string),
    );
    if (userDocsOnDemoTx.length > 0) {
      blockers.push(
        `${userDocsOnDemoTx.length} document(s) you uploaded are attached to demo transactions. Move or delete them first.`,
      );
    }

    return {
      products: demoProducts.size,
      suppliers: demoSuppliers.size,
      buyers: demoBuyers.size,
      transactions: demoTransactions.size,
      movements: draft.movements.filter((movement) => demoTransactions.has(movement.transactionId))
        .length,
      documents: draft.documents.filter((document) => document.isDemo).length,
      blockers,
      details: {
        products: draft.products
          .filter((product) => demoProducts.has(product.id))
          .map((product) => ({
            id: product.id,
            label: `${product.code} — ${product.descriptionEnglish}`,
          })),
        suppliers: draft.suppliers
          .filter((supplier) => demoSuppliers.has(supplier.id))
          .map((supplier) => ({ id: supplier.id, label: supplier.name })),
        buyers: draft.buyers
          .filter((buyer) => demoBuyers.has(buyer.id))
          .map((buyer) => ({ id: buyer.id, label: buyer.name })),
        transactions: draft.transactions
          .filter((transaction) => demoTransactions.has(transaction.id))
          .map((transaction) => ({
            id: transaction.id,
            label: `${transaction.reference} — ${transaction.type}`,
          })),
        documents: draft.documents
          .filter((document) => document.isDemo)
          .map((document) => ({ id: document.id, label: document.fileName })),
      },
    };
  }

  function saveProductInDraft(
    draft: LocalState,
    balances: Balances,
    parsed: z.output<typeof productSchema>,
    id?: UUID,
  ): ProductRecord {
    const code = normalizeCode(parsed.code);
    const now = nowIso();

    const codeConflict = draft.products.find(
      (product) => product.id !== id && normalizeCode(product.code) === code,
    );
    if (codeConflict) {
      throw new BusinessError(
        `Product code ${code} is already used by ${codeConflict.code}.`,
        'DUPLICATE_CODE',
      );
    }

    // Identifier conflicts must be reported before anything is written.
    const seenIdentifierValues = new Set<string>();
    parsed.identifiers.forEach((identifier) => {
      const type = draft.identifierTypes.find((item) => item.key === identifier.typeKey);
      if (!type) {
        throw new BusinessError(`Unknown identifier type: ${identifier.typeKey}`, 'VALIDATION');
      }

      const normalized = normalizeCode(identifier.value);
      if (!normalized) return;

      const localKey = `${identifier.typeKey}:${normalized}`;
      if (seenIdentifierValues.has(localKey)) {
        throw new BusinessError(
          `${type.label} "${identifier.value}" is listed twice on this product.`,
          'DUPLICATE_IDENTIFIER',
        );
      }
      seenIdentifierValues.add(localKey);

      const conflict = draft.productIdentifiers.find(
        (existing) =>
          existing.productId !== id &&
          existing.typeKey === identifier.typeKey &&
          normalizeCode(existing.value) === normalized,
      );
      if (conflict) {
        const conflictingProduct = draft.products.find((p) => p.id === conflict.productId);
        throw new BusinessError(
          `${type.label} "${identifier.value}" is already assigned to product ${
            conflictingProduct?.code ?? ''
          }. Each identifier value can belong to one product only.`,
          'DUPLICATE_IDENTIFIER',
        );
      }
    });

    const seenSuppliers = new Set<string>();
    let preferredCount = 0;
    parsed.suppliers.forEach((link) => {
      if (!draft.suppliers.some((supplier) => supplier.id === link.supplierId)) {
        throw new BusinessError('One of the selected suppliers no longer exists.', 'VALIDATION');
      }
      if (seenSuppliers.has(link.supplierId)) {
        throw new BusinessError('The same supplier is listed twice on this product.', 'VALIDATION');
      }
      seenSuppliers.add(link.supplierId);
      if (link.isPreferred) preferredCount += 1;

      const normalizedPart = normalizeCode(link.supplierPartNo);
      const supplierConflict = draft.productSuppliers.find(
        (existing) =>
          existing.productId !== id &&
          existing.supplierId === link.supplierId &&
          normalizeCode(existing.supplierPartNo) === normalizedPart,
      );
      if (supplierConflict) {
        const conflictingProduct = draft.products.find(
          (p) => p.id === supplierConflict.productId,
        );
        throw new BusinessError(
          `Supplier code "${link.supplierPartNo}" is already used by this supplier for product ${
            conflictingProduct?.code ?? ''
          }.`,
          'DUPLICATE_SUPPLIER_CODE',
        );
      }
    });

    if (preferredCount > 1) {
      throw new BusinessError('Only one supplier can be marked preferred.', 'VALIDATION');
    }

    const productId = id ?? newId();

    if (id) {
      const existing = draft.products.find((product) => product.id === id);
      if (!existing) throw new BusinessError('Product not found.', 'NOT_FOUND');
      Object.assign(existing, {
        code,
        descriptionEnglish: parsed.descriptionEnglish.trim(),
        descriptionSpanish: parsed.descriptionSpanish ?? null,
        descriptionFrench: parsed.descriptionFrench ?? null,
        applicationBrand: parsed.applicationBrand ?? null,
        applicationModel: parsed.applicationModel ?? null,
        remarks: parsed.remarks ?? null,
        photoUrl: parsed.photoUrl ?? null,
        category: parsed.category ?? null,
        unit: parsed.unit,
        brand: parsed.brand ?? null,
        vendor: parsed.vendor ?? null,
        lowStockThreshold: parsed.lowStockThreshold,
        lengthValue: parsed.lengthValue ?? null,
        breadthValue: parsed.breadthValue ?? null,
        heightValue: parsed.heightValue ?? null,
        dimensionUnit: parsed.dimensionUnit ?? 'cm',
        weightValue: parsed.weightValue ?? null,
        weightUnit: parsed.weightUnit ?? 'kg',
        updatedAt: now,
      });
    } else {
      draft.products.push({
        id: productId,
        code,
        descriptionEnglish: parsed.descriptionEnglish.trim(),
        descriptionSpanish: parsed.descriptionSpanish ?? null,
        descriptionFrench: parsed.descriptionFrench ?? null,
        applicationBrand: parsed.applicationBrand ?? null,
        applicationModel: parsed.applicationModel ?? null,
        remarks: parsed.remarks ?? null,
        photoUrl: parsed.photoUrl ?? null,
        category: parsed.category ?? null,
        unit: parsed.unit,
        brand: parsed.brand ?? null,
        vendor: parsed.vendor ?? null,
        lowStockThreshold: parsed.lowStockThreshold,
        lengthValue: parsed.lengthValue ?? null,
        breadthValue: parsed.breadthValue ?? null,
        heightValue: parsed.heightValue ?? null,
        dimensionUnit: parsed.dimensionUnit ?? 'cm',
        weightValue: parsed.weightValue ?? null,
        weightUnit: parsed.weightUnit ?? 'kg',
        isActive: true,
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      });
    }

    // Replace the child sets as a whole; the clone makes this atomic.
    draft.productIdentifiers = draft.productIdentifiers.filter(
      (identifier) => identifier.productId !== productId,
    );
    parsed.identifiers
      .filter((identifier) => normalizeCode(identifier.value).length > 0)
      .forEach((identifier) => {
        draft.productIdentifiers.push({
          id: newId(),
          productId,
          typeKey: identifier.typeKey,
          value: identifier.value.trim(),
        });
      });

    draft.productSuppliers = draft.productSuppliers.filter(
      (link) => link.productId !== productId,
    );
    parsed.suppliers.forEach((link) => {
      draft.productSuppliers.push({
        id: newId(),
        productId,
        supplierId: link.supplierId,
        supplierPartNo: link.supplierPartNo.trim(),
        isPreferred: Boolean(link.isPreferred),
      });
    });

    // Images are replaced as a set when the caller supplies them. Exactly one
    // image becomes master; the product's photoUrl mirrors it so every screen
    // that already renders photoUrl keeps showing the chosen master.
    const product = draft.products.find((item) => item.id === productId)!;
    if (parsed.images !== undefined) {
      draft.productImages = draft.productImages.filter((image) => image.productId !== productId);
      const urls = parsed.images.map((image) => image.url);
      const requestedMaster = parsed.images.findIndex((image) => image.isMaster);
      const masterIndex = requestedMaster >= 0 ? requestedMaster : 0;
      parsed.images.forEach((image, index) => {
        draft.productImages.push({
          id: newId(),
          productId,
          url: image.url,
          isMaster: index === masterIndex,
          sortOrder: index,
          createdAt: now,
        });
      });
      product.photoUrl = urls[masterIndex] ?? product.photoUrl ?? null;
    } else if (product.photoUrl) {
      const existing = draft.productImages.filter((image) => image.productId === productId);
      if (existing.length === 0) {
        draft.productImages.push({
          id: newId(),
          productId,
          url: product.photoUrl,
          isMaster: true,
          sortOrder: 0,
          createdAt: now,
        });
      }
    }

    audit(draft, id ? 'product.updated' : 'product.created', 'product', productId, { code });

    return toProductRecord(draft, product, balances);
  }

  const adapter: DataAdapter = {
    mode: 'local',

    async init(): Promise<void> {
      // The project file wins when it exists. Otherwise the existing browser
      // state is promoted to the file, so data imported before this change is
      // kept without another upload.
      const remoteRaw = remote ? await remote.load() : null;
      const localRaw = storage.getItem(STATE_KEY);
      const raw = remoteRaw ?? localRaw;
      const fromFile = remoteRaw !== null;

      if (!raw) {
        const seeded = buildSeedState();
        await persist(seeded);
        state = seeded;
        return;
      }

      let parsed: LocalState;
      try {
        parsed = JSON.parse(raw) as LocalState;
      } catch {
        throw new BusinessError(
          fromFile
            ? 'data/local-state.json could not be read. Restore it from a backup, or reset the workspace from the error screen.'
            : 'The local demo data could not be read. Reset the demo data from the error screen to rebuild it.',
          'CORRUPT_STATE',
        );
      }

      let migrated = false;
      if (parsed.version === 1) {
        // v1 stored the same seeded rows without explicit demo markers. The
        // seed IDs are deterministic, so only those rows are marked; anything
        // created by the user keeps isDemo = false.
        const demo = demoSeedIds();
        parsed.products.forEach((product) => {
          product.vendor ??= null;
          product.isDemo = demo.productIds.has(product.id);
        });
        parsed.suppliers.forEach((supplier) => {
          supplier.isDemo = demo.supplierIds.has(supplier.id);
        });
        parsed.buyers.forEach((buyer) => {
          buyer.isDemo = demo.buyerIds.has(buyer.id);
        });
        parsed.transactions.forEach((transaction) => {
          transaction.isDemo = demo.transactionIds.has(transaction.id);
        });
        parsed.documents.forEach((document) => {
          document.isDemo = demo.documentIds.has(document.id);
        });
        parsed.version = STATE_VERSION;
        migrated = true;
      }

      if (parsed.version !== STATE_VERSION) {
        throw new BusinessError(
          'The local data uses an older schema. Reset the local workspace from the error screen.',
          'SCHEMA_MISMATCH',
        );
      }

      // Additive upgrades: existing workspaces keep every row and simply gain
      // the new empty tables (orders, images) and nullable product fields.
      if (!Array.isArray(parsed.productImages)) {
        parsed.productImages = [];
        migrated = true;
      }
      if (!Array.isArray(parsed.salesOrders)) {
        parsed.salesOrders = [];
        parsed.salesOrderLines = [];
        parsed.purchaseOrders = [];
        parsed.purchaseOrderLines = [];
        parsed.orderEvents = [];
        migrated = true;
      }

      // Companies, supplier receipts and order branches were added later. Old
      // workspaces gain empty tables and a default company, and keep every row.
      if (!Array.isArray(parsed.companies)) {
        parsed.companies = [];
        migrated = true;
      }
      if (!Array.isArray(parsed.purchaseReceipts)) {
        parsed.purchaseReceipts = [];
        parsed.purchaseReceiptLines = [];
        migrated = true;
      }

      if (parsed.companies.length === 0) {
        parsed.companies.push({
          id: newId(),
          name: 'Chadha INC',
          address: null,
          gstin: null,
          phone: null,
          email: null,
          website: null,
          logoUrl: null,
          isDefault: true,
          isDemo: false,
          createdAt: nowIso(),
          updatedAt: nowIso(),
        });
        migrated = true;
      }

      const defaultCompanyId = parsed.companies.find((company) => company.isDefault)?.id ?? parsed.companies[0].id;

      parsed.transactions.forEach((transaction) => {
        if (transaction.companyId === undefined) {
          transaction.companyId = defaultCompanyId;
          migrated = true;
        }
      });
      parsed.salesOrders.forEach((order) => {
        if (order.companyId === undefined) {
          order.companyId = defaultCompanyId;
          migrated = true;
        }
      });
      parsed.purchaseOrders.forEach((order) => {
        if (order.companyId === undefined) {
          order.companyId = defaultCompanyId;
          migrated = true;
        }
        if (order.parentOrderId === undefined) {
          order.parentOrderId = null;
          migrated = true;
        }
      });
      parsed.documents.forEach((document) => {
        if (document.orderId === undefined) {
          document.orderId = null;
          document.orderKind = null;
          migrated = true;
        }
      });

      parsed.products.forEach((product) => {
        if (product.category === undefined) {
          product.category = null;
          migrated = true;
        }
        if (product.lengthValue === undefined) {
          product.lengthValue = null;
          product.breadthValue = null;
          product.heightValue = null;
          product.dimensionUnit = 'cm';
          product.weightValue = null;
          product.weightUnit = 'kg';
          migrated = true;
        }

        // Promote a legacy single photo into the image table so the image
        // manager can show and re-order it without another upload.
        if (
          product.photoUrl &&
          !parsed.productImages.some((image) => image.productId === product.id)
        ) {
          parsed.productImages.push({
            id: `${product.id}-photo`,
            productId: product.id,
            url: product.photoUrl,
            isMaster: true,
            sortOrder: 0,
            createdAt: product.updatedAt,
          });
          migrated = true;
        }
      });

      if (!fromFile || migrated) {
        await persist(parsed);
      } else {
        try {
          storage.setItem(STATE_KEY, raw);
        } catch {
          // The project file is already the durable copy.
        }
      }

      state = parsed;
    },

    async listCompanies(): Promise<Company[]> {
      return structuredClone(
        [...state.companies].sort((a, b) => a.name.localeCompare(b.name)),
      );
    },

    async saveCompany(input: CompanyInput, id?: UUID): Promise<Company> {
      const parsed = parseInput(companySchema, input);
      return mutate((draft) => {
        const existing = id ? draft.companies.find((item) => item.id === id) : undefined;
        if (id && !existing) throw new BusinessError('Company not found.', 'NOT_FOUND');
        const now = nowIso();
        const company: LocalCompany = existing
          ? {
              ...existing,
              name: parsed.name,
              address: parsed.address ?? null,
              gstin: parsed.gstin ?? null,
              phone: parsed.phone ?? null,
              email: parsed.email ?? null,
              website: parsed.website ?? null,
              logoUrl: parsed.logoUrl ?? existing.logoUrl,
              isDefault: parsed.isDefault ?? existing.isDefault,
              updatedAt: now,
            }
          : {
              id: newId(),
              name: parsed.name,
              address: parsed.address ?? null,
              gstin: parsed.gstin ?? null,
              phone: parsed.phone ?? null,
              email: parsed.email ?? null,
              website: parsed.website ?? null,
              logoUrl: parsed.logoUrl ?? null,
              isDefault: parsed.isDefault ?? draft.companies.length === 0,
              isDemo: false,
              createdAt: now,
              updatedAt: now,
            };

        // Only one company can be the default.
        if (company.isDefault) {
          draft.companies.forEach((item) => {
            item.isDefault = item.id === company.id;
          });
        }

        if (existing) {
          draft.companies = draft.companies.map((item) => (item.id === company.id ? company : item));
        } else {
          draft.companies.push(company);
        }

        audit(draft, existing ? 'company.updated' : 'company.created', 'company', company.id, {
          name: company.name,
        });
        return structuredClone(company);
      });
    },

    async listWarehouses(): Promise<Warehouse[]> {
      return structuredClone(state.warehouses);
    },

    async listIdentifierTypes(): Promise<IdentifierType[]> {
      return structuredClone(
        [...state.identifierTypes].sort((a, b) => a.sortOrder - b.sortOrder),
      );
    },

    async listProducts(): Promise<ProductRecord[]> {
      const balances = deriveBalances(state);
      return [...state.products]
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((product) => toProductRecord(state, product, balances));
    },

    async getProduct(id: UUID): Promise<ProductRecord | null> {
      const product = state.products.find((item) => item.id === id);
      if (!product) return null;
      return toProductRecord(state, product, deriveBalances(state));
    },

    async saveProduct(input: ProductInput, id?: UUID): Promise<ProductRecord> {
      const parsed = parseInput(productSchema, input);
      return mutate((draft, balances) => saveProductInDraft(draft, balances, parsed, id));
    },
    async setProductActive(id: UUID, isActive: boolean): Promise<ProductRecord> {
      return mutate((draft, balances) => {
        const product = draft.products.find((item) => item.id === id);
        if (!product) throw new BusinessError('Product not found.', 'NOT_FOUND');
        product.isActive = isActive;
        product.updatedAt = nowIso();
        audit(draft, isActive ? 'product.restored' : 'product.archived', 'product', id, {
          code: product.code,
        });
        return toProductRecord(draft, product, balances);
      });
    },

    async importProducts(inputs: ProductInput[]): Promise<ProductRecord[]> {
      if (inputs.length === 0) return [];
      const parsedInputs = inputs.map((input) => parseInput(productSchema, input));

      // One mutate = one deep clone and one persistence write. If any row
      // conflicts, the whole batch is discarded.
      return mutate((draft, balances) => {
        const created: ProductRecord[] = [];
        parsedInputs.forEach((input, index) => {
          try {
            created.push(saveProductInDraft(draft, balances, input));
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            throw new BusinessError(
              `Import row ${index + 1} failed: ${message}`,
              'IMPORT_FAILED',
            );
          }
        });
        audit(draft, 'products.imported', 'product', null, { count: created.length });
        return created;
      });
    },

    // -- Sales orders --------------------------------------------------------

    async listSalesOrders(): Promise<SalesOrderSummary[]> {
      return structuredClone(
        state.salesOrders
          .map((order) => salesOrderSummary(state, order))
          .sort((a, b) =>
            a.orderDate === b.orderDate
              ? b.createdAt.localeCompare(a.createdAt)
              : b.orderDate.localeCompare(a.orderDate),
          ),
      );
    },

    async getSalesOrder(id: UUID): Promise<SalesOrderDetail | null> {
      const order = state.salesOrders.find((item) => item.id === id);
      return order ? structuredClone(salesOrderDetail(state, order)) : null;
    },

    async saveSalesOrder(input: SalesOrderInput, id?: UUID): Promise<SalesOrderDetail> {
      const parsed = parseInput(salesOrderSchema, input);

      return mutate((draft) => {
        requireBuyer(draft, parsed.buyerId);
        if (parsed.sourceWarehouseId) {
          requireActiveWarehouse(draft, parsed.sourceWarehouseId);
        }
        const now = nowIso();

        if (id) {
          const order = draft.salesOrders.find((item) => item.id === id);
          if (!order) throw new BusinessError('Sales order not found.', 'NOT_FOUND');
          if (order.status !== 'draft' && order.status !== 'pending_confirmation') {
            throw new BusinessError(
              'Only draft or pending sales orders can be edited. Cancel and re-create a confirmed order.',
              'INVALID_STATE',
            );
          }

          Object.assign(order, {
            buyerId: parsed.buyerId,
            companyId: parsed.companyId ?? order.companyId ?? defaultCompanyId(draft),
            orderDate: parsed.orderDate,
            expectedDispatchDate: parsed.expectedDispatchDate ?? null,
            sourceWarehouseId: parsed.sourceWarehouseId ?? null,
            customerReference: parsed.customerReference ?? null,
            terms: parsed.terms ?? null,
            deliveryDetails: parsed.deliveryDetails ?? null,
            notes: parsed.notes ?? null,
            updatedAt: now,
          });
          replaceOrderLines(draft, 'sales', order.id, parsed.items);
          recordOrderEvent(draft, 'sales_order', order.id, 'edited', order.status, order.status, null);
          return salesOrderDetail(draft, order);
        }

        const order: LocalSalesOrder = {
          id: newId(),
          reference: nextOrderReference(draft, 'sales_order', parsed.orderDate),
          buyerId: parsed.buyerId,
          companyId: parsed.companyId ?? defaultCompanyId(draft),
          orderDate: parsed.orderDate,
          expectedDispatchDate: parsed.expectedDispatchDate ?? null,
          sourceWarehouseId: parsed.sourceWarehouseId ?? null,
          customerReference: parsed.customerReference ?? null,
          terms: parsed.terms ?? null,
          deliveryDetails: parsed.deliveryDetails ?? null,
          notes: parsed.notes ?? null,
          status: 'draft',
          transactionId: null,
          createdAt: now,
          updatedAt: now,
        };

        draft.salesOrders.push(order);
        replaceOrderLines(draft, 'sales', order.id, parsed.items);
        recordOrderEvent(draft, 'sales_order', order.id, 'created', null, 'draft', null);
        audit(draft, 'sales_order.created', 'sales_order', order.id, { reference: order.reference });
        return salesOrderDetail(draft, order);
      });
    },

    async submitSalesOrder(id: UUID): Promise<SalesOrderDetail> {
      return mutate((draft) => {
        const order = draft.salesOrders.find((item) => item.id === id);
        if (!order) throw new BusinessError('Sales order not found.', 'NOT_FOUND');
        if (order.status !== 'draft') {
          throw new BusinessError('Only a draft sales order can be sent for confirmation.', 'INVALID_STATE');
        }
        const previous = order.status;
        order.status = 'pending_confirmation';
        order.updatedAt = nowIso();
        recordOrderEvent(draft, 'sales_order', id, 'submitted', previous, order.status, null);
        return salesOrderDetail(draft, order);
      });
    },

    async confirmSalesOrder(id: UUID): Promise<SalesOrderDetail> {
      return mutate((draft) => {
        const order = draft.salesOrders.find((item) => item.id === id);
        if (!order) throw new BusinessError('Sales order not found.', 'NOT_FOUND');
        if (order.status !== 'draft' && order.status !== 'pending_confirmation') {
          throw new BusinessError(
            `Sales order ${order.reference} is already ${order.status}; it cannot be confirmed again.`,
            'INVALID_STATE',
          );
        }
        if (order.transactionId) {
          throw new BusinessError('This sales order is already linked to a transaction.', 'INVALID_STATE');
        }

        requireBuyer(draft, order.buyerId);
        if (!order.sourceWarehouseId) {
          throw new BusinessError('Choose a dispatch warehouse before confirming the order.', 'VALIDATION');
        }
        requireActiveWarehouse(draft, order.sourceWarehouseId);

        const lines = draft.salesOrderLines.filter((line) => line.orderId === order.id);
        if (lines.length === 0) {
          throw new BusinessError('This sales order has no product lines.', 'INVALID_STATE');
        }

        const previous = order.status;
        const now = nowIso();

        // Confirmation creates the outgoing record in Transactions but must not
        // move stock: the transaction stays a draft until a dispatch is posted.
        const transaction = insertTransaction(
          draft,
          {
            type: 'sale',
            transactionDate: order.orderDate,
            buyerId: order.buyerId,
            sourceWarehouseId: order.sourceWarehouseId,
            notes: `Sales order ${order.reference}`,
            items: lines.map((line) => ({ productId: line.productId, quantity: line.quantity })),
          },
          'draft',
          now,
        );

        order.transactionId = transaction.id;
        order.status = 'confirmed';
        order.updatedAt = now;

        recordOrderEvent(
          draft,
          'sales_order',
          order.id,
          'confirmed',
          previous,
          order.status,
          `Linked transaction ${transaction.reference}`,
        );
        audit(draft, 'sales_order.confirmed', 'sales_order', order.id, {
          reference: order.reference,
          transaction: transaction.reference,
        });
        return salesOrderDetail(draft, order);
      });
    },

    async cancelSalesOrder(id: UUID): Promise<SalesOrderDetail> {
      return mutate((draft) => {
        const order = draft.salesOrders.find((item) => item.id === id);
        if (!order) throw new BusinessError('Sales order not found.', 'NOT_FOUND');
        if (order.status === 'completed' || order.status === 'cancelled') {
          throw new BusinessError(`Sales order ${order.reference} is already ${order.status}.`, 'INVALID_STATE');
        }

        const lines = draft.salesOrderLines.filter((line) => line.orderId === order.id);
        if (lines.some((line) => line.processedQuantity > 0)) {
          throw new BusinessError(
            'Goods have already been dispatched against this order, so it cannot be cancelled.',
            'INVALID_STATE',
          );
        }

        const previous = order.status;
        const now = nowIso();
        if (order.transactionId) {
          const transaction = draft.transactions.find((item) => item.id === order.transactionId);
          const hasMovements = draft.movements.some(
            (movement) => movement.transactionId === order.transactionId,
          );
          if (transaction && hasMovements) {
            throw new BusinessError(
              'The linked transaction already moved stock and cannot be cancelled.',
              'INVALID_STATE',
            );
          }
          if (transaction && transaction.status !== 'cancelled') {
            transaction.status = 'cancelled';
            transaction.updatedAt = now;
          }
        }

        order.status = 'cancelled';
        order.updatedAt = now;
        recordOrderEvent(draft, 'sales_order', id, 'cancelled', previous, order.status, null);
        audit(draft, 'sales_order.cancelled', 'sales_order', id, { reference: order.reference });
        return salesOrderDetail(draft, order);
      });
    },

    async dispatchSalesOrder(id: UUID, input: OrderMovementInput): Promise<SalesOrderDetail> {
      const parsed = parseInput(orderMovementSchema, input);

      return mutate((draft, balances) => {
        const order = draft.salesOrders.find((item) => item.id === id);
        if (!order) throw new BusinessError('Sales order not found.', 'NOT_FOUND');
        if (order.status !== 'confirmed' && order.status !== 'partially_dispatched') {
          throw new BusinessError(
            'Confirm the sales order before recording a dispatch.',
            'INVALID_STATE',
          );
        }
        if (!order.transactionId) {
          throw new BusinessError('This sales order has no linked transaction.', 'INVALID_STATE');
        }

        const transaction = requireTransaction(draft, order.transactionId);
        if (!transaction.sourceWarehouseId) {
          throw new BusinessError('The linked transaction has no dispatch warehouse.', 'INVALID_STATE');
        }
        const warehouse = requireActiveWarehouse(draft, transaction.sourceWarehouseId);
        const lines = draft.salesOrderLines.filter((line) => line.orderId === order.id);
        const now = nowIso();

        // Validate every line before any movement is appended, so a bad line
        // leaves stock and quantities untouched.
        parsed.items.forEach((item) => {
          const line = lines.find((entry) => entry.productId === item.productId);
          if (!line) {
            throw new BusinessError('That product is not on this sales order.', 'VALIDATION');
          }
          const outstanding = line.quantity - line.processedQuantity;
          if (item.quantity > outstanding) {
            const product = draft.products.find((entry) => entry.id === item.productId);
            throw new BusinessError(
              `Only ${outstanding} ${product?.unit ?? 'units'} of ${product?.code ?? 'that product'} remain to dispatch.`,
              'INVALID_QUANTITY',
            );
          }
        });

        parsed.items.forEach((item) => {
          const line = lines.find((entry) => entry.productId === item.productId)!;
          appendMovement(
            draft,
            {
              id: newId(),
              productId: item.productId,
              warehouseId: warehouse.id,
              movementType: 'issue',
              quantityDelta: -item.quantity,
              transactionId: transaction.id,
              note: `Dispatch against ${order.reference}`,
              createdAt: now,
            },
            balances,
          );
          line.processedQuantity += item.quantity;
        });

        const total = lines.reduce((sum, line) => sum + line.quantity, 0);
        const processed = lines.reduce((sum, line) => sum + line.processedQuantity, 0);
        const previous = order.status;
        order.status = processed >= total ? 'completed' : 'partially_dispatched';
        transaction.status = order.status === 'completed' ? 'dispatched' : 'partially_dispatched';
        transaction.updatedAt = now;
        order.updatedAt = now;

        const moved = parsed.items.reduce((sum, item) => sum + item.quantity, 0);
        recordOrderEvent(
          draft,
          'sales_order',
          order.id,
          'dispatched',
          previous,
          order.status,
          `${moved} unit${moved === 1 ? '' : 's'} left ${warehouse.code}`,
        );
        audit(draft, 'sales_order.dispatched', 'sales_order', order.id, {
          reference: order.reference,
          quantity: moved,
          warehouse: warehouse.code,
        });
        return salesOrderDetail(draft, order);
      });
    },

    // -- Purchase orders -----------------------------------------------------

    async listPurchaseOrders(): Promise<PurchaseOrderSummary[]> {
      return structuredClone(
        state.purchaseOrders
          .map((order) => purchaseOrderSummary(state, order))
          .sort((a, b) =>
            a.orderDate === b.orderDate
              ? b.createdAt.localeCompare(a.createdAt)
              : b.orderDate.localeCompare(a.orderDate),
          ),
      );
    },

    async getPurchaseOrder(id: UUID): Promise<PurchaseOrderDetail | null> {
      const order = state.purchaseOrders.find((item) => item.id === id);
      return order ? structuredClone(purchaseOrderDetail(state, order)) : null;
    },

    async savePurchaseOrder(input: PurchaseOrderInput, id?: UUID): Promise<PurchaseOrderDetail> {
      const parsed = parseInput(purchaseOrderSchema, input);

      return mutate((draft) => {
        requireSupplier(draft, parsed.supplierId);
        if (parsed.destinationWarehouseId) {
          requireActiveWarehouse(draft, parsed.destinationWarehouseId);
        }
        const now = nowIso();

        if (id) {
          const order = draft.purchaseOrders.find((item) => item.id === id);
          if (!order) throw new BusinessError('Purchase order not found.', 'NOT_FOUND');
          if (order.status !== 'draft' && order.status !== 'pending_confirmation') {
            throw new BusinessError(
              'Only draft or pending purchase orders can be edited. Cancel and re-create a placed order.',
              'INVALID_STATE',
            );
          }

          Object.assign(order, {
            supplierId: parsed.supplierId,
            companyId: parsed.companyId ?? order.companyId ?? defaultCompanyId(draft),
            orderDate: parsed.orderDate,
            expectedDeliveryDate: parsed.expectedDeliveryDate ?? null,
            destinationWarehouseId: parsed.destinationWarehouseId ?? null,
            terms: parsed.terms ?? null,
            notes: parsed.notes ?? null,
            updatedAt: now,
          });
          replaceOrderLines(draft, 'purchase', order.id, parsed.items);
          recordOrderEvent(draft, 'purchase_order', order.id, 'edited', order.status, order.status, null);
          return purchaseOrderDetail(draft, order);
        }

        const order: LocalPurchaseOrder = {
          id: newId(),
          reference: nextOrderReference(draft, 'purchase_order', parsed.orderDate),
          supplierId: parsed.supplierId,
          companyId: parsed.companyId ?? defaultCompanyId(draft),
          parentOrderId: null,
          orderDate: parsed.orderDate,
          expectedDeliveryDate: parsed.expectedDeliveryDate ?? null,
          destinationWarehouseId: parsed.destinationWarehouseId ?? null,
          terms: parsed.terms ?? null,
          notes: parsed.notes ?? null,
          status: 'draft',
          transactionId: null,
          createdAt: now,
          updatedAt: now,
        };

        draft.purchaseOrders.push(order);
        replaceOrderLines(draft, 'purchase', order.id, parsed.items);
        recordOrderEvent(draft, 'purchase_order', order.id, 'created', null, 'draft', null);
        audit(draft, 'purchase_order.created', 'purchase_order', order.id, {
          reference: order.reference,
        });
        return purchaseOrderDetail(draft, order);
      });
    },

    async branchPurchaseOrder(
      id: UUID,
      input: {
        items: { productId: UUID; quantity: number }[];
        orderDate?: string;
        expectedDeliveryDate?: string | null;
        notes?: string | null;
      },
    ): Promise<PurchaseOrderDetail> {
      return mutate((draft) => {
        const parent = draft.purchaseOrders.find((item) => item.id === id);
        if (!parent) throw new BusinessError('Purchase order not found.', 'NOT_FOUND');
        if (parent.status === 'cancelled' || parent.status === 'received') {
          throw new BusinessError(
            'This order has nothing left to move to a new order.',
            'INVALID_STATE',
          );
        }
        if (input.items.length === 0) {
          throw new BusinessError('Choose at least one line to move.', 'VALIDATION');
        }

        const lines = draft.purchaseOrderLines.filter((line) => line.orderId === parent.id);
        const moves = input.items.map((item) => {
          const line = lines.find((entry) => entry.productId === item.productId);
          if (!line) {
            throw new BusinessError('That product is not on this purchase order.', 'VALIDATION');
          }
          const outstanding = line.quantity - line.processedQuantity;
          if (!Number.isInteger(item.quantity) || item.quantity < 1) {
            throw new BusinessError('Enter a whole quantity of at least 1.', 'VALIDATION');
          }
          if (item.quantity > outstanding) {
            throw new BusinessError(
              `Only ${outstanding} units are still outstanding on that line.`,
              'INVALID_QUANTITY',
            );
          }
          return { line, quantity: item.quantity };
        });

        const now = nowIso();
        const child: LocalPurchaseOrder = {
          id: newId(),
          reference: nextOrderReference(draft, 'purchase_order', input.orderDate ?? parent.orderDate),
          supplierId: parent.supplierId,
          companyId: parent.companyId ?? defaultCompanyId(draft),
          parentOrderId: parent.id,
          orderDate: input.orderDate ?? parent.orderDate,
          expectedDeliveryDate: input.expectedDeliveryDate ?? parent.expectedDeliveryDate,
          destinationWarehouseId: parent.destinationWarehouseId,
          terms: parent.terms,
          notes: input.notes ?? `Branched from ${parent.reference}`,
          status: 'draft',
          transactionId: null,
          createdAt: now,
          updatedAt: now,
        };
        draft.purchaseOrders.push(child);

        moves.forEach(({ line, quantity }) => {
          draft.purchaseOrderLines.push({
            id: newId(),
            orderId: child.id,
            productId: line.productId,
            quantity,
            unitPrice: line.unitPrice,
            processedQuantity: 0,
          });
          // The parent gives the quantity up, so totals never double.
          line.quantity -= quantity;
        });

        draft.purchaseOrderLines = draft.purchaseOrderLines.filter(
          (line) => line.orderId !== parent.id || line.quantity > 0,
        );

        const remaining = draft.purchaseOrderLines.filter((line) => line.orderId === parent.id);
        if (remaining.length === 0) {
          parent.status = 'cancelled';
        } else if (parent.status === 'ordered' || parent.status === 'partially_received') {
          const total = remaining.reduce((sum, line) => sum + line.quantity, 0);
          const processed = remaining.reduce((sum, line) => sum + line.processedQuantity, 0);
          parent.status = processed >= total ? 'received' : 'partially_received';
        }
        parent.updatedAt = now;

        const moved = moves.reduce((sum, move) => sum + move.quantity, 0);
        recordOrderEvent(
          draft,
          'purchase_order',
          parent.id,
          'branched',
          null,
          parent.status,
          `Moved ${moved} units to ${child.reference}`,
        );
        recordOrderEvent(
          draft,
          'purchase_order',
          child.id,
          'created',
          null,
          'draft',
          `Branched from ${parent.reference}`,
        );
        audit(draft, 'purchase_order.branched', 'purchase_order', parent.id, {
          reference: parent.reference,
          child: child.reference,
          quantity: moved,
        });

        return purchaseOrderDetail(draft, child);
      });
    },

    async submitPurchaseOrder(id: UUID): Promise<PurchaseOrderDetail> {
      return mutate((draft) => {
        const order = draft.purchaseOrders.find((item) => item.id === id);
        if (!order) throw new BusinessError('Purchase order not found.', 'NOT_FOUND');
        if (order.status !== 'draft') {
          throw new BusinessError('Only a draft purchase order can be sent for confirmation.', 'INVALID_STATE');
        }
        const previous = order.status;
        order.status = 'pending_confirmation';
        order.updatedAt = nowIso();
        recordOrderEvent(draft, 'purchase_order', id, 'submitted', previous, order.status, null);
        return purchaseOrderDetail(draft, order);
      });
    },

    async placePurchaseOrder(id: UUID): Promise<PurchaseOrderDetail> {
      return mutate((draft) => {
        const order = draft.purchaseOrders.find((item) => item.id === id);
        if (!order) throw new BusinessError('Purchase order not found.', 'NOT_FOUND');
        if (order.status !== 'draft' && order.status !== 'pending_confirmation') {
          throw new BusinessError(
            `Purchase order ${order.reference} is already ${order.status}.`,
            'INVALID_STATE',
          );
        }
        if (order.transactionId) {
          throw new BusinessError('This purchase order is already linked to a transaction.', 'INVALID_STATE');
        }

        requireSupplier(draft, order.supplierId);
        if (!order.destinationWarehouseId) {
          throw new BusinessError('Choose the destination warehouse before placing the order.', 'VALIDATION');
        }
        requireActiveWarehouse(draft, order.destinationWarehouseId);

        const lines = draft.purchaseOrderLines.filter((line) => line.orderId === order.id);
        if (lines.length === 0) {
          throw new BusinessError('This purchase order has no product lines.', 'INVALID_STATE');
        }

        const previous = order.status;
        const now = nowIso();

        // Placing the order records the expected goods in Transactions; only a
        // receipt increases stock.
        const transaction = insertTransaction(
          draft,
          {
            type: 'purchase',
            transactionDate: order.orderDate,
            supplierId: order.supplierId,
            destinationWarehouseId: order.destinationWarehouseId,
            notes: `Purchase order ${order.reference}`,
            items: lines.map((line) => ({ productId: line.productId, quantity: line.quantity })),
          },
          'draft',
          now,
        );

        order.transactionId = transaction.id;
        order.status = 'ordered';
        order.updatedAt = now;
        recordOrderEvent(
          draft,
          'purchase_order',
          order.id,
          'ordered',
          previous,
          order.status,
          `Linked transaction ${transaction.reference}`,
        );
        audit(draft, 'purchase_order.placed', 'purchase_order', order.id, {
          reference: order.reference,
          transaction: transaction.reference,
        });
        return purchaseOrderDetail(draft, order);
      });
    },

    async cancelPurchaseOrder(id: UUID): Promise<PurchaseOrderDetail> {
      return mutate((draft) => {
        const order = draft.purchaseOrders.find((item) => item.id === id);
        if (!order) throw new BusinessError('Purchase order not found.', 'NOT_FOUND');
        if (order.status === 'received' || order.status === 'cancelled') {
          throw new BusinessError(`Purchase order ${order.reference} is already ${order.status}.`, 'INVALID_STATE');
        }

        const lines = draft.purchaseOrderLines.filter((line) => line.orderId === order.id);
        if (lines.some((line) => line.processedQuantity > 0)) {
          throw new BusinessError(
            'Goods have already been received against this order, so it cannot be cancelled.',
            'INVALID_STATE',
          );
        }

        const previous = order.status;
        const now = nowIso();
        if (order.transactionId) {
          const transaction = draft.transactions.find((item) => item.id === order.transactionId);
          const hasMovements = draft.movements.some(
            (movement) => movement.transactionId === order.transactionId,
          );
          if (transaction && hasMovements) {
            throw new BusinessError(
              'The linked transaction already moved stock and cannot be cancelled.',
              'INVALID_STATE',
            );
          }
          if (transaction && transaction.status !== 'cancelled') {
            transaction.status = 'cancelled';
            transaction.updatedAt = now;
          }
        }

        order.status = 'cancelled';
        order.updatedAt = now;
        recordOrderEvent(draft, 'purchase_order', id, 'cancelled', previous, order.status, null);
        audit(draft, 'purchase_order.cancelled', 'purchase_order', id, { reference: order.reference });
        return purchaseOrderDetail(draft, order);
      });
    },

    async receivePurchaseOrder(id: UUID, input: OrderMovementInput): Promise<PurchaseOrderDetail> {
      const parsed = parseInput(orderMovementSchema, input);

      return mutate((draft, balances) => {
        const order = draft.purchaseOrders.find((item) => item.id === id);
        if (!order) throw new BusinessError('Purchase order not found.', 'NOT_FOUND');
        if (order.status !== 'ordered' && order.status !== 'partially_received') {
          throw new BusinessError(
            'Place the purchase order before recording a goods receipt.',
            'INVALID_STATE',
          );
        }
        if (!order.transactionId) {
          throw new BusinessError('This purchase order has no linked transaction.', 'INVALID_STATE');
        }

        const transaction = requireTransaction(draft, order.transactionId);
        if (!transaction.destinationWarehouseId) {
          throw new BusinessError('The linked transaction has no receiving warehouse.', 'INVALID_STATE');
        }
        const warehouse = requireActiveWarehouse(draft, transaction.destinationWarehouseId);
        const lines = draft.purchaseOrderLines.filter((line) => line.orderId === order.id);
        const now = nowIso();

        parsed.items.forEach((item) => {
          const line = lines.find((entry) => entry.productId === item.productId);
          if (!line) {
            throw new BusinessError('That product is not on this purchase order.', 'VALIDATION');
          }
          const outstanding = line.quantity - line.processedQuantity;
          if (item.quantity > outstanding) {
            const product = draft.products.find((entry) => entry.id === item.productId);
            throw new BusinessError(
              `Only ${outstanding} ${product?.unit ?? 'units'} of ${product?.code ?? 'that product'} remain outstanding.`,
              'INVALID_QUANTITY',
            );
          }
        });

        parsed.items.forEach((item) => {
          const line = lines.find((entry) => entry.productId === item.productId)!;
          appendMovement(
            draft,
            {
              id: newId(),
              productId: item.productId,
              warehouseId: warehouse.id,
              movementType: 'receipt',
              quantityDelta: item.quantity,
              transactionId: transaction.id,
              note: `Goods received against ${order.reference}`,
              createdAt: now,
            },
            balances,
          );
          line.processedQuantity += item.quantity;
        });

        // Every delivery is recorded as a receipt so each supplier invoice stays
        // attached to its own rows, including deliveries with no invoice number.
        const receipt: LocalPurchaseReceipt = {
          id: newId(),
          orderId: order.id,
          invoiceNumber: parsed.invoiceNumber ?? null,
          invoiceDate: parsed.invoiceDate ?? null,
          receivedAt: now,
          note: parsed.note ?? null,
        };
        draft.purchaseReceipts.push(receipt);
        parsed.items.forEach((item) => {
          draft.purchaseReceiptLines.push({
            id: newId(),
            receiptId: receipt.id,
            orderId: order.id,
            productId: item.productId,
            quantity: item.quantity,
          });
        });

        const total = lines.reduce((sum, line) => sum + line.quantity, 0);
        const processed = lines.reduce((sum, line) => sum + line.processedQuantity, 0);
        const previous = order.status;
        order.status = processed >= total ? 'received' : 'partially_received';
        transaction.status = order.status === 'received' ? 'received' : 'partially_received';
        transaction.updatedAt = now;
        order.updatedAt = now;

        const moved = parsed.items.reduce((sum, item) => sum + item.quantity, 0);
        recordOrderEvent(
          draft,
          'purchase_order',
          order.id,
          'received',
          previous,
          order.status,
          `${moved} unit${moved === 1 ? '' : 's'} received into ${warehouse.code}`,
        );
        audit(draft, 'purchase_order.received', 'purchase_order', order.id, {
          reference: order.reference,
          quantity: moved,
          warehouse: warehouse.code,
        });
        return purchaseOrderDetail(draft, order);
      });
    },

    async getDemoSummary(): Promise<DemoDataSummary> {
      return structuredClone(computeDemoSummary(state));
    },

    async removeDemoData(): Promise<DemoRemovalResult> {
      return mutate((draft) => {
        const summary = computeDemoSummary(draft);
        if (summary.blockers.length > 0) {
          throw new BusinessError(
            `Demo data cannot be removed yet. ${summary.blockers.join(' ')}`,
            'DEMO_REMOVAL_BLOCKED',
          );
        }

        const demoProductIds = new Set(
          draft.products.filter((product) => product.isDemo).map((product) => product.id),
        );
        const demoTransactionIds = new Set(
          draft.transactions.filter((tx) => tx.isDemo).map((tx) => tx.id),
        );
        const demoSupplierIds = new Set(
          draft.suppliers.filter((supplier) => supplier.isDemo).map((supplier) => supplier.id),
        );
        const demoBuyerIds = new Set(
          draft.buyers.filter((buyer) => buyer.isDemo).map((buyer) => buyer.id),
        );
        const demoDocumentIds = new Set(
          draft.documents
            .filter(
              (document) =>
                document.isDemo ||
                demoTransactionIds.has(document.transactionId as string),
            )
            .map((document) => document.id),
        );

        const result: DemoRemovalResult = {
          products: demoProductIds.size,
          suppliers: demoSupplierIds.size,
          buyers: demoBuyerIds.size,
          transactions: demoTransactionIds.size,
          movements: draft.movements.filter((movement) =>
            demoTransactionIds.has(movement.transactionId),
          ).length,
          documents: demoDocumentIds.size,
        };

        draft.documents = draft.documents.filter(
          (document) => !demoDocumentIds.has(document.id),
        );
        draft.movements = draft.movements.filter(
          (movement) => !demoTransactionIds.has(movement.transactionId),
        );
        draft.transactionItems = draft.transactionItems.filter(
          (item) => !demoTransactionIds.has(item.transactionId),
        );
        draft.transactions = draft.transactions.filter(
          (transaction) => !demoTransactionIds.has(transaction.id),
        );
        draft.productIdentifiers = draft.productIdentifiers.filter(
          (identifier) => !demoProductIds.has(identifier.productId),
        );
        draft.productSuppliers = draft.productSuppliers.filter(
          (link) => !demoProductIds.has(link.productId),
        );
        draft.products = draft.products.filter((product) => !demoProductIds.has(product.id));
        draft.suppliers = draft.suppliers.filter((supplier) => !demoSupplierIds.has(supplier.id));
        draft.buyers = draft.buyers.filter((buyer) => !demoBuyerIds.has(buyer.id));

        const removedIds = new Set<string>([
          ...demoProductIds,
          ...demoTransactionIds,
          ...demoSupplierIds,
          ...demoBuyerIds,
          ...demoDocumentIds,
        ]);
        draft.auditLogs = draft.auditLogs.filter(
          (log) => !log.entityId || !removedIds.has(log.entityId),
        );

        audit(draft, 'demo.removed', 'workspace', null, { ...result });
        return result;
      });
    },

    async exportBackup(): Promise<string> {
      return JSON.stringify(
        {
          application: 'vertex-auto-erp',
          exportedAt: nowIso(),
          stateVersion: state.version,
          state: structuredClone(state),
        },
        null,
        2,
      );
    },

    async listSuppliers(): Promise<Supplier[]> {
      return structuredClone([...state.suppliers].sort((a, b) => a.name.localeCompare(b.name)));
    },

    async saveSupplier(input: SupplierInput, id?: UUID): Promise<Supplier> {
      const parsed = parseInput(supplierSchema, input);
      return mutate((draft) => {
        const now = nowIso();
        const conflict = draft.suppliers.find(
          (supplier) =>
            supplier.id !== id &&
            normalizeCode(supplier.name) === normalizeCode(parsed.name) &&
            normalizeCode(supplier.country) === normalizeCode(parsed.country),
        );
        if (conflict) {
          throw new BusinessError(
            `A supplier named ${parsed.name} in ${parsed.country} already exists.`,
            'DUPLICATE_PARTY',
          );
        }

        if (id) {
          const supplier = draft.suppliers.find((item) => item.id === id);
          if (!supplier) throw new BusinessError('Supplier not found.', 'NOT_FOUND');
          Object.assign(supplier, {
            name: parsed.name,
            contactName: parsed.contactName ?? null,
            email: parsed.email ?? null,
            phone: parsed.phone ?? null,
            country: parsed.country,
            address: parsed.address ?? null,
            notes: parsed.notes ?? null,
          });
          audit(draft, 'supplier.updated', 'supplier', id, { name: parsed.name });
          return structuredClone(supplier);
        }

        const supplier: Supplier = {
          id: newId(),
          name: parsed.name,
          contactName: parsed.contactName ?? null,
          email: parsed.email ?? null,
          phone: parsed.phone ?? null,
          country: parsed.country,
          address: parsed.address ?? null,
          notes: parsed.notes ?? null,
          isDemo: false,
          createdAt: now,
        };
        draft.suppliers.push(supplier);
        audit(draft, 'supplier.created', 'supplier', supplier.id, { name: supplier.name });
        return structuredClone(supplier);
      });
    },

    async listBuyers(): Promise<Buyer[]> {
      return structuredClone([...state.buyers].sort((a, b) => a.name.localeCompare(b.name)));
    },

    async saveBuyer(input: BuyerInput, id?: UUID): Promise<Buyer> {
      const parsed = parseInput(buyerSchema, input);
      return mutate((draft) => {
        const now = nowIso();
        const conflict = draft.buyers.find(
          (buyer) =>
            buyer.id !== id &&
            normalizeCode(buyer.name) === normalizeCode(parsed.name) &&
            normalizeCode(buyer.country) === normalizeCode(parsed.country),
        );
        if (conflict) {
          throw new BusinessError(
            `A buyer named ${parsed.name} in ${parsed.country} already exists.`,
            'DUPLICATE_PARTY',
          );
        }

        if (id) {
          const buyer = draft.buyers.find((item) => item.id === id);
          if (!buyer) throw new BusinessError('Buyer not found.', 'NOT_FOUND');
          Object.assign(buyer, {
            name: parsed.name,
            contactName: parsed.contactName ?? null,
            email: parsed.email ?? null,
            phone: parsed.phone ?? null,
            country: parsed.country,
            address: parsed.address ?? null,
            notes: parsed.notes ?? null,
          });
          audit(draft, 'buyer.updated', 'buyer', id, { name: parsed.name });
          return structuredClone(buyer);
        }

        const buyer: Buyer = {
          id: newId(),
          name: parsed.name,
          contactName: parsed.contactName ?? null,
          email: parsed.email ?? null,
          phone: parsed.phone ?? null,
          country: parsed.country,
          address: parsed.address ?? null,
          notes: parsed.notes ?? null,
          isDemo: false,
          createdAt: now,
        };
        draft.buyers.push(buyer);
        audit(draft, 'buyer.created', 'buyer', buyer.id, { name: buyer.name });
        return structuredClone(buyer);
      });
    },

    async listInventory(): Promise<InventoryRow[]> {
      const balances = deriveBalances(state);
      const activeWarehouses = state.warehouses.filter((warehouse) => warehouse.isActive);

      return [...state.products]
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((product) => {
          const byWarehouse = activeWarehouses.map((warehouse) => ({
            warehouseId: warehouse.id,
            quantity: balances.get(`${product.id}:${warehouse.id}`) ?? 0,
          }));

          return {
            productId: product.id,
            code: product.code,
            description: product.descriptionEnglish,
            unit: product.unit,
            brand: product.brand,
            lowStockThreshold: product.lowStockThreshold,
            total: byWarehouse.reduce((sum, row) => sum + row.quantity, 0),
            byWarehouse,
          };
        });
    },

    async listMovements(filter?: MovementFilter): Promise<MovementRecord[]> {
      let movements = state.movements;

      if (filter?.productId) {
        movements = movements.filter((movement) => movement.productId === filter.productId);
      }
      if (filter?.warehouseId) {
        movements = movements.filter((movement) => movement.warehouseId === filter.warehouseId);
      }
      if (filter?.type) {
        movements = movements.filter((movement) => movement.movementType === filter.type);
      }

      const after = runningBalances(state);
      const ordered = movements
        .map((movement, index) => ({ movement, index }))
        .sort((a, b) =>
          a.movement.createdAt === b.movement.createdAt
            ? b.index - a.index
            : b.movement.createdAt.localeCompare(a.movement.createdAt),
        )
        .slice(0, filter?.limit ?? DEFAULT_LIMIT)
        .map(({ movement }) => toMovementRecord(state, movement, after));

      return structuredClone(ordered);
    },

    async listTransactions(filter?: TransactionFilter): Promise<TransactionSummary[]> {
      const productsById = new Map(state.products.map((product) => [product.id, product]));
      const identifiersByProduct = new Map<string, string[]>();
      state.productIdentifiers.forEach((identifier) => {
        const list = identifiersByProduct.get(identifier.productId) ?? [];
        list.push(identifier.value);
        identifiersByProduct.set(identifier.productId, list);
      });
      state.productSuppliers.forEach((link) => {
        const list = identifiersByProduct.get(link.productId) ?? [];
        list.push(link.supplierPartNo);
        identifiersByProduct.set(link.productId, list);
      });

      const category = filter?.category ? normalizeCode(filter.category) : '';
      const query = filter?.search ? normalizeSearch(filter.search) : '';

      const transactions = state.transactions.filter((tx) => {
        if (filter?.type && tx.type !== filter.type) return false;
        if (filter?.status && tx.status !== filter.status) return false;

        const items = state.transactionItems.filter((item) => item.transactionId === tx.id);

        // Category matching follows the products on the transaction, so a
        // Gaskets filter returns any transaction containing a gasket.
        if (category) {
          const inCategory = items.some((item) => {
            const product = productsById.get(item.productId);
            return product?.category ? normalizeCode(product.category) === category : false;
          });
          if (!inCategory) return false;
        }

        if (!query) return true;

        const supplier = state.suppliers.find((entry) => entry.id === tx.supplierId);
        const buyer = state.buyers.find((entry) => entry.id === tx.buyerId);
        const parts: string[] = [tx.reference, supplier?.name ?? '', buyer?.name ?? ''];
        items.forEach((item) => {
          const product = productsById.get(item.productId);
          if (!product) return;
          parts.push(product.code, product.descriptionEnglish);
          (identifiersByProduct.get(item.productId) ?? []).forEach((value) => parts.push(value));
        });

        return parts.some((part) => normalizeSearch(part).includes(query));
      });

      return transactions
        .map((tx) => toTransactionSummary(state, tx))
        .sort((a, b) =>
          a.transactionDate === b.transactionDate
            ? b.createdAt.localeCompare(a.createdAt)
            : b.transactionDate.localeCompare(a.transactionDate),
        )
        .slice(0, filter?.limit ?? DEFAULT_LIMIT)
        .map((summary) => structuredClone(summary));
    },

    async getTransaction(id: UUID): Promise<TransactionDetail | null> {
      const transaction = state.transactions.find((item) => item.id === id);
      if (!transaction) return null;
      return structuredClone(toTransactionDetail(state, transaction));
    },

    async createTransaction(input: TransactionInput): Promise<TransactionDetail> {
      const parsed = parseInput(transactionSchema, input);

      if (parsed.type === 'adjustment') {
        return adapter.createAdjustment({
          transactionDate: parsed.transactionDate,
          warehouseId: parsed.destinationWarehouseId ?? '',
          notes: parsed.notes ?? '',
          items: parsed.items,
        });
      }

      return mutate((draft) => {
        if (parsed.type === 'purchase') {
          requireActiveWarehouse(draft, parsed.destinationWarehouseId);
          if (!draft.suppliers.some((supplier) => supplier.id === parsed.supplierId)) {
            throw new BusinessError('Select a valid supplier.', 'VALIDATION');
          }
        }
        if (parsed.type === 'sale') {
          requireActiveWarehouse(draft, parsed.sourceWarehouseId);
          if (!draft.buyers.some((buyer) => buyer.id === parsed.buyerId)) {
            throw new BusinessError('Select a valid buyer.', 'VALIDATION');
          }
        }
        if (parsed.type === 'transfer') {
          requireActiveWarehouse(draft, parsed.sourceWarehouseId);
          requireActiveWarehouse(draft, parsed.destinationWarehouseId);
          if (parsed.sourceWarehouseId === parsed.destinationWarehouseId) {
            throw new BusinessError('Transfer source and destination must differ.', 'VALIDATION');
          }
        }

        requireProducts(
          draft,
          parsed.items.map((item) => item.productId),
        );

        const transaction = insertTransaction(draft, parsed, 'draft', nowIso());
        return transactionDetailAfter(draft, transaction);
      });
    },

    async receiveTransaction(id: UUID): Promise<TransactionDetail> {
      return mutate((draft, balances) => {
        const transaction = requireTransaction(draft, id);

        if (transaction.type !== 'purchase') {
          throw new BusinessError('Only purchase transactions can be received.', 'INVALID_STATE');
        }
        if (transaction.status !== 'draft') {
          throw new BusinessError(
            `Purchase ${transaction.reference} is already ${transaction.status} and cannot be received again.`,
            'INVALID_STATE',
          );
        }
        if (!transaction.destinationWarehouseId) {
          throw new BusinessError('This purchase has no receiving warehouse.', 'INVALID_STATE');
        }

        const items = draft.transactionItems.filter((item) => item.transactionId === transaction.id);
        if (items.length === 0) {
          throw new BusinessError('This purchase has no line items.', 'INVALID_STATE');
        }

        const now = nowIso();
        items.forEach((item) => {
          appendMovement(
            draft,
            {
              id: newId(),
              productId: item.productId,
              warehouseId: transaction.destinationWarehouseId as string,
              movementType: 'receipt',
              quantityDelta: item.quantity,
              transactionId: transaction.id,
              note: `Goods received against ${transaction.reference}`,
              createdAt: now,
            },
            balances,
          );
        });

        transaction.status = 'received';
        transaction.updatedAt = now;
        audit(draft, 'purchase.received', 'transaction', transaction.id, {
          reference: transaction.reference,
        });

        return transactionDetailAfter(draft, transaction);
      });
    },

    async dispatchTransaction(id: UUID): Promise<TransactionDetail> {
      return mutate((draft, balances) => {
        const transaction = requireTransaction(draft, id);

        if (transaction.type !== 'sale') {
          throw new BusinessError('Only sale transactions can be dispatched.', 'INVALID_STATE');
        }
        if (transaction.status !== 'draft') {
          throw new BusinessError(
            `Sale ${transaction.reference} is already ${transaction.status} and cannot be dispatched again.`,
            'INVALID_STATE',
          );
        }
        if (!transaction.sourceWarehouseId) {
          throw new BusinessError('This sale has no dispatch warehouse.', 'INVALID_STATE');
        }

        const items = draft.transactionItems.filter((item) => item.transactionId === transaction.id);
        if (items.length === 0) {
          throw new BusinessError('This sale has no line items.', 'INVALID_STATE');
        }

        const now = nowIso();
        items.forEach((item) => {
          appendMovement(
            draft,
            {
              id: newId(),
              productId: item.productId,
              warehouseId: transaction.sourceWarehouseId as string,
              movementType: 'issue',
              quantityDelta: -item.quantity,
              transactionId: transaction.id,
              note: `Goods dispatched against ${transaction.reference}`,
              createdAt: now,
            },
            balances,
          );
        });

        transaction.status = 'dispatched';
        transaction.updatedAt = now;
        audit(draft, 'sale.dispatched', 'transaction', transaction.id, {
          reference: transaction.reference,
        });

        return transactionDetailAfter(draft, transaction);
      });
    },

    async completeTransfer(id: UUID): Promise<TransactionDetail> {
      return mutate((draft, balances) => {
        const transaction = requireTransaction(draft, id);

        if (transaction.type !== 'transfer') {
          throw new BusinessError('Only transfer transactions can be completed.', 'INVALID_STATE');
        }
        if (transaction.status !== 'draft') {
          throw new BusinessError(
            `Transfer ${transaction.reference} is already ${transaction.status} and cannot be completed again.`,
            'INVALID_STATE',
          );
        }

        const sourceId = transaction.sourceWarehouseId;
        const destinationId = transaction.destinationWarehouseId;
        if (!sourceId || !destinationId) {
          throw new BusinessError('A transfer needs both warehouses.', 'INVALID_STATE');
        }
        if (sourceId === destinationId) {
          throw new BusinessError('Transfer source and destination must differ.', 'VALIDATION');
        }

        const source = requireActiveWarehouse(draft, sourceId);
        const destination = requireActiveWarehouse(draft, destinationId);
        const items = draft.transactionItems.filter((item) => item.transactionId === transaction.id);

        const now = nowIso();
        items.forEach((item) => {
          // Both legs are appended to the same draft: if the outgoing leg
          // fails the incoming leg is never persisted.
          appendMovement(
            draft,
            {
              id: newId(),
              productId: item.productId,
              warehouseId: source.id,
              movementType: 'transfer_out',
              quantityDelta: -item.quantity,
              transactionId: transaction.id,
              note: `Transfer ${transaction.reference} to ${destination.code}`,
              createdAt: now,
            },
            balances,
          );
          appendMovement(
            draft,
            {
              id: newId(),
              productId: item.productId,
              warehouseId: destination.id,
              movementType: 'transfer_in',
              quantityDelta: item.quantity,
              transactionId: transaction.id,
              note: `Transfer ${transaction.reference} from ${source.code}`,
              createdAt: now,
            },
            balances,
          );
        });

        transaction.status = 'completed';
        transaction.updatedAt = now;
        audit(draft, 'transfer.completed', 'transaction', transaction.id, {
          reference: transaction.reference,
        });

        return transactionDetailAfter(draft, transaction);
      });
    },

    async cancelTransaction(id: UUID): Promise<TransactionDetail> {
      return mutate((draft) => {
        const transaction = requireTransaction(draft, id);
        if (transaction.status !== 'draft') {
          throw new BusinessError(
            `Transaction ${transaction.reference} is ${transaction.status} and has already moved stock; it cannot be cancelled in this prototype.`,
            'INVALID_STATE',
          );
        }
        transaction.status = 'cancelled';
        transaction.updatedAt = nowIso();
        audit(draft, 'transaction.cancelled', 'transaction', transaction.id, {
          reference: transaction.reference,
        });
        return transactionDetailAfter(draft, transaction);
      });
    },

    async createAdjustment(input: AdjustmentInput): Promise<TransactionDetail> {
      const parsed = parseInput(adjustmentSchema, input);
      return mutate((draft, balances) => applyAdjustment(draft, balances, parsed));
    },

    async listDocuments(): Promise<DocumentRecord[]> {
      return state.documents
        .map((document) => toDocumentRecord(state, document))
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
        .map((record) => structuredClone(record));
    },

    async uploadDocument(input): Promise<DocumentRecord> {
      const transaction = input.transactionId
        ? state.transactions.find((item) => item.id === input.transactionId)
        : null;
      if (input.transactionId && !transaction) {
        throw new BusinessError('Transaction not found.', 'NOT_FOUND');
      }
      if (!input.transactionId && !input.orderId) {
        throw new BusinessError('Attach the file to a record.', 'VALIDATION');
      }
      if (input.orderId) {
        const orderKind = input.orderKind ?? 'sales_order';
        const exists =
          orderKind === 'sales_order'
            ? state.salesOrders.some((order) => order.id === input.orderId)
            : state.purchaseOrders.some((order) => order.id === input.orderId);
        if (!exists) throw new BusinessError('Order not found.', 'NOT_FOUND');
      }

      const validationError = validateDocumentFile(input.file, MAX_LOCAL_DOCUMENT_BYTES);
      if (validationError) {
        throw new BusinessError(
          `${validationError} Local demo mode stores documents in this browser and is limited to 1.5 MB per file.`,
          'INVALID_FILE',
        );
      }

      const dataUrl = await fileToDataUrl(input.file);
      const id = newId();
      const ownerPath = input.transactionId ?? input.orderId ?? 'unfiled';
      const document = {
        id,
        transactionId: input.transactionId ?? null,
        orderId: input.orderId ?? null,
        orderKind: input.orderId ? input.orderKind ?? 'sales_order' : null,
        fileName: input.file.name,
        fileType: input.file.type || 'application/octet-stream',
        fileSize: input.file.size,
        storagePath: `local/${ownerPath}/${id}/${input.file.name}`,
        isPlaceholder: false,
        isDemo: false,
        notes: input.notes?.trim() || null,
        uploadedAt: nowIso(),
      };

      try {
        storage.setItem(`${DOCUMENT_PREFIX}${id}`, dataUrl);
      } catch {
        throw new BusinessError(
          'Local browser storage is full. Remove some documents before uploading.',
          'STORAGE_FULL',
        );
      }

      try {
        return await mutate((draft) => {
          draft.documents.push(document);
          audit(draft, 'document.uploaded', 'document', id, {
            fileName: document.fileName,
            transactionReference: transaction?.reference ?? null,
            orderId: document.orderId,
          });
          return toDocumentRecord(draft, document);
        });
      } catch (error) {
        storage.removeItem(`${DOCUMENT_PREFIX}${id}`);
        throw error;
      }
    },

    async deleteDocument(id: UUID): Promise<void> {
      await mutate((draft) => {
        const document = draft.documents.find((item) => item.id === id);
        if (!document) throw new BusinessError('Document not found.', 'NOT_FOUND');
        draft.documents = draft.documents.filter((item) => item.id !== id);
        audit(draft, 'document.deleted', 'document', id, { fileName: document.fileName });
      });
      storage.removeItem(`${DOCUMENT_PREFIX}${id}`);
    },

    async getDocumentUrl(id: UUID): Promise<string> {
      const document = state.documents.find((item) => item.id === id);
      if (!document) throw new BusinessError('Document not found.', 'NOT_FOUND');
      if (document.isPlaceholder) {
        throw new BusinessError(
          'This is a placeholder attachment from the sample data. Upload a real file to open it.',
          'PLACEHOLDER_DOCUMENT',
        );
      }

      const blob = storage.getItem(`${DOCUMENT_PREFIX}${id}`);
      if (!blob) {
        throw new BusinessError(
          'The stored file is missing from this browser. Upload it again.',
          'MISSING_FILE',
        );
      }
      return blob;
    },

    async searchByIdentifier(query: string): Promise<IdentifierSearchResult> {
      const normalized = normalizeCode(query);
      const matches = new Map<string, IdentifierMatch>();

      if (!normalized) {
        return { query, normalized, products: [], transactions: [] };
      }

      const addMatch = (
        productId: string,
        match: IdentifierMatch['matches'][number],
      ): void => {
        const product = state.products.find((item) => item.id === productId);
        if (!product) return;
        const existing = matches.get(productId);
        if (existing) {
          existing.matches.push(match);
          return;
        }
        matches.set(productId, {
          productId,
          code: product.code,
          descriptionEnglish: product.descriptionEnglish,
          unit: product.unit,
          brand: product.brand,
          photoUrl: product.photoUrl,
          matches: [match],
        });
      };

      state.products.forEach((product) => {
        if (matchesIdentifier(query, product.code)) {
          addMatch(product.id, {
            source: 'product_code',
            typeKey: 'internal_code',
            typeLabel: 'Internal code',
            value: product.code,
          });
        }
      });

      state.productIdentifiers.forEach((identifier) => {
        if (!matchesIdentifier(query, identifier.value)) return;
        const type = state.identifierTypes.find((item) => item.key === identifier.typeKey);
        addMatch(identifier.productId, {
          source: 'identifier',
          typeKey: identifier.typeKey,
          typeLabel: type?.label ?? identifier.typeKey,
          value: identifier.value,
        });
      });

      state.productSuppliers.forEach((link) => {
        if (!matchesIdentifier(query, link.supplierPartNo)) return;
        addMatch(link.productId, {
          source: 'supplier_code',
          typeKey: 'supplier_code',
          typeLabel: 'Supplier code',
          value: link.supplierPartNo,
          supplierName: state.suppliers.find((supplier) => supplier.id === link.supplierId)?.name,
        });
      });

      const productIds = new Set(matches.keys());
      const transactions = state.transactions
        .filter((transaction) =>
          state.transactionItems.some(
            (item) => item.transactionId === transaction.id && productIds.has(item.productId),
          ),
        )
        .map((transaction) => toTransactionSummary(state, transaction))
        .sort((a, b) =>
          a.transactionDate === b.transactionDate
            ? b.createdAt.localeCompare(a.createdAt)
            : b.transactionDate.localeCompare(a.transactionDate),
        )
        .map((summary) => structuredClone(summary));

      return {
        query,
        normalized,
        products: Array.from(matches.values()).sort((a, b) => a.code.localeCompare(b.code)),
        transactions,
      };
    },

    async searchByReference(query: string): Promise<TransactionSummary[]> {
      const normalized = normalizeCode(query);
      if (!normalized) return [];

      const exact = state.transactions.filter(
        (transaction) => normalizeCode(transaction.reference) === normalized,
      );
      const partial = state.transactions.filter((transaction) =>
        normalizeCode(transaction.reference).startsWith(normalized),
      );

      // Supplier invoices live on purchase receipts, so an invoice number finds
      // the stock transaction of the order it was booked against.
      const invoiceNeedle = looseCode(query);
      const invoiceHits = state.purchaseReceipts
        .filter((receipt) => {
          if (!receipt.invoiceNumber || invoiceNeedle === '') return false;
          const value = looseCode(receipt.invoiceNumber);
          return value === invoiceNeedle || value.startsWith(invoiceNeedle);
        })
        .map((receipt) => {
          const order = state.purchaseOrders.find((entry) => entry.id === receipt.orderId);
          if (!order?.transactionId) return null;
          return state.transactions.find((entry) => entry.id === order.transactionId) ?? null;
        })
        .filter((transaction): transaction is LocalTransaction => transaction !== null);

      const seen = new Set<string>();
      return [...exact, ...invoiceHits, ...partial]
        .filter((transaction) => {
          if (seen.has(transaction.id)) return false;
          seen.add(transaction.id);
          return true;
        })
        .map((transaction) => toTransactionSummary(state, transaction))
        .sort((a, b) =>
          a.transactionDate === b.transactionDate
            ? b.createdAt.localeCompare(a.createdAt)
            : b.transactionDate.localeCompare(a.transactionDate),
        )
        .map((summary) => structuredClone(summary));
    },

    async getDashboard(): Promise<DashboardData> {
      const balances = deriveBalances(state);
      const activeWarehouses = state.warehouses.filter((warehouse) => warehouse.isActive);

      const warehouseStock = activeWarehouses.map((warehouse) => {
        const quantities = state.products.map(
          (product) => balances.get(`${product.id}:${warehouse.id}`) ?? 0,
        );
        return {
          warehouseId: warehouse.id,
          code: warehouse.code,
          name: warehouse.name,
          location: warehouse.location,
          quantity: quantities.reduce((sum, quantity) => sum + quantity, 0),
          productCount: quantities.filter((quantity) => quantity > 0).length,
        };
      });

      const lowStock = state.products
        .map((product) => {
          const total = activeWarehouses.reduce(
            (sum, warehouse) => sum + (balances.get(`${product.id}:${warehouse.id}`) ?? 0),
            0,
          );
          return {
            productId: product.id,
            code: product.code,
            description: product.descriptionEnglish,
            total,
            threshold: product.lowStockThreshold,
          };
        })
        .filter((row) => row.threshold > 0 && row.total <= row.threshold)
        .sort((a, b) => a.total - b.total || a.code.localeCompare(b.code));

      const recentTransactions = state.transactions
        .map((transaction) => toTransactionSummary(state, transaction))
        .sort((a, b) =>
          a.transactionDate === b.transactionDate
            ? b.createdAt.localeCompare(a.createdAt)
            : b.transactionDate.localeCompare(a.transactionDate),
        )
        .slice(0, 6);

      const after = runningBalances(state);
      const recentMovements = [...state.movements]
        .map((movement, index) => ({ movement, index }))
        .sort((a, b) =>
          a.movement.createdAt === b.movement.createdAt
            ? b.index - a.index
            : b.movement.createdAt.localeCompare(a.movement.createdAt),
        )
        .slice(0, 8)
        .map(({ movement }) => toMovementRecord(state, movement, after));

      const salesOrders = state.salesOrders.map((order) => salesOrderSummary(state, order));
      const purchaseOrders = state.purchaseOrders.map((order) => purchaseOrderSummary(state, order));

      // Outstanding quantities only: dispatched / received units are excluded,
      // so a partial receipt is never counted twice.
      const outgoingRows = salesOrders.filter(
        (order) =>
          (order.status === 'confirmed' || order.status === 'partially_dispatched') &&
          order.outstandingQuantity > 0,
      );
      const incomingRows = purchaseOrders.filter(
        (order) =>
          (order.status === 'ordered' || order.status === 'partially_received') &&
          order.outstandingQuantity > 0,
      );

      const recentlyConfirmedOrders = state.orderEvents
        .filter((event) => event.action === 'confirmed' || event.action === 'ordered')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 5)
        .map((event) => {
          if (event.orderKind === 'sales_order') {
            const order = state.salesOrders.find((item) => item.id === event.orderId);
            const buyer = state.buyers.find((item) => item.id === order?.buyerId);
            return {
              id: event.orderId,
              kind: 'sales_order' as const,
              reference: order?.reference ?? '—',
              partyName: buyer?.name ?? 'Unknown customer',
              confirmedAt: event.createdAt,
            };
          }
          const order = state.purchaseOrders.find((item) => item.id === event.orderId);
          const supplier = state.suppliers.find((item) => item.id === order?.supplierId);
          return {
            id: event.orderId,
            kind: 'purchase_order' as const,
            reference: order?.reference ?? '—',
            partyName: supplier?.name ?? 'Unknown supplier',
            confirmedAt: event.createdAt,
          };
        });

      return {
        totalProducts: state.products.length,
        totalStock: warehouseStock.reduce((sum, warehouse) => sum + warehouse.quantity, 0),
        draftCount: state.transactions.filter((transaction) => transaction.status === 'draft').length,
        warehouseStock,
        lowStock,
        incoming: {
          totalQuantity: incomingRows.reduce((sum, order) => sum + order.outstandingQuantity, 0),
          orderCount: incomingRows.length,
          lines: incomingRows.map((order) => ({
            purchaseOrderId: order.id,
            reference: order.reference,
            supplierName: order.supplierName,
            expectedDeliveryDate: order.expectedDeliveryDate,
            warehouseCode: order.destinationWarehouseCode,
            status: order.status,
            lineCount: order.lineCount,
            outstandingQuantity: order.outstandingQuantity,
          })),
        },
        outgoing: {
          totalQuantity: outgoingRows.reduce((sum, order) => sum + order.outstandingQuantity, 0),
          orderCount: outgoingRows.length,
          lines: outgoingRows.map((order) => ({
            salesOrderId: order.id,
            reference: order.reference,
            buyerName: order.buyerName,
            expectedDispatchDate: order.expectedDispatchDate,
            warehouseCode: order.sourceWarehouseCode,
            status: order.status,
            lineCount: order.lineCount,
            outstandingQuantity: order.outstandingQuantity,
          })),
        },
        pendingSalesOrders: salesOrders.filter(
          (order) => order.status === 'draft' || order.status === 'pending_confirmation',
        ).length,
        pendingPurchaseOrders: purchaseOrders.filter(
          (order) => order.status === 'draft' || order.status === 'pending_confirmation',
        ).length,
        recentlyConfirmedOrders,
        recentTransactions,
        recentMovements,
      };
    },
  };

  return adapter;
}

/** Used by the "reset demo data" action on the storage-error screen. */
export async function resetLocalDemo(storage: StorageLike): Promise<void> {
  // Remove the project file first; if that fails, keep the browser copy so the
  // user can retry instead of silently reloading the old workspace.
  const remote = createDevFileStore();
  await remote?.clear();
  resetLocalDemoStorage(storage);
}

import { nowIso, stableUuid } from '@/lib/utils';
import {
  appendMovement,
  deriveBalances,
  emptyState,
  nextReference,
  recordAudit,
  type LocalDocument,
  type LocalState,
  type LocalTransaction,
} from '@/data/local/state';
import type { TransactionType } from '@/types/domain';
import {
  seedBuyers,
  seedIdentifierTypes,
  seedOperations,
  seedProductCategories,
  seedProducts,
  seedSuppliers,
  seedWarehouses,
  type SeedOperation,
} from './dataset';

export const seedId = (key: string) => stableUuid(`vertex-erp/${key}`);

/**
 * Applies the sample history through the same ledger helpers the adapter uses.
 * If any seed operation would overdraw a warehouse, building fails loudly — the
 * demo data can never claim stock it does not have.
 */
export function buildSeedState(): LocalState {
  const state = emptyState();
  const balances = deriveBalances(state);
  const now = nowIso();

  // Every workspace needs at least one trading company for document headers.
  const defaultCompanyId = 'seed-company-chadha-inc';
  state.companies.push({
    id: defaultCompanyId,
    name: 'Chadha INC',
    address: null,
    gstin: null,
    phone: null,
    email: null,
    website: null,
    logoUrl: null,
    isDefault: true,
    isDemo: true,
    createdAt: now,
    updatedAt: now,
  });

  const productIds = new Map<string, string>();
  const supplierIds = new Map<string, string>();
  const buyerIds = new Map<string, string>();
  const warehouseIds = new Map<string, string>();

  seedIdentifierTypes.forEach((type) => {
    state.identifierTypes.push({
      id: seedId(`identifier-type/${type.key}`),
      key: type.key,
      label: type.label,
      sortOrder: type.sortOrder,
    });
  });

  seedWarehouses.forEach((warehouse) => {
    const id = seedId(`warehouse/${warehouse.code}`);
    warehouseIds.set(warehouse.code, id);
    state.warehouses.push({
      id,
      code: warehouse.code,
      name: warehouse.name,
      location: warehouse.location,
      isActive: true,
    });
  });

  seedSuppliers.forEach((supplier) => {
    const id = seedId(`supplier/${supplier.key}`);
    supplierIds.set(supplier.key, id);
    state.suppliers.push({
      id,
      name: supplier.name,
      contactName: supplier.contactName,
      email: supplier.email,
      phone: supplier.phone,
      country: supplier.country,
      address: supplier.address,
      notes: supplier.notes,
      isDemo: true,
      createdAt: '2026-09-01T06:00:00.000Z',
    });
  });

  seedBuyers.forEach((buyer) => {
    const id = seedId(`buyer/${buyer.key}`);
    buyerIds.set(buyer.key, id);
    state.buyers.push({
      id,
      name: buyer.name,
      contactName: buyer.contactName,
      email: buyer.email,
      phone: buyer.phone,
      country: buyer.country,
      address: buyer.address,
      notes: buyer.notes,
      isDemo: true,
      createdAt: '2026-09-01T06:00:00.000Z',
    });
  });

  seedProducts.forEach((product) => {
    const id = seedId(`product/${product.code}`);
    productIds.set(product.code, id);

    state.products.push({
      id,
      code: product.code,
      descriptionEnglish: product.descriptionEnglish,
      descriptionSpanish: product.descriptionSpanish ?? null,
      descriptionFrench: product.descriptionFrench ?? null,
      applicationBrand: product.applicationBrand ?? null,
      applicationModel: product.applicationModel ?? null,
      remarks: product.remarks ?? null,
      photoUrl: null,
      category: seedProductCategories[product.code] ?? null,
      unit: product.unit,
      brand: product.brand ?? null,
      vendor: null,
      lowStockThreshold: product.lowStockThreshold,
      lengthValue: null,
      breadthValue: null,
      heightValue: null,
      dimensionUnit: 'cm',
      weightValue: null,
      weightUnit: 'kg',
      isActive: true,
      isDemo: true,
      createdAt: '2026-09-02T06:00:00.000Z',
      updatedAt: '2026-09-02T06:00:00.000Z',
    });

    product.identifiers.forEach((identifier, index) => {
      state.productIdentifiers.push({
        id: seedId(`identifier/${product.code}/${identifier.typeKey}/${index}`),
        productId: id,
        typeKey: identifier.typeKey,
        value: identifier.value,
      });
    });

    product.suppliers.forEach((link) => {
      state.productSuppliers.push({
        id: seedId(`product-supplier/${product.code}/${link.supplierKey}`),
        productId: id,
        supplierId: supplierIds.get(link.supplierKey)!,
        supplierPartNo: link.supplierPartNo,
        isPreferred: Boolean(link.isPreferred),
      });
    });
  });

  const transactionTime = (date: string, step: number) =>
    new Date(new Date(`${date}T09:00:00.000Z`).getTime() + step * 90_000).toISOString();

  seedOperations.forEach((operation, index) => {
    const date = operation.date;
    const createdAt = transactionTime(date, index);
    const type: TransactionType =
      operation.kind === 'purchase'
        ? 'purchase'
        : operation.kind === 'sale'
          ? 'sale'
          : operation.kind === 'transfer'
            ? 'transfer'
            : 'adjustment';

    const transactionId = seedId(`transaction/${index}/${operation.kind}`);
    const reference = nextReference(state, type, date);

    const status: LocalTransaction['status'] =
      operation.kind === 'purchase'
        ? operation.status === 'received'
          ? 'received'
          : 'draft'
        : operation.kind === 'sale'
          ? operation.status === 'dispatched'
            ? 'dispatched'
            : 'draft'
          : 'completed';

    const supplierId =
      operation.kind === 'purchase' ? (supplierIds.get(operation.supplierKey) ?? null) : null;
    const buyerId =
      operation.kind === 'sale' ? (buyerIds.get(operation.buyerKey) ?? null) : null;
    const sourceWarehouseId =
      operation.kind === 'transfer'
        ? (warehouseIds.get(operation.from) ?? null)
        : operation.kind === 'sale'
          ? (warehouseIds.get(operation.warehouseCode) ?? null)
          : null;
    const destinationWarehouseId =
      operation.kind === 'transfer'
        ? (warehouseIds.get(operation.to) ?? null)
        : operation.kind === 'purchase' || operation.kind === 'adjustment'
          ? (warehouseIds.get(operation.warehouseCode) ?? null)
          : null;

    const notes =
      operation.kind === 'adjustment' ? operation.notes : (operation.notes ?? null);

    state.transactions.push({
      id: transactionId,
      reference,
      type,
      companyId: defaultCompanyId,
      status,
      transactionDate: date,
      supplierId,
      buyerId,
      sourceWarehouseId,
      destinationWarehouseId,
      notes,
      isDemo: true,
      createdAt,
      updatedAt: createdAt,
    });

    operation.lines.forEach((line) => {
      const productId = productIds.get(line.code);
      if (!productId) {
        throw new Error(`Seed error: unknown product ${line.code}`);
      }

      state.transactionItems.push({
        id: seedId(`transaction-item/${index}/${line.code}`),
        transactionId,
        productId,
        quantity: line.quantity,
      });

      const movementNote =
        operation.kind === 'purchase'
          ? `Goods received against ${reference}`
          : operation.kind === 'sale'
            ? `Goods dispatched against ${reference}`
            : operation.kind === 'transfer'
              ? `Transfer ${reference}`
              : operation.notes;

      if (operation.kind === 'purchase' && operation.status === 'received') {
        appendMovement(
          state,
          {
            id: seedId(`movement/${index}/${line.code}/receipt`),
            productId,
            warehouseId: destinationWarehouseId!,
            movementType: 'receipt',
            quantityDelta: line.quantity,
            transactionId,
            note: movementNote,
            createdAt,
          },
          balances,
        );
      }

      if (operation.kind === 'sale' && operation.status === 'dispatched') {
        appendMovement(
          state,
          {
            id: seedId(`movement/${index}/${line.code}/issue`),
            productId,
            warehouseId: sourceWarehouseId!,
            movementType: 'issue',
            quantityDelta: -line.quantity,
            transactionId,
            note: movementNote,
            createdAt,
          },
          balances,
        );
      }

      if (operation.kind === 'transfer') {
        appendMovement(
          state,
          {
            id: seedId(`movement/${index}/${line.code}/transfer-out`),
            productId,
            warehouseId: sourceWarehouseId!,
            movementType: 'transfer_out',
            quantityDelta: -line.quantity,
            transactionId,
            note: movementNote,
            createdAt,
          },
          balances,
        );
        appendMovement(
          state,
          {
            id: seedId(`movement/${index}/${line.code}/transfer-in`),
            productId,
            warehouseId: destinationWarehouseId!,
            movementType: 'transfer_in',
            quantityDelta: line.quantity,
            transactionId,
            note: movementNote,
            createdAt,
          },
          balances,
        );
      }

      if (operation.kind === 'adjustment') {
        appendMovement(
          state,
          {
            id: seedId(`movement/${index}/${line.code}/adjustment`),
            productId,
            warehouseId: destinationWarehouseId!,
            movementType: 'adjustment',
            quantityDelta: line.quantity,
            transactionId,
            note: movementNote,
            createdAt,
          },
          balances,
        );
      }
    });

    if ('documents' in operation && operation.documents?.length) {
      operation.documents.forEach((document, documentIndex) => {
        const record: LocalDocument = {
          id: seedId(`document/${index}/${documentIndex}`),
          transactionId,
          fileName: document.fileName,
          fileType: document.fileType,
          fileSize: document.fileSize,
          storagePath: null,
          isPlaceholder: true,
          isDemo: true,
          notes: document.notes,
          uploadedAt: createdAt,
        };
        state.documents.push(record);
      });
    }

    recordAudit(
      state,
      seedId(`audit/${index}/created`),
      'transaction.created',
      'transaction',
      transactionId,
      { reference, type, status },
      createdAt,
    );

    if (
      (operation.kind === 'purchase' && operation.status === 'received') ||
      (operation.kind === 'sale' && operation.status === 'dispatched') ||
      operation.kind === 'transfer' ||
      operation.kind === 'adjustment'
    ) {
      recordAudit(
        state,
        seedId(`audit/${index}/stock`),
        operation.kind === 'purchase'
          ? 'purchase.received'
          : operation.kind === 'sale'
            ? 'sale.dispatched'
            : operation.kind === 'transfer'
              ? 'transfer.completed'
              : 'adjustment.applied',
        'transaction',
        transactionId,
        { reference },
        createdAt,
      );
    }
  });

  state.seededAt = now;
  return state;
}

export function demoSeedIds(): {
  productIds: Set<string>;
  supplierIds: Set<string>;
  buyerIds: Set<string>;
  transactionIds: Set<string>;
  documentIds: Set<string>;
} {
  const seed = buildSeedState();
  return {
    productIds: new Set(seed.products.map((row) => row.id)),
    supplierIds: new Set(seed.suppliers.map((row) => row.id)),
    buyerIds: new Set(seed.buyers.map((row) => row.id)),
    transactionIds: new Set(seed.transactions.map((row) => row.id)),
    documentIds: new Set(seed.documents.map((row) => row.id)),
  };
}

export function describeSeedOperation(operation: SeedOperation): string {
  return `${operation.kind} on ${operation.date}`;
}

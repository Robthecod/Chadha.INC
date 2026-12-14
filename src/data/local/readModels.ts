import type {
  DocumentRecord,
  MovementRecord,
  ProductRecord,
  TransactionDetail,
  TransactionSummary,
} from '@/types/domain';
import type {
  Balances,
  LocalDocument,
  LocalMovement,
  LocalProduct,
  LocalState,
  LocalTransaction,
} from './state';

export function toProductRecord(
  state: LocalState,
  product: LocalProduct,
  balances: Balances,
): ProductRecord {
  const types = new Map(state.identifierTypes.map((type) => [type.key, type]));

  const identifiers = state.productIdentifiers
    .filter((identifier) => identifier.productId === product.id)
    .map((identifier) => ({
      id: identifier.id,
      typeKey: identifier.typeKey,
      typeLabel: types.get(identifier.typeKey)?.label ?? identifier.typeKey,
      value: identifier.value,
      order: types.get(identifier.typeKey)?.sortOrder ?? 999,
    }))
    .sort((a, b) => a.order - b.order || a.value.localeCompare(b.value))
    .map((identifier) => ({
      id: identifier.id,
      typeKey: identifier.typeKey,
      typeLabel: identifier.typeLabel,
      value: identifier.value,
    }));

  const suppliers = state.productSuppliers
    .filter((link) => link.productId === product.id)
    .map((link) => ({
      id: link.id,
      supplierId: link.supplierId,
      supplierName: state.suppliers.find((s) => s.id === link.supplierId)?.name ?? 'Unknown supplier',
      supplierPartNo: link.supplierPartNo,
      isPreferred: link.isPreferred,
    }))
    .sort((a, b) => a.supplierName.localeCompare(b.supplierName));

  const stockByWarehouse = state.warehouses
    .filter((warehouse) => warehouse.isActive)
    .map((warehouse) => ({
      warehouseId: warehouse.id,
      warehouseCode: warehouse.code,
      warehouseName: warehouse.name,
      quantity: balances.get(`${product.id}:${warehouse.id}`) ?? 0,
    }));

  const images = state.productImages
    .filter((image) => image.productId === product.id)
    .sort((a, b) => Number(b.isMaster) - Number(a.isMaster) || a.sortOrder - b.sortOrder)
    .map((image) => ({
      id: image.id,
      productId: image.productId,
      url: image.url,
      isMaster: image.isMaster,
      sortOrder: image.sortOrder,
      createdAt: image.createdAt,
    }));

  return {
    ...product,
    identifiers,
    images,
    suppliers,
    stockByWarehouse,
    totalStock: stockByWarehouse.reduce((sum, row) => sum + row.quantity, 0),
  };
}

export function toTransactionSummary(state: LocalState, tx: LocalTransaction): TransactionSummary {
  const supplier = state.suppliers.find((s) => s.id === tx.supplierId);
  const buyer = state.buyers.find((b) => b.id === tx.buyerId);
  const source = state.warehouses.find((w) => w.id === tx.sourceWarehouseId);
  const destination = state.warehouses.find((w) => w.id === tx.destinationWarehouseId);
  const items = state.transactionItems.filter((item) => item.transactionId === tx.id);

  const lines = items.map((item) => {
    const product = state.products.find((p) => p.id === item.productId);
    return {
      productCode: product?.code ?? '—',
      description: product?.descriptionEnglish ?? 'Unknown product',
      quantity: item.quantity,
    };
  });

  return {
    id: tx.id,
    reference: tx.reference,
    type: tx.type,
    status: tx.status,
    transactionDate: tx.transactionDate,
    partyName: supplier?.name ?? buyer?.name ?? null,
    sourceWarehouseName: source?.name ?? null,
    destinationWarehouseName: destination?.name ?? null,
    itemCount: items.length,
    totalQuantity: items.reduce((sum, item) => sum + Math.abs(item.quantity), 0),
    lines,
    createdAt: tx.createdAt,
  };
}

export function toTransactionDetail(state: LocalState, tx: LocalTransaction): TransactionDetail {
  const summary = toTransactionSummary(state, tx);
  const documents = state.documents
    .filter((document) => document.transactionId === tx.id)
    .map((document) => toDocumentRecord(state, document))
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));

  return {
    ...summary,
    notes: tx.notes,
    supplierId: tx.supplierId,
    buyerId: tx.buyerId,
    sourceWarehouseId: tx.sourceWarehouseId,
    destinationWarehouseId: tx.destinationWarehouseId,
    warehouseCodeDestination:
      state.warehouses.find((w) => w.id === tx.destinationWarehouseId)?.code ?? null,
    items: state.transactionItems
      .filter((item) => item.transactionId === tx.id)
      .map((item) => {
        const product = state.products.find((p) => p.id === item.productId);
        return {
          id: item.id,
          productId: item.productId,
          productCode: product?.code ?? '—',
          description: product?.descriptionEnglish ?? 'Unknown product',
          unit: product?.unit ?? 'PCS',
          quantity: item.quantity,
        };
      }),
    documents,
  };
}

export function runningBalances(state: LocalState): Map<string, number> {
  const result = new Map<string, number>();
  const counters = new Map<string, number>();

  const ordered = [...state.movements]
    .map((movement, index) => ({ movement, index }))
    .sort((a, b) =>
      a.movement.createdAt === b.movement.createdAt
        ? a.index - b.index
        : a.movement.createdAt.localeCompare(b.movement.createdAt),
    );

  for (const { movement } of ordered) {
    const key = `${movement.productId}:${movement.warehouseId}`;
    const next = (counters.get(key) ?? 0) + movement.quantityDelta;
    counters.set(key, next);
    result.set(movement.id, next);
  }

  return result;
}

export function toMovementRecord(
  state: LocalState,
  movement: LocalMovement,
  balancesAfter: Map<string, number>,
): MovementRecord {
  const product = state.products.find((p) => p.id === movement.productId);
  const warehouse = state.warehouses.find((w) => w.id === movement.warehouseId);
  const tx = state.transactions.find((t) => t.id === movement.transactionId);

  return {
    id: movement.id,
    productId: movement.productId,
    productCode: product?.code ?? '—',
    description: product?.descriptionEnglish ?? 'Unknown product',
    warehouseId: movement.warehouseId,
    warehouseCode: warehouse?.code ?? '—',
    warehouseName: warehouse?.name ?? 'Unknown warehouse',
    movementType: movement.movementType,
    quantityDelta: movement.quantityDelta,
    balanceAfter: balancesAfter.get(movement.id) ?? 0,
    transactionId: movement.transactionId,
    transactionReference: tx?.reference ?? null,
    transactionType: tx?.type ?? null,
    note: movement.note,
    createdAt: movement.createdAt,
  };
}

export function toDocumentRecord(state: LocalState, document: LocalDocument): DocumentRecord {
  const tx = state.transactions.find((t) => t.id === document.transactionId);

  return {
    id: document.id,
    transactionId: document.transactionId,
    transactionReference: tx?.reference ?? null,
    orderId: document.orderId ?? null,
    orderKind: document.orderKind ?? null,
    fileName: document.fileName,
    fileType: document.fileType,
    fileSize: document.fileSize,
    storagePath: document.storagePath,
    isPlaceholder: document.isPlaceholder,
    notes: document.notes,
    uploadedAt: document.uploadedAt,
  };
}

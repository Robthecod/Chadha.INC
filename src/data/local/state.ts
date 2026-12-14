import { BusinessError } from '@/lib/errors';
import { buildOrderReference, buildReference, referencePrefix } from '@/lib/references';
import type {
  Buyer,
  DimensionUnit,
  IdentifierType,
  MovementType,
  PurchaseOrderStatus,
  SalesOrderStatus,
  Supplier,
  TransactionStatus,
  TransactionType,
  Warehouse,
  WeightUnit,
} from '@/types/domain';

/**
 * The local adapter keeps the same relational shape as PostgreSQL: separate
 * arrays per table. That keeps the two implementations honest and makes the
 * seed generator a straight mapping.
 */
export interface LocalProduct {
  id: string;
  code: string;
  descriptionEnglish: string;
  descriptionSpanish: string | null;
  descriptionFrench: string | null;
  applicationBrand: string | null;
  applicationModel: string | null;
  remarks: string | null;
  photoUrl: string | null;
  category: string | null;
  unit: string;
  brand: string | null;
  vendor: string | null;
  lowStockThreshold: number;
  lengthValue: number | null;
  breadthValue: number | null;
  heightValue: number | null;
  dimensionUnit: DimensionUnit;
  weightValue: number | null;
  weightUnit: WeightUnit;
  isActive: boolean;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LocalProductImage {
  id: string;
  productId: string;
  url: string;
  isMaster: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface LocalCompany {
  id: string;
  name: string;
  address: string | null;
  gstin: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  logoUrl: string | null;
  isDefault: boolean;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LocalSalesOrder {
  id: string;
  reference: string;
  buyerId: string;
  companyId: string | null;
  orderDate: string;
  expectedDispatchDate: string | null;
  sourceWarehouseId: string | null;
  customerReference: string | null;
  terms: string | null;
  deliveryDetails: string | null;
  notes: string | null;
  status: SalesOrderStatus;
  transactionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocalPurchaseOrder {
  id: string;
  reference: string;
  supplierId: string;
  companyId: string | null;
  parentOrderId: string | null;
  orderDate: string;
  expectedDeliveryDate: string | null;
  destinationWarehouseId: string | null;
  terms: string | null;
  notes: string | null;
  status: PurchaseOrderStatus;
  transactionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocalOrderLine {
  id: string;
  orderId: string;
  productId: string;
  quantity: number;
  unitPrice: number | null;
  processedQuantity: number;
}

export interface LocalOrderEvent {
  id: string;
  orderKind: 'sales_order' | 'purchase_order';
  orderId: string;
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  note: string | null;
  createdAt: string;
}

export interface LocalProductIdentifier {
  id: string;
  productId: string;
  typeKey: string;
  value: string;
}

export interface LocalProductSupplier {
  id: string;
  productId: string;
  supplierId: string;
  supplierPartNo: string;
  isPreferred: boolean;
}

export interface LocalTransaction {
  id: string;
  reference: string;
  type: TransactionType;
  companyId: string | null;
  status: TransactionStatus;
  transactionDate: string;
  supplierId: string | null;
  buyerId: string | null;
  sourceWarehouseId: string | null;
  destinationWarehouseId: string | null;
  notes: string | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LocalTransactionItem {
  id: string;
  transactionId: string;
  productId: string;
  quantity: number;
}

export interface LocalMovement {
  id: string;
  productId: string;
  warehouseId: string;
  movementType: MovementType;
  quantityDelta: number;
  transactionId: string;
  note: string | null;
  createdAt: string;
}

export interface LocalDocument {
  id: string;
  transactionId: string | null;
  /** Orders can hold attachments as well as transactions. */
  orderId?: string | null;
  orderKind?: 'sales_order' | 'purchase_order' | null;
  fileName: string;
  fileType: string;
  fileSize: number;
  storagePath: string | null;
  isPlaceholder: boolean;
  isDemo: boolean;
  notes: string | null;
  uploadedAt: string;
}

export interface LocalPurchaseReceipt {
  id: string;
  orderId: string;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  receivedAt: string;
  note: string | null;
}

export interface LocalPurchaseReceiptLine {
  id: string;
  receiptId: string;
  orderId: string;
  productId: string;
  quantity: number;
}

export interface LocalAuditLog {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface LocalCounter {
  prefix: string;
  year: number;
  lastValue: number;
}

export interface LocalState {
  version: number;
  seededAt: string | null;
  companies: LocalCompany[];
  warehouses: Warehouse[];
  identifierTypes: IdentifierType[];
  products: LocalProduct[];
  productIdentifiers: LocalProductIdentifier[];
  productImages: LocalProductImage[];
  productSuppliers: LocalProductSupplier[];
  suppliers: Supplier[];
  buyers: Buyer[];
  salesOrders: LocalSalesOrder[];
  salesOrderLines: LocalOrderLine[];
  purchaseOrders: LocalPurchaseOrder[];
  purchaseOrderLines: LocalOrderLine[];
  purchaseReceipts: LocalPurchaseReceipt[];
  purchaseReceiptLines: LocalPurchaseReceiptLine[];
  orderEvents: LocalOrderEvent[];
  transactions: LocalTransaction[];
  transactionItems: LocalTransactionItem[];
  movements: LocalMovement[];
  documents: LocalDocument[];
  auditLogs: LocalAuditLog[];
  counters: LocalCounter[];
}

export const STATE_VERSION = 2;

export function emptyState(): LocalState {
  return {
    version: STATE_VERSION,
    seededAt: null,
    companies: [],
    warehouses: [],
    identifierTypes: [],
    products: [],
    productIdentifiers: [],
    productImages: [],
    productSuppliers: [],
    suppliers: [],
    buyers: [],
    salesOrders: [],
    salesOrderLines: [],
    purchaseOrders: [],
    purchaseOrderLines: [],
    purchaseReceipts: [],
    purchaseReceiptLines: [],
    orderEvents: [],
    transactions: [],
    transactionItems: [],
    movements: [],
    documents: [],
    auditLogs: [],
    counters: [],
  };
}

export type Balances = Map<string, number>;

const balanceKey = (productId: string, warehouseId: string) => `${productId}:${warehouseId}`;

/** Balances are always derived from the ledger — never stored independently. */
export function deriveBalances(state: LocalState): Balances {
  const balances: Balances = new Map();
  for (const movement of state.movements) {
    const key = balanceKey(movement.productId, movement.warehouseId);
    balances.set(key, (balances.get(key) ?? 0) + movement.quantityDelta);
  }
  return balances;
}

/**
 * Appends a movement after checking the prototype's non-negative stock rule.
 * This is the only place local mode writes stock, mirroring
 * apply_stock_movement() in Supabase.
 */
export function appendMovement(
  state: LocalState,
  movement: Omit<LocalMovement, 'id'> & { id: string },
  balances: Balances,
): void {
  if (movement.quantityDelta === 0) {
    throw new BusinessError('A stock movement cannot have a zero quantity.');
  }

  const key = balanceKey(movement.productId, movement.warehouseId);
  const current = balances.get(key) ?? 0;

  if (movement.quantityDelta < 0 && current + movement.quantityDelta < 0) {
    const product = state.products.find((p) => p.id === movement.productId);
    const warehouse = state.warehouses.find((w) => w.id === movement.warehouseId);
    throw new BusinessError(
      `Insufficient stock for ${product?.code ?? 'product'} in ${
        warehouse?.code ?? 'warehouse'
      }: available ${current}, requested ${Math.abs(movement.quantityDelta)}. No stock was changed.`,
      'INSUFFICIENT_STOCK',
    );
  }

  state.movements.push(movement);
  balances.set(key, current + movement.quantityDelta);
}

export function nextReference(state: LocalState, type: TransactionType, transactionDate: string): string {
  const prefix = referencePrefix[type];
  const year = Number(transactionDate.slice(0, 4));
  const counter = state.counters.find((c) => c.prefix === prefix && c.year === year);

  if (counter) {
    counter.lastValue += 1;
    return buildReference(type, year, counter.lastValue);
  }

  const highestExisting = state.transactions
    .filter((t) => t.reference.startsWith(`${prefix}-${year}-`))
    .reduce((max, t) => Math.max(max, Number(t.reference.split('-')[2] ?? 0)), 0);

  state.counters.push({ prefix, year, lastValue: highestExisting + 1 });
  return buildReference(type, year, highestExisting + 1);
}

export function nextOrderReference(
  state: LocalState,
  kind: 'sales_order' | 'purchase_order',
  orderDate: string,
): string {
  const prefix = kind === 'sales_order' ? 'SO' : 'PO';
  const year = Number(orderDate.slice(0, 4));
  const counter = state.counters.find((c) => c.prefix === prefix && c.year === year);

  if (counter) {
    counter.lastValue += 1;
    return buildOrderReference(kind, year, counter.lastValue);
  }

  const existing = [...state.salesOrders, ...state.purchaseOrders]
    .filter((order) => order.reference.startsWith(`${prefix}-${year}-`))
    .reduce((max, order) => Math.max(max, Number(order.reference.split('-')[2] ?? 0)), 0);

  state.counters.push({ prefix, year, lastValue: existing + 1 });
  return buildOrderReference(kind, year, existing + 1);
}

export function recordAudit(
  state: LocalState,
  id: string,
  action: string,
  entityType: string,
  entityId: string | null,
  details: Record<string, unknown> | null,
  createdAt: string,
): void {
  state.auditLogs.push({ id, action, entityType, entityId, details, createdAt });
}

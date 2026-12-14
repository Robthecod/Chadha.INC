/**
 * Domain types shared by every data adapter and every screen.
 *
 * These types are the contract between the UI and the persistence layer. Both
 * the local demo adapter and the Supabase adapter must satisfy them, so the
 * application never needs to know which one is running.
 */

export type UUID = string;

export type TransactionType = 'purchase' | 'sale' | 'transfer' | 'adjustment';

/**
 * Prototype workflow. Order confirmation, goods receipt and dispatch are
 * separate stock events; they are modelled as explicit status transitions
 * rather than being collapsed into transaction creation.
 *
 * - draft      : recorded, no physical stock effect yet
 * - received   : purchase goods received into the destination warehouse
 * - dispatched : sale goods left the source warehouse
 * - completed  : transfer completed / adjustment applied
 * - cancelled  : draft cancelled, never had stock effect
 */
export type TransactionStatus =
  | 'draft'
  | 'partially_received'
  | 'received'
  | 'partially_dispatched'
  | 'dispatched'
  | 'completed'
  | 'cancelled';

/** Movement types are ledger vocabulary and must stay in sync with SQL. */
export type MovementType =
  | 'receipt'
  | 'issue'
  | 'transfer_in'
  | 'transfer_out'
  | 'adjustment';

/**
 * Where an identifier match came from. Supplier codes deliberately live in a
 * separate source because they are not globally unique product identifiers.
 */
export type IdentifierSource = 'product_code' | 'identifier' | 'supplier_code';

export interface Warehouse {
  id: UUID;
  code: string;
  name: string;
  location: string | null;
  isActive: boolean;
}

export interface IdentifierType {
  id: UUID;
  key: string;
  label: string;
  sortOrder: number;
}

/** A trading entity. Documents carry its letterhead and business details. */
export interface Company {
  id: UUID;
  name: string;
  address: string | null;
  gstin: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  logoUrl: string | null;
  /** At most one company is the default for new documents. */
  isDefault: boolean;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CompanyInput {
  name: string;
  address?: string | null;
  gstin?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  logoUrl?: string | null;
  isDefault?: boolean;
}

export interface Supplier {
  id: UUID;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  country: string;
  address: string | null;
  notes: string | null;
  /** True only for records created by the fictional seed. */
  isDemo: boolean;
  createdAt: string;
}

export interface Buyer {
  id: UUID;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  country: string;
  address: string | null;
  notes: string | null;
  isDemo: boolean;
  createdAt: string;
}

export type DimensionUnit = 'in' | 'cm';
export type WeightUnit = 'kg' | 'lb' | 't';

/** Optional physical measurements. Either all or none of the values may be set. */
export interface ProductMeasurements {
  length: number | null;
  breadth: number | null;
  height: number | null;
  dimensionUnit: DimensionUnit;
  weight: number | null;
  weightUnit: WeightUnit;
}

export interface Product {
  id: UUID;
  code: string;
  descriptionEnglish: string;
  descriptionSpanish: string | null;
  descriptionFrench: string | null;
  applicationBrand: string | null;
  applicationModel: string | null;
  remarks: string | null;
  /** Mirror of the master image URL so existing display code keeps one source. */
  photoUrl: string | null;
  category: string | null;
  unit: string;
  brand: string | null;
  /** VENDOR exactly as supplied in the source data; not a supplier link. */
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

/** One stored picture for a product. Exactly one image may be the master. */
export interface ProductImage {
  id: UUID;
  productId: UUID;
  url: string;
  isMaster: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface ProductIdentifierValue {
  id: UUID;
  typeKey: string;
  typeLabel: string;
  value: string;
}

export interface ProductSupplierLink {
  id: UUID;
  supplierId: UUID;
  supplierName: string;
  supplierPartNo: string;
  isPreferred: boolean;
}

export interface WarehouseQuantity {
  warehouseId: UUID;
  warehouseCode: string;
  warehouseName: string;
  quantity: number;
}

/** Product as read by the UI: identifiers, images, vendor codes and live stock. */
export interface ProductRecord extends Product {
  identifiers: ProductIdentifierValue[];
  suppliers: ProductSupplierLink[];
  images: ProductImage[];
  stockByWarehouse: WarehouseQuantity[];
  totalStock: number;
}

export interface ProductIdentifierInput {
  typeKey: string;
  value: string;
}

export interface ProductSupplierInput {
  supplierId: UUID;
  supplierPartNo: string;
  isPreferred?: boolean;
}

export interface ProductImageInput {
  url: string;
  /** At most one entry may set this; the adapter rejects more than one. */
  isMaster?: boolean;
}

export interface ProductInput {
  code: string;
  descriptionEnglish: string;
  descriptionSpanish?: string | null;
  descriptionFrench?: string | null;
  applicationBrand?: string | null;
  applicationModel?: string | null;
  remarks?: string | null;
  photoUrl?: string | null;
  category?: string | null;
  unit: string;
  brand?: string | null;
  vendor?: string | null;
  lowStockThreshold: number;
  lengthValue?: number | null;
  breadthValue?: number | null;
  heightValue?: number | null;
  dimensionUnit?: DimensionUnit;
  weightValue?: number | null;
  weightUnit?: WeightUnit;
  /** Complete picture set; omitted means "leave images untouched". */
  images?: ProductImageInput[];
  identifiers: ProductIdentifierInput[];
  suppliers: ProductSupplierInput[];
}

export interface SupplierInput {
  name: string;
  contactName?: string | null;
  email?: string | null;
  phone?: string | null;
  country: string;
  address?: string | null;
  notes?: string | null;
}

export type BuyerInput = SupplierInput;

export interface TransactionItemView {
  id: UUID;
  productId: UUID;
  productCode: string;
  description: string;
  unit: string;
  quantity: number;
}

export interface TransactionSummary {
  id: UUID;
  reference: string;
  type: TransactionType;
  status: TransactionStatus;
  transactionDate: string;
  partyName: string | null;
  sourceWarehouseName: string | null;
  destinationWarehouseName: string | null;
  itemCount: number;
  totalQuantity: number;
  /** Compact line preview used in search results and dashboard lists. */
  lines: { productCode: string; description: string; quantity: number }[];
  createdAt: string;
}

export interface DocumentRecord {
  id: UUID;
  transactionId: UUID | null;
  transactionReference: string | null;
  /** Set when the file is attached to an order instead of a transaction. */
  orderId: UUID | null;
  orderKind: OrderKind | null;
  fileName: string;
  fileType: string;
  fileSize: number;
  storagePath: string | null;
  isPlaceholder: boolean;
  notes: string | null;
  uploadedAt: string;
}

export interface TransactionDetail extends TransactionSummary {
  notes: string | null;
  supplierId: UUID | null;
  buyerId: UUID | null;
  sourceWarehouseId: UUID | null;
  destinationWarehouseId: UUID | null;
  warehouseCodeDestination: string | null;
  items: TransactionItemView[];
  documents: DocumentRecord[];
}

export interface MovementRecord {
  id: UUID;
  productId: UUID;
  productCode: string;
  description: string;
  warehouseId: UUID;
  warehouseCode: string;
  warehouseName: string;
  movementType: MovementType;
  quantityDelta: number;
  balanceAfter: number;
  transactionId: UUID | null;
  transactionReference: string | null;
  transactionType: TransactionType | null;
  note: string | null;
  createdAt: string;
}

export interface InventoryRow {
  productId: UUID;
  code: string;
  description: string;
  unit: string;
  brand: string | null;
  lowStockThreshold: number;
  total: number;
  byWarehouse: { warehouseId: UUID; quantity: number }[];
}

export type SalesOrderStatus =
  | 'draft'
  | 'pending_confirmation'
  | 'confirmed'
  | 'partially_dispatched'
  | 'completed'
  | 'cancelled';

export type PurchaseOrderStatus =
  | 'draft'
  | 'pending_confirmation'
  | 'ordered'
  | 'partially_received'
  | 'received'
  | 'cancelled';

export type OrderKind = 'sales_order' | 'purchase_order';

/** A line as read by the UI, including how much has actually moved. */
export interface OrderLineView {
  id: UUID;
  productId: UUID;
  productCode: string;
  description: string;
  unit: string;
  quantity: number;
  unitPrice: number | null;
  processedQuantity: number;
  outstandingQuantity: number;
}

export interface OrderEventView {
  id: UUID;
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  note: string | null;
  createdAt: string;
}

export interface SalesOrderSummary {
  id: UUID;
  reference: string;
  buyerId: UUID;
  buyerName: string;
  orderDate: string;
  expectedDispatchDate: string | null;
  sourceWarehouseId: UUID | null;
  sourceWarehouseCode: string | null;
  status: SalesOrderStatus;
  lineCount: number;
  totalQuantity: number;
  dispatchedQuantity: number;
  outstandingQuantity: number;
  companyId: UUID | null;
  companyName: string | null;
  transactionId: UUID | null;
  transactionReference: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SalesOrderDetail extends SalesOrderSummary {
  customerReference: string | null;
  terms: string | null;
  deliveryDetails: string | null;
  notes: string | null;
  lines: OrderLineView[];
  history: OrderEventView[];
}

export interface PurchaseOrderSummary {
  id: UUID;
  reference: string;
  supplierId: UUID;
  supplierName: string;
  orderDate: string;
  expectedDeliveryDate: string | null;
  destinationWarehouseId: UUID | null;
  destinationWarehouseCode: string | null;
  status: PurchaseOrderStatus;
  lineCount: number;
  totalQuantity: number;
  receivedQuantity: number;
  outstandingQuantity: number;
  companyId: UUID | null;
  companyName: string | null;
  /** Set when this order was split from another one. */
  parentOrderId: UUID | null;
  parentReference: string | null;
  transactionId: UUID | null;
  transactionReference: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseOrderDetail extends PurchaseOrderSummary {
  terms: string | null;
  notes: string | null;
  lines: OrderLineView[];
  history: OrderEventView[];
  receipts: PurchaseReceiptView[];
}

export interface OrderLineInput {
  productId: UUID;
  quantity: number;
  unitPrice?: number | null;
}

export interface SalesOrderInput {
  buyerId: UUID;
  companyId?: UUID | null;
  orderDate: string;
  expectedDispatchDate?: string | null;
  sourceWarehouseId?: UUID | null;
  customerReference?: string | null;
  terms?: string | null;
  deliveryDetails?: string | null;
  notes?: string | null;
  items: OrderLineInput[];
}

export interface PurchaseOrderInput {
  supplierId: UUID;
  companyId?: UUID | null;
  orderDate: string;
  expectedDeliveryDate?: string | null;
  destinationWarehouseId?: UUID | null;
  terms?: string | null;
  notes?: string | null;
  items: OrderLineInput[];
}

/** Quantities that physically moved in this receipt / dispatch event. */
export interface OrderMovementInput {
  items: { productId: UUID; quantity: number }[];
  /** Optional supplier invoice for this delivery. */
  invoiceNumber?: string | null;
  invoiceDate?: string | null;
  note?: string | null;
}

/** One recorded delivery against a purchase order. */
export interface PurchaseReceiptView {
  id: UUID;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  receivedAt: string;
  note: string | null;
  totalQuantity: number;
  lines: { productId: UUID; productCode: string; quantity: number }[];
}

export interface IncomingGoodsLine {
  purchaseOrderId: UUID;
  reference: string;
  supplierName: string;
  expectedDeliveryDate: string | null;
  warehouseCode: string | null;
  status: PurchaseOrderStatus;
  lineCount: number;
  outstandingQuantity: number;
}

export interface OutgoingGoodsLine {
  salesOrderId: UUID;
  reference: string;
  buyerName: string;
  expectedDispatchDate: string | null;
  warehouseCode: string | null;
  status: SalesOrderStatus;
  lineCount: number;
  outstandingQuantity: number;
}

export interface DashboardData {
  totalProducts: number;
  totalStock: number;
  draftCount: number;
  warehouseStock: {
    warehouseId: UUID;
    code: string;
    name: string;
    location: string | null;
    quantity: number;
    productCount: number;
  }[];
  lowStock: {
    productId: UUID;
    code: string;
    description: string;
    total: number;
    threshold: number;
  }[];
  incoming: {
    totalQuantity: number;
    orderCount: number;
    lines: IncomingGoodsLine[];
  };
  outgoing: {
    totalQuantity: number;
    orderCount: number;
    lines: OutgoingGoodsLine[];
  };
  pendingSalesOrders: number;
  pendingPurchaseOrders: number;
  recentlyConfirmedOrders: {
    id: UUID;
    kind: OrderKind;
    reference: string;
    partyName: string;
    confirmedAt: string;
  }[];
  recentTransactions: TransactionSummary[];
  recentMovements: MovementRecord[];
}

export interface IdentifierMatch {
  productId: UUID;
  code: string;
  descriptionEnglish: string;
  unit: string;
  brand: string | null;
  /** Master image, shown in search results. */
  photoUrl: string | null;
  matches: {
    source: IdentifierSource;
    typeKey: string;
    typeLabel: string;
    value: string;
    supplierName?: string;
  }[];
}

export interface IdentifierSearchResult {
  query: string;
  normalized: string;
  products: IdentifierMatch[];
  transactions: TransactionSummary[];
}

export interface TransactionItemInput {
  productId: UUID;
  /** Positive for purchase/sale/transfer; signed for adjustment lines. */
  quantity: number;
}

export interface TransactionInput {
  type: TransactionType;
  companyId?: UUID | null;
  transactionDate: string;
  supplierId?: UUID | null;
  buyerId?: UUID | null;
  sourceWarehouseId?: UUID | null;
  destinationWarehouseId?: UUID | null;
  notes?: string | null;
  items: TransactionItemInput[];
}

export interface AdjustmentInput {
  transactionDate: string;
  warehouseId: UUID;
  notes: string;
  items: TransactionItemInput[];
}

export interface MovementFilter {
  productId?: UUID;
  warehouseId?: UUID;
  type?: MovementType;
  limit?: number;
}

export interface TransactionFilter {
  type?: TransactionType;
  status?: TransactionStatus;
  search?: string;
  /** Product category: matches transactions containing a product in that category. */
  category?: string;
  limit?: number;
}

export interface DemoDataSummary {
  products: number;
  suppliers: number;
  buyers: number;
  transactions: number;
  movements: number;
  documents: number;
  /** Reasons removal is blocked, e.g. user records referencing demo products. */
  blockers: string[];
  details: {
    products: { id: UUID; label: string }[];
    suppliers: { id: UUID; label: string }[];
    buyers: { id: UUID; label: string }[];
    transactions: { id: UUID; label: string }[];
    documents: { id: UUID; label: string }[];
  };
}

export interface DemoRemovalResult {
  products: number;
  suppliers: number;
  buyers: number;
  transactions: number;
  movements: number;
  documents: number;
}

export interface AuditLogEntry {
  id: UUID;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

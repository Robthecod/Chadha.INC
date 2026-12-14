import type {
  AdjustmentInput,
  Buyer,
  BuyerInput,
  Company,
  CompanyInput,
  DashboardData,
  DocumentRecord,
  IdentifierSearchResult,
  IdentifierType,
  InventoryRow,
  MovementFilter,
  OrderKind,
  MovementRecord,
  DemoDataSummary,
  DemoRemovalResult,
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

/**
 * Every read and write the application performs goes through this interface.
 * The UI is deliberately unaware of Supabase or localStorage.
 *
 * Invariants the implementations must uphold:
 *  - A stock-changing call either applies all of its movements or none.
 *  - Stock is never allowed to go negative (prototype rule).
 *  - An outgoing movement always belongs to a transaction.
 *  - Transaction references are unique.
 */
export interface DataAdapter {
  readonly mode: 'local';

  init(): Promise<void>;

  // Reference data -----------------------------------------------------------
  listWarehouses(): Promise<Warehouse[]>;
  listIdentifierTypes(): Promise<IdentifierType[]>;

  // Catalogue ----------------------------------------------------------------
  listProducts(): Promise<ProductRecord[]>;
  getProduct(id: UUID): Promise<ProductRecord | null>;
  /** Inserts or updates a product together with identifiers and supplier codes. */
  saveProduct(input: ProductInput, id?: UUID): Promise<ProductRecord>;
  /** Archives or restores a product without deleting its history. */
  setProductActive(id: UUID, isActive: boolean): Promise<ProductRecord>;
  /**
   * Inserts a confirmed import batch atomically: either every product is
   * written or none is. Duplicate rules are enforced again here.
   */
  importProducts(inputs: ProductInput[]): Promise<ProductRecord[]>;

  // Companies ----------------------------------------------------------------
  listCompanies(): Promise<Company[]>;
  saveCompany(input: CompanyInput, id?: UUID): Promise<Company>;

  // Partners -----------------------------------------------------------------
  listSuppliers(): Promise<Supplier[]>;
  saveSupplier(input: SupplierInput, id?: UUID): Promise<Supplier>;
  listBuyers(): Promise<Buyer[]>;
  saveBuyer(input: BuyerInput, id?: UUID): Promise<Buyer>;

  // Sales orders ------------------------------------------------------------
  listSalesOrders(): Promise<SalesOrderSummary[]>;
  getSalesOrder(id: UUID): Promise<SalesOrderDetail | null>;
  /** Creates or edits a draft/pending order. Confirmed orders are immutable. */
  saveSalesOrder(input: SalesOrderInput, id?: UUID): Promise<SalesOrderDetail>;
  /**
   * Splits the outstanding quantity of a purchase order into a new child order.
   * The parent is reduced in the same save, so totals never double.
   */
  branchPurchaseOrder(
    id: UUID,
    input: {
      items: { productId: UUID; quantity: number }[];
      orderDate?: string;
      expectedDeliveryDate?: string | null;
      notes?: string | null;
    },
  ): Promise<PurchaseOrderDetail>;
  /** Marks a draft as awaiting confirmation. No stock or transaction effect. */
  submitSalesOrder(id: UUID): Promise<SalesOrderDetail>;
  /**
   * Confirms the order and creates its linked sale transaction in draft. No
   * stock moves until a dispatch is recorded.
   */
  confirmSalesOrder(id: UUID): Promise<SalesOrderDetail>;
  cancelSalesOrder(id: UUID): Promise<SalesOrderDetail>;
  /** Records quantities that physically left the warehouse (partial allowed). */
  dispatchSalesOrder(id: UUID, input: OrderMovementInput): Promise<SalesOrderDetail>;

  // Purchase orders ---------------------------------------------------------
  listPurchaseOrders(): Promise<PurchaseOrderSummary[]>;
  getPurchaseOrder(id: UUID): Promise<PurchaseOrderDetail | null>;
  savePurchaseOrder(input: PurchaseOrderInput, id?: UUID): Promise<PurchaseOrderDetail>;
  submitPurchaseOrder(id: UUID): Promise<PurchaseOrderDetail>;
  /** Marks the order as placed with the vendor. No stock effect. */
  placePurchaseOrder(id: UUID): Promise<PurchaseOrderDetail>;
  cancelPurchaseOrder(id: UUID): Promise<PurchaseOrderDetail>;
  /** Records goods actually received; only these quantities increase stock. */
  receivePurchaseOrder(id: UUID, input: OrderMovementInput): Promise<PurchaseOrderDetail>;

  // Inventory ----------------------------------------------------------------
  listInventory(): Promise<InventoryRow[]>;
  listMovements(filter?: MovementFilter): Promise<MovementRecord[]>;

  // Transactions -------------------------------------------------------------
  listTransactions(filter?: TransactionFilter): Promise<TransactionSummary[]>;
  getTransaction(id: UUID): Promise<TransactionDetail | null>;
  /** Creates a draft purchase/sale/transfer, or applies an adjustment. */
  createTransaction(input: TransactionInput): Promise<TransactionDetail>;
  /** Purchase: increases stock in the destination warehouse. */
  receiveTransaction(id: UUID): Promise<TransactionDetail>;
  /** Sale: decreases stock in the source warehouse, blocked if insufficient. */
  dispatchTransaction(id: UUID): Promise<TransactionDetail>;
  /** Transfer: atomic transfer_out + transfer_in pair. */
  completeTransfer(id: UUID): Promise<TransactionDetail>;
  cancelTransaction(id: UUID): Promise<TransactionDetail>;
  /** Convenience path used by the inventory screen: atomic adjustment. */
  createAdjustment(input: AdjustmentInput): Promise<TransactionDetail>;

  // Documents ----------------------------------------------------------------
  listDocuments(): Promise<DocumentRecord[]>;
  uploadDocument(input: {
    transactionId?: UUID | null;
    orderId?: UUID | null;
    orderKind?: OrderKind | null;
    file: File;
    notes?: string | null;
  }): Promise<DocumentRecord>;
  deleteDocument(id: UUID): Promise<void>;
  /** Returns a short-lived signed URL (cloud) or a local object URL (demo). */
  getDocumentUrl(id: UUID): Promise<string>;

  // Search -------------------------------------------------------------------
  /** Exact identifier search across product codes, identifiers, vendor codes. */
  searchByIdentifier(query: string): Promise<IdentifierSearchResult>;
  /** Transaction reference search, kept separate from identifier search. */
  searchByReference(query: string): Promise<TransactionSummary[]>;

  // Dashboard ----------------------------------------------------------------
  getDashboard(): Promise<DashboardData>;

  // Demonstration data -------------------------------------------------------
  /** Counts fictional seed rows and any user records that block removal. */
  getDemoSummary(): Promise<DemoDataSummary>;
  /** Removes only rows explicitly marked as demo. Throws if user data blocks it. */
  removeDemoData(): Promise<DemoRemovalResult>;
  /** JSON backup of local data; cloud mode requires a server-side backup. */
  exportBackup(): Promise<string>;
}

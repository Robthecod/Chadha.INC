import type { SupabaseClient } from '@supabase/supabase-js';
import type { DataAdapter } from '@/data/adapter';
import { BusinessError, normalizeCode, normalizeSearch } from '@/lib/errors';
import { newId } from '@/lib/utils';
import { validateDocumentFile } from '@/lib/validation';
import type {
  AdjustmentInput,
  Buyer,
  BuyerInput,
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
import { DOCUMENT_BUCKET } from './client';

/**
 * Cloud adapter. All stock changes are delegated to the PL/pgSQL functions in
 * supabase/migrations/0002_functions.sql so that a failed line rolls the whole
 * receipt / dispatch / transfer back.
 *
 * NOTE: this adapter requires the migrations to be applied and is covered by
 * the manual steps in the README rather than the automated local test suite.
 */

interface ProductRow {
  id: string;
  code: string;
  description_english: string;
  description_spanish: string | null;
  description_french: string | null;
  application_brand: string | null;
  application_model: string | null;
  remarks: string | null;
  photo_url: string | null;
  category: string | null;
  unit: string;
  brand: string | null;
  vendor: string | null;
  low_stock_threshold: number;
  length_value: number | null;
  breadth_value: number | null;
  height_value: number | null;
  dimension_unit: 'in' | 'cm';
  weight_value: number | null;
  weight_unit: 'kg' | 'lb' | 't';
  is_active: boolean;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

interface IdentifierRow {
  id: string;
  product_id: string;
  identifier_type_id: string;
  value: string;
}

interface ProductSupplierRow {
  id: string;
  product_id: string;
  supplier_id: string;
  supplier_part_no: string;
  is_preferred: boolean;
}

interface TransactionRow {
  id: string;
  reference: string;
  type: TransactionSummary['type'];
  status: TransactionSummary['status'];
  transaction_date: string;
  party_name: string | null;
  source_warehouse_name: string | null;
  destination_warehouse_name: string | null;
  item_count: number;
  total_quantity: number;
  created_at: string;
}

interface SalesOrderRow {
  id: string;
  reference: string;
  buyer_id: string;
  order_date: string;
  expected_dispatch_date: string | null;
  source_warehouse_id: string | null;
  customer_reference: string | null;
  terms: string | null;
  delivery_details: string | null;
  notes: string | null;
  status: SalesOrderSummary['status'];
  transaction_id: string | null;
  created_at: string;
  updated_at: string;
}

interface PurchaseOrderRow {
  id: string;
  reference: string;
  supplier_id: string;
  order_date: string;
  expected_delivery_date: string | null;
  destination_warehouse_id: string | null;
  terms: string | null;
  notes: string | null;
  status: PurchaseOrderSummary['status'];
  transaction_id: string | null;
  created_at: string;
  updated_at: string;
}

interface OrderItemRow {
  id: string;
  order_id: string;
  product_id: string;
  quantity: number;
  unit_price: number | null;
  processed_quantity: number;
}

function toProductPayload(input: ProductInput) {
  return {
    code: input.code,
    description_english: input.descriptionEnglish,
    description_spanish: input.descriptionSpanish ?? null,
    description_french: input.descriptionFrench ?? null,
    application_brand: input.applicationBrand ?? null,
    application_model: input.applicationModel ?? null,
    remarks: input.remarks ?? null,
    photo_url: input.photoUrl ?? null,
    category: input.category ?? null,
    unit: input.unit,
    brand: input.brand ?? null,
    vendor: input.vendor ?? null,
    low_stock_threshold: input.lowStockThreshold,
    length_value: input.lengthValue ?? null,
    breadth_value: input.breadthValue ?? null,
    height_value: input.heightValue ?? null,
    dimension_unit: input.dimensionUnit ?? 'in',
    weight_value: input.weightValue ?? null,
    weight_unit: input.weightUnit ?? 'kg',
    ...(input.images !== undefined
      ? { images: input.images.map((image) => ({ url: image.url, is_master: Boolean(image.isMaster) })) }
      : {}),
    identifiers: input.identifiers.map((identifier) => ({
      type_key: identifier.typeKey,
      value: identifier.value,
    })),
    suppliers: input.suppliers.map((link) => ({
      supplier_id: link.supplierId,
      supplier_part_no: link.supplierPartNo,
      is_preferred: Boolean(link.isPreferred),
    })),
  };
}

export function createSupabaseAdapter(client: SupabaseClient): DataAdapter {
  async function selectAll<T>(table: string, columns = '*'): Promise<T[]> {
    const { data, error } = await client.from(table).select(columns);
    if (error) throw new BusinessError(error.message);
    return (data ?? []) as T[];
  }

  async function loadTransactionItems(transactionIds: string[]) {
    if (transactionIds.length === 0) return new Map<string, TransactionSummary['lines']>();
    const { data, error } = await client
      .from('transaction_items')
      .select('transaction_id, quantity, product_id, products(code, description_english)')
      .in('transaction_id', transactionIds);
    if (error) throw new BusinessError(error.message);

    const map = new Map<string, TransactionSummary['lines']>();
    (data ?? []).forEach((row: Record<string, unknown>) => {
      const product = row.products as { code: string; description_english: string } | null;
      const list = map.get(row.transaction_id as string) ?? [];
      list.push({
        productCode: product?.code ?? '—',
        description: product?.description_english ?? 'Unknown product',
        quantity: Number(row.quantity),
      });
      map.set(row.transaction_id as string, list);
    });
    return map;
  }

  async function loadSummaries(options: {
    type?: string;
    status?: string;
    referencePrefix?: string;
    ids?: string[];
    limit?: number;
  }): Promise<TransactionSummary[]> {
    let query = client
      .from('transaction_overview')
      .select('*')
      .order('transaction_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (options.type) query = query.eq('type', options.type);
    if (options.status) query = query.eq('status', options.status);
    if (options.referencePrefix) {
      query = query.ilike('reference', `${options.referencePrefix.replace(/[%_]/g, '')}%`);
    }
    if (options.ids) {
      if (options.ids.length === 0) return [];
      query = query.in('id', options.ids);
    }
    if (options.limit) query = query.limit(options.limit);

    const { data, error } = await query;
    if (error) throw new BusinessError(error.message);

    const rows = (data ?? []) as TransactionRow[];
    const lines = await loadTransactionItems(rows.map((row) => row.id));

    return rows.map((row) => ({
      id: row.id,
      reference: row.reference,
      type: row.type,
      status: row.status,
      transactionDate: row.transaction_date,
      partyName: row.party_name,
      sourceWarehouseName: row.source_warehouse_name,
      destinationWarehouseName: row.destination_warehouse_name,
      itemCount: Number(row.item_count ?? 0),
      totalQuantity: Number(row.total_quantity ?? 0),
      lines: lines.get(row.id) ?? [],
      createdAt: row.created_at,
    }));
  }

  async function loadProductMap(): Promise<{
    products: ProductRow[];
    identifiers: IdentifierRow[];
    links: ProductSupplierRow[];
    images: {
      id: string;
      product_id: string;
      url: string;
      is_master: boolean;
      sort_order: number;
      created_at: string;
    }[];
    types: IdentifierType[];
    warehouses: Warehouse[];
  }> {
    const [products, identifiers, links, imageRows, typeRows, warehouseRows] = await Promise.all([
      selectAll<ProductRow>('products'),
      selectAll<IdentifierRow>('product_identifiers'),
      selectAll<ProductSupplierRow>('product_suppliers'),
      selectAll<{
        id: string;
        product_id: string;
        url: string;
        is_master: boolean;
        sort_order: number;
        created_at: string;
      }>('product_images'),
      selectAll<{ id: string; key: string; label: string; sort_order: number }>('identifier_types'),
      selectAll<{
        id: string;
        code: string;
        name: string;
        location: string | null;
        is_active: boolean;
      }>('warehouses'),
    ]);

    return {
      products,
      identifiers,
      links,
      images: imageRows,
      types: typeRows
        .map((row) => ({
          id: row.id,
          key: row.key,
          label: row.label,
          sortOrder: row.sort_order,
        }))
        .sort((a, b) => a.sortOrder - b.sortOrder),
      warehouses: warehouseRows.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        location: row.location,
        isActive: row.is_active,
      })),
    };
  }

  async function loadBalances(): Promise<Map<string, number>> {
    const rows = await selectAll<{ product_id: string; warehouse_id: string; quantity: number }>(
      'inventory_balances',
    );
    return new Map(rows.map((row) => [`${row.product_id}:${row.warehouse_id}`, Number(row.quantity)]));
  }

  async function loadProduct(id: string): Promise<ProductRecord | null> {
    const { products, identifiers, links, images, types, warehouses } = await loadProductMap();
    const product = products.find((row) => row.id === id);
    if (!product) return null;

    const balances = await loadBalances();
    const supplierRows = await selectAll<{ id: string; name: string }>('suppliers');
    const supplierNames = new Map(supplierRows.map((row) => [row.id, row.name]));
    const typeMap = new Map(types.map((type) => [type.id, type]));

    const stockByWarehouse = warehouses
      .filter((warehouse) => warehouse.isActive)
      .map((warehouse) => ({
        warehouseId: warehouse.id,
        warehouseCode: warehouse.code,
        warehouseName: warehouse.name,
        quantity: balances.get(`${product.id}:${warehouse.id}`) ?? 0,
      }));

    return {
      id: product.id,
      code: product.code,
      descriptionEnglish: product.description_english,
      descriptionSpanish: product.description_spanish,
      descriptionFrench: product.description_french,
      applicationBrand: product.application_brand,
      applicationModel: product.application_model,
      remarks: product.remarks,
      photoUrl: product.photo_url,
      category: product.category,
      unit: product.unit,
      brand: product.brand,
      vendor: product.vendor,
      lowStockThreshold: product.low_stock_threshold,
      lengthValue: product.length_value === null ? null : Number(product.length_value),
      breadthValue: product.breadth_value === null ? null : Number(product.breadth_value),
      heightValue: product.height_value === null ? null : Number(product.height_value),
      dimensionUnit: product.dimension_unit ?? 'cm',
      weightValue: product.weight_value === null ? null : Number(product.weight_value),
      weightUnit: product.weight_unit ?? 'kg',
      isActive: product.is_active,
      isDemo: product.is_demo,
      createdAt: product.created_at,
      updatedAt: product.updated_at,
      images: images
        .filter((row) => row.product_id === product.id)
        .sort(
          (a, b) => Number(b.is_master) - Number(a.is_master) || a.sort_order - b.sort_order,
        )
        .map((row) => ({
          id: row.id,
          productId: row.product_id,
          url: row.url,
          isMaster: row.is_master,
          sortOrder: row.sort_order,
          createdAt: row.created_at,
        })),
      identifiers: identifiers
        .filter((row) => row.product_id === product.id)
        .map((row) => {
          const type = typeMap.get(row.identifier_type_id);
          return {
            id: row.id,
            typeKey: type?.key ?? 'unknown',
            typeLabel: type?.label ?? 'Unclassified',
            value: row.value,
          };
        }),
      suppliers: links
        .filter((row) => row.product_id === product.id)
        .map((row) => ({
          id: row.id,
          supplierId: row.supplier_id,
          supplierName: supplierNames.get(row.supplier_id) ?? 'Unknown supplier',
          supplierPartNo: row.supplier_part_no,
          isPreferred: row.is_preferred,
        })),
      stockByWarehouse,
      totalStock: stockByWarehouse.reduce((sum, row) => sum + row.quantity, 0),
    };
  }

  async function loadTransaction(id: string): Promise<TransactionDetail | null> {
    const { data, error } = await client
      .from('transactions')
      .select(
        'id, reference, type, status, transaction_date, notes, supplier_id, buyer_id, source_warehouse_id, destination_warehouse_id, created_at',
      )
      .eq('id', id)
      .maybeSingle();

    if (error) throw new BusinessError(error.message);
    if (!data) return null;

    const [itemsResult, documentsResult, warehouses, summaries] = await Promise.all([
      client
        .from('transaction_items')
        .select('id, product_id, quantity, products(code, description_english, unit)')
        .eq('transaction_id', id),
      client
        .from('documents')
        .select('id, transaction_id, file_name, file_type, file_size, storage_path, is_placeholder, notes, uploaded_at')
        .eq('transaction_id', id)
        .order('uploaded_at', { ascending: false }),
      selectAll<{ id: string; name: string; code: string }>('warehouses'),
      loadSummaries({ ids: [id] }),
    ]);

    if (itemsResult.error) throw new BusinessError(itemsResult.error.message);
    if (documentsResult.error) throw new BusinessError(documentsResult.error.message);

    const summary = summaries[0];
    if (!summary) throw new BusinessError('Transaction not found.');

    return {
      ...summary,
      notes: data.notes,
      supplierId: data.supplier_id,
      buyerId: data.buyer_id,
      sourceWarehouseId: data.source_warehouse_id,
      destinationWarehouseId: data.destination_warehouse_id,
      warehouseCodeDestination:
        warehouses.find((warehouse) => warehouse.id === data.destination_warehouse_id)?.code ?? null,
      items: (itemsResult.data ?? []).map((row: Record<string, unknown>) => {
        const product = row.products as {
          code: string;
          description_english: string;
          unit: string;
        } | null;
        return {
          id: row.id as string,
          productId: row.product_id as string,
          productCode: product?.code ?? '—',
          description: product?.description_english ?? 'Unknown product',
          unit: product?.unit ?? 'PCS',
          quantity: Number(row.quantity),
        };
      }),
      documents: (documentsResult.data ?? []).map((row: Record<string, unknown>) => ({
        id: row.id as string,
        transactionId: row.transaction_id as string,
        transactionReference: data.reference,
        fileName: row.file_name as string,
        fileType: row.file_type as string,
        fileSize: Number(row.file_size),
        storagePath: (row.storage_path as string | null) ?? null,
        isPlaceholder: Boolean(row.is_placeholder),
        notes: (row.notes as string | null) ?? null,
        uploadedAt: row.uploaded_at as string,
      })),
    };
  }

  async function runStockEvent(
    functionName: 'receive_purchase' | 'dispatch_sale' | 'complete_transfer' | 'cancel_transaction',
    id: string,
  ): Promise<TransactionDetail> {
    const { error } = await client.rpc(functionName, { p_transaction: id });
    if (error) throw new BusinessError(error.message);
    const detail = await loadTransaction(id);
    if (!detail) throw new BusinessError('Transaction not found after the operation.');
    return detail;
  }

  // -- Orders -----------------------------------------------------------------

  async function loadSalesOrderSummaries(): Promise<SalesOrderSummary[]> {
    const [orders, items, buyers, warehouses, transactions] = await Promise.all([
      selectAll<SalesOrderRow>('sales_orders'),
      selectAll<OrderItemRow>('sales_order_items'),
      selectAll<{ id: string; name: string }>('buyers'),
      selectAll<{ id: string; code: string }>('warehouses'),
      selectAll<{ id: string; reference: string }>('transactions'),
    ]);

    const buyerNames = new Map(buyers.map((row) => [row.id, row.name]));
    const warehouseCodes = new Map(warehouses.map((row) => [row.id, row.code]));
    const references = new Map(transactions.map((row) => [row.id, row.reference]));

    return orders
      .map((order) => {
        const lines = items.filter((item) => item.order_id === order.id);
        const totalQuantity = lines.reduce((sum, line) => sum + Number(line.quantity), 0);
        const dispatchedQuantity = lines.reduce(
          (sum, line) => sum + Number(line.processed_quantity),
          0,
        );
        return {
          id: order.id,
          reference: order.reference,
          buyerId: order.buyer_id,
          buyerName: buyerNames.get(order.buyer_id) ?? 'Unknown customer',
          orderDate: order.order_date,
          expectedDispatchDate: order.expected_dispatch_date,
          sourceWarehouseId: order.source_warehouse_id,
          sourceWarehouseCode: order.source_warehouse_id
            ? (warehouseCodes.get(order.source_warehouse_id) ?? null)
            : null,
          status: order.status,
          lineCount: lines.length,
          totalQuantity,
          dispatchedQuantity,
          outstandingQuantity: totalQuantity - dispatchedQuantity,
          transactionId: order.transaction_id,
          transactionReference: order.transaction_id
            ? (references.get(order.transaction_id) ?? null)
            : null,
          createdAt: order.created_at,
          updatedAt: order.updated_at,
        };
      })
      .sort((a, b) =>
        a.orderDate === b.orderDate
          ? b.createdAt.localeCompare(a.createdAt)
          : b.orderDate.localeCompare(a.orderDate),
      );
  }

  async function loadSalesOrderDetail(id: string): Promise<SalesOrderDetail> {
    const summaries = await loadSalesOrderSummaries();
    const summary = summaries.find((order) => order.id === id);
    if (!summary) throw new BusinessError('Sales order not found.', 'NOT_FOUND');

    const { data: order, error } = await client
      .from('sales_orders')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new BusinessError(error.message);
    if (!order) throw new BusinessError('Sales order not found.', 'NOT_FOUND');

    const [items, events, products] = await Promise.all([
      selectAll<OrderItemRow>('sales_order_items'),
      client
        .from('order_events')
        .select('id, action, from_status, to_status, note, created_at')
        .eq('order_kind', 'sales_order')
        .eq('order_id', id)
        .order('created_at', { ascending: true }),
      selectAll<{ id: string; code: string; description_english: string; unit: string }>('products'),
    ]);

    if (events.error) throw new BusinessError(events.error.message);
    const productMap = new Map(products.map((product) => [product.id, product]));

    return {
      ...summary,
      customerReference: order.customer_reference,
      terms: order.terms,
      deliveryDetails: order.delivery_details,
      notes: order.notes,
      lines: items
        .filter((item) => item.order_id === id)
        .map((item) => {
          const product = productMap.get(item.product_id);
          return {
            id: item.id,
            productId: item.product_id,
            productCode: product?.code ?? '—',
            description: product?.description_english ?? 'Unknown product',
            unit: product?.unit ?? 'PCS',
            quantity: Number(item.quantity),
            unitPrice: item.unit_price === null ? null : Number(item.unit_price),
            processedQuantity: Number(item.processed_quantity),
            outstandingQuantity: Number(item.quantity) - Number(item.processed_quantity),
          };
        })
        .sort((a, b) => a.productCode.localeCompare(b.productCode)),
      history: (events.data ?? []).map((event) => ({
        id: event.id,
        action: event.action,
        fromStatus: event.from_status,
        toStatus: event.to_status,
        note: event.note,
        createdAt: event.created_at,
      })),
    };
  }

  async function loadPurchaseOrderSummaries(): Promise<PurchaseOrderSummary[]> {
    const [orders, items, suppliers, warehouses, transactions] = await Promise.all([
      selectAll<PurchaseOrderRow>('purchase_orders'),
      selectAll<OrderItemRow>('purchase_order_items'),
      selectAll<{ id: string; name: string }>('suppliers'),
      selectAll<{ id: string; code: string }>('warehouses'),
      selectAll<{ id: string; reference: string }>('transactions'),
    ]);

    const supplierNames = new Map(suppliers.map((row) => [row.id, row.name]));
    const warehouseCodes = new Map(warehouses.map((row) => [row.id, row.code]));
    const references = new Map(transactions.map((row) => [row.id, row.reference]));

    return orders
      .map((order) => {
        const lines = items.filter((item) => item.order_id === order.id);
        const totalQuantity = lines.reduce((sum, line) => sum + Number(line.quantity), 0);
        const receivedQuantity = lines.reduce(
          (sum, line) => sum + Number(line.processed_quantity),
          0,
        );
        return {
          id: order.id,
          reference: order.reference,
          supplierId: order.supplier_id,
          supplierName: supplierNames.get(order.supplier_id) ?? 'Unknown supplier',
          orderDate: order.order_date,
          expectedDeliveryDate: order.expected_delivery_date,
          destinationWarehouseId: order.destination_warehouse_id,
          destinationWarehouseCode: order.destination_warehouse_id
            ? (warehouseCodes.get(order.destination_warehouse_id) ?? null)
            : null,
          status: order.status,
          lineCount: lines.length,
          totalQuantity,
          receivedQuantity,
          outstandingQuantity: totalQuantity - receivedQuantity,
          transactionId: order.transaction_id,
          transactionReference: order.transaction_id
            ? (references.get(order.transaction_id) ?? null)
            : null,
          createdAt: order.created_at,
          updatedAt: order.updated_at,
        };
      })
      .sort((a, b) =>
        a.orderDate === b.orderDate
          ? b.createdAt.localeCompare(a.createdAt)
          : b.orderDate.localeCompare(a.orderDate),
      );
  }

  async function loadPurchaseOrderDetail(id: string): Promise<PurchaseOrderDetail> {
    const summaries = await loadPurchaseOrderSummaries();
    const summary = summaries.find((order) => order.id === id);
    if (!summary) throw new BusinessError('Purchase order not found.', 'NOT_FOUND');

    const { data: order, error } = await client
      .from('purchase_orders')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new BusinessError(error.message);
    if (!order) throw new BusinessError('Purchase order not found.', 'NOT_FOUND');

    const [items, events, products] = await Promise.all([
      selectAll<OrderItemRow>('purchase_order_items'),
      client
        .from('order_events')
        .select('id, action, from_status, to_status, note, created_at')
        .eq('order_kind', 'purchase_order')
        .eq('order_id', id)
        .order('created_at', { ascending: true }),
      selectAll<{ id: string; code: string; description_english: string; unit: string }>('products'),
    ]);

    if (events.error) throw new BusinessError(events.error.message);
    const productMap = new Map(products.map((product) => [product.id, product]));

    return {
      ...summary,
      terms: order.terms,
      notes: order.notes,
      lines: items
        .filter((item) => item.order_id === id)
        .map((item) => {
          const product = productMap.get(item.product_id);
          return {
            id: item.id,
            productId: item.product_id,
            productCode: product?.code ?? '—',
            description: product?.description_english ?? 'Unknown product',
            unit: product?.unit ?? 'PCS',
            quantity: Number(item.quantity),
            unitPrice: item.unit_price === null ? null : Number(item.unit_price),
            processedQuantity: Number(item.processed_quantity),
            outstandingQuantity: Number(item.quantity) - Number(item.processed_quantity),
          };
        })
        .sort((a, b) => a.productCode.localeCompare(b.productCode)),
      history: (events.data ?? []).map((event) => ({
        id: event.id,
        action: event.action,
        fromStatus: event.from_status,
        toStatus: event.to_status,
        note: event.note,
        createdAt: event.created_at,
      })),
    };
  }

  return {
    mode: 'supabase',

    async init(): Promise<void> {
      const { error } = await client.from('warehouses').select('id').limit(1);
      if (error) {
        throw new BusinessError(
          `Could not reach Supabase (${error.message}). Check the credentials, that the migrations have been applied, and that the signed-in user has a profiles row — see the README.`,
        );
      }
    },

    async listWarehouses(): Promise<Warehouse[]> {
      const rows = await selectAll<{
        id: string;
        code: string;
        name: string;
        location: string | null;
        is_active: boolean;
      }>('warehouses');
      return rows
        .map((row) => ({
          id: row.id,
          code: row.code,
          name: row.name,
          location: row.location,
          isActive: row.is_active,
        }))
        .sort((a, b) => a.code.localeCompare(b.code));
    },

    async listIdentifierTypes(): Promise<IdentifierType[]> {
      const rows = await selectAll<{
        id: string;
        key: string;
        label: string;
        sort_order: number;
      }>('identifier_types');
      return rows
        .map((row) => ({
          id: row.id,
          key: row.key,
          label: row.label,
          sortOrder: row.sort_order,
        }))
        .sort((a, b) => a.sortOrder - b.sortOrder);
    },

    async listProducts(): Promise<ProductRecord[]> {
      const { products, identifiers, links, images, types, warehouses } = await loadProductMap();
      const balances = await loadBalances();
      const supplierRows = await selectAll<{ id: string; name: string }>('suppliers');
      const supplierNames = new Map(supplierRows.map((row) => [row.id, row.name]));
      const typeMap = new Map(types.map((type) => [type.id, type]));

      return products
        .map((product) => {
          const stockByWarehouse = warehouses
            .filter((warehouse) => warehouse.isActive)
            .map((warehouse) => ({
              warehouseId: warehouse.id,
              warehouseCode: warehouse.code,
              warehouseName: warehouse.name,
              quantity: balances.get(`${product.id}:${warehouse.id}`) ?? 0,
            }));

          return {
            id: product.id,
            code: product.code,
            descriptionEnglish: product.description_english,
            descriptionSpanish: product.description_spanish,
            descriptionFrench: product.description_french,
            applicationBrand: product.application_brand,
            applicationModel: product.application_model,
            remarks: product.remarks,
            photoUrl: product.photo_url,
            category: product.category,
            unit: product.unit,
            brand: product.brand,
            vendor: product.vendor,
            lowStockThreshold: product.low_stock_threshold,
            lengthValue: product.length_value === null ? null : Number(product.length_value),
            breadthValue: product.breadth_value === null ? null : Number(product.breadth_value),
            heightValue: product.height_value === null ? null : Number(product.height_value),
            dimensionUnit: product.dimension_unit ?? 'cm',
            weightValue: product.weight_value === null ? null : Number(product.weight_value),
            weightUnit: product.weight_unit ?? 'kg',
            isActive: product.is_active,
            isDemo: product.is_demo,
            createdAt: product.created_at,
            updatedAt: product.updated_at,
            images: images
              .filter((row) => row.product_id === product.id)
              .sort(
                (a, b) => Number(b.is_master) - Number(a.is_master) || a.sort_order - b.sort_order,
              )
              .map((row) => ({
                id: row.id,
                productId: row.product_id,
                url: row.url,
                isMaster: row.is_master,
                sortOrder: row.sort_order,
                createdAt: row.created_at,
              })),
            identifiers: identifiers
              .filter((row) => row.product_id === product.id)
              .map((row) => {
                const type = typeMap.get(row.identifier_type_id);
                return {
                  id: row.id,
                  typeKey: type?.key ?? 'unknown',
                  typeLabel: type?.label ?? 'Unclassified',
                  value: row.value,
                };
              }),
            suppliers: links
              .filter((row) => row.product_id === product.id)
              .map((row) => ({
                id: row.id,
                supplierId: row.supplier_id,
                supplierName: supplierNames.get(row.supplier_id) ?? 'Unknown supplier',
                supplierPartNo: row.supplier_part_no,
                isPreferred: row.is_preferred,
              })),
            stockByWarehouse,
            totalStock: stockByWarehouse.reduce((sum, row) => sum + row.quantity, 0),
          };
        })
        .sort((a, b) => a.code.localeCompare(b.code));
    },

    getProduct: loadProduct,

    async saveProduct(input: ProductInput, id?: UUID): Promise<ProductRecord> {
      const { data, error } = await client.rpc('save_product', {
        p_payload: toProductPayload(input),
        p_product: id ?? null,
      });

      if (error) throw new BusinessError(error.message);
      const product = await loadProduct(data as string);
      if (!product) throw new BusinessError('Product could not be reloaded after saving.');
      return product;
    },


    async setProductActive(id: UUID, isActive: boolean): Promise<ProductRecord> {
      const { error } = await client.rpc('set_product_active', {
        p_product: id,
        p_active: isActive,
      });
      if (error) throw new BusinessError(error.message);
      const product = await loadProduct(id);
      if (!product) throw new BusinessError('Product could not be reloaded.', 'NOT_FOUND');
      return product;
    },

    async importProducts(inputs: ProductInput[]): Promise<ProductRecord[]> {
      if (inputs.length === 0) return [];
      const { data, error } = await client.rpc('import_products', {
        p_items: inputs.map(toProductPayload),
      });
      if (error) throw new BusinessError(error.message);

      const ids = (data ?? []).map((row: unknown) =>
        typeof row === 'string'
          ? row
          : ((row as { import_products?: string }).import_products ?? ''),
      );
      const products = await Promise.all(
        ids.filter(Boolean).map((id: string) => loadProduct(id)),
      );
      return products.filter((product): product is ProductRecord => product !== null);
    },

    // -- Sales orders --------------------------------------------------------

    listSalesOrders: loadSalesOrderSummaries,

    async getSalesOrder(id: UUID): Promise<SalesOrderDetail | null> {
      const orders = await loadSalesOrderSummaries();
      if (!orders.some((order) => order.id === id)) return null;
      return loadSalesOrderDetail(id);
    },

    async saveSalesOrder(input: SalesOrderInput, id?: UUID): Promise<SalesOrderDetail> {
      const { data, error } = await client.rpc('save_sales_order', {
        p_payload: {
          buyer_id: input.buyerId,
          order_date: input.orderDate,
          expected_dispatch_date: input.expectedDispatchDate ?? null,
          source_warehouse_id: input.sourceWarehouseId ?? null,
          customer_reference: input.customerReference ?? null,
          terms: input.terms ?? null,
          delivery_details: input.deliveryDetails ?? null,
          notes: input.notes ?? null,
          items: input.items.map((item) => ({
            product_id: item.productId,
            quantity: item.quantity,
            unit_price: item.unitPrice ?? null,
          })),
        },
        p_order: id ?? null,
      });
      if (error) throw new BusinessError(error.message);
      return loadSalesOrderDetail(data as string);
    },

    async submitSalesOrder(id: UUID): Promise<SalesOrderDetail> {
      const { error } = await client.rpc('submit_sales_order', { p_order: id });
      if (error) throw new BusinessError(error.message);
      return loadSalesOrderDetail(id);
    },

    async confirmSalesOrder(id: UUID): Promise<SalesOrderDetail> {
      const { error } = await client.rpc('confirm_sales_order', { p_order: id });
      if (error) throw new BusinessError(error.message);
      return loadSalesOrderDetail(id);
    },

    async cancelSalesOrder(id: UUID): Promise<SalesOrderDetail> {
      const { error } = await client.rpc('cancel_sales_order', { p_order: id });
      if (error) throw new BusinessError(error.message);
      return loadSalesOrderDetail(id);
    },

    async dispatchSalesOrder(id: UUID, input: OrderMovementInput): Promise<SalesOrderDetail> {
      const { error } = await client.rpc('dispatch_sales_order', {
        p_order: id,
        p_items: input.items.map((item) => ({
          product_id: item.productId,
          quantity: item.quantity,
        })),
      });
      if (error) throw new BusinessError(error.message);
      return loadSalesOrderDetail(id);
    },

    // -- Purchase orders -----------------------------------------------------

    listPurchaseOrders: loadPurchaseOrderSummaries,

    async getPurchaseOrder(id: UUID): Promise<PurchaseOrderDetail | null> {
      const orders = await loadPurchaseOrderSummaries();
      if (!orders.some((order) => order.id === id)) return null;
      return loadPurchaseOrderDetail(id);
    },

    async savePurchaseOrder(input: PurchaseOrderInput, id?: UUID): Promise<PurchaseOrderDetail> {
      const { data, error } = await client.rpc('save_purchase_order', {
        p_payload: {
          supplier_id: input.supplierId,
          order_date: input.orderDate,
          expected_delivery_date: input.expectedDeliveryDate ?? null,
          destination_warehouse_id: input.destinationWarehouseId ?? null,
          terms: input.terms ?? null,
          notes: input.notes ?? null,
          items: input.items.map((item) => ({
            product_id: item.productId,
            quantity: item.quantity,
            unit_price: item.unitPrice ?? null,
          })),
        },
        p_order: id ?? null,
      });
      if (error) throw new BusinessError(error.message);
      return loadPurchaseOrderDetail(data as string);
    },

    async submitPurchaseOrder(id: UUID): Promise<PurchaseOrderDetail> {
      const { error } = await client.rpc('submit_purchase_order', { p_order: id });
      if (error) throw new BusinessError(error.message);
      return loadPurchaseOrderDetail(id);
    },

    async placePurchaseOrder(id: UUID): Promise<PurchaseOrderDetail> {
      const { error } = await client.rpc('place_purchase_order', { p_order: id });
      if (error) throw new BusinessError(error.message);
      return loadPurchaseOrderDetail(id);
    },

    async cancelPurchaseOrder(id: UUID): Promise<PurchaseOrderDetail> {
      const { error } = await client.rpc('cancel_purchase_order', { p_order: id });
      if (error) throw new BusinessError(error.message);
      return loadPurchaseOrderDetail(id);
    },

    async receivePurchaseOrder(id: UUID, input: OrderMovementInput): Promise<PurchaseOrderDetail> {
      const { error } = await client.rpc('receive_purchase_order', {
        p_order: id,
        p_items: input.items.map((item) => ({
          product_id: item.productId,
          quantity: item.quantity,
        })),
      });
      if (error) throw new BusinessError(error.message);
      return loadPurchaseOrderDetail(id);
    },

    async getDemoSummary(): Promise<DemoDataSummary> {
      const { data, error } = await client.rpc('demo_data_summary');
      if (error) throw new BusinessError(error.message);
      const summary = (data ?? {}) as Partial<DemoDataSummary>;
      return {
        products: Number(summary.products ?? 0),
        suppliers: Number(summary.suppliers ?? 0),
        buyers: Number(summary.buyers ?? 0),
        transactions: Number(summary.transactions ?? 0),
        movements: Number(summary.movements ?? 0),
        documents: Number(summary.documents ?? 0),
        blockers: Array.isArray(summary.blockers) ? summary.blockers : [],
        details: {
          products: summary.details?.products ?? [],
          suppliers: summary.details?.suppliers ?? [],
          buyers: summary.details?.buyers ?? [],
          transactions: summary.details?.transactions ?? [],
          documents: summary.details?.documents ?? [],
        },
      };
    },

    async removeDemoData(): Promise<DemoRemovalResult> {
      const { data, error } = await client.rpc('remove_demo_data');
      if (error) throw new BusinessError(error.message);
      const result = (data ?? {}) as Partial<DemoRemovalResult>;
      return {
        products: Number(result.products ?? 0),
        suppliers: Number(result.suppliers ?? 0),
        buyers: Number(result.buyers ?? 0),
        transactions: Number(result.transactions ?? 0),
        movements: Number(result.movements ?? 0),
        documents: Number(result.documents ?? 0),
      };
    },

    async exportBackup(): Promise<string> {
      throw new BusinessError(
        'Cloud backups must be taken from the Supabase dashboard or with the Supabase CLI before removing demo data.',
        'BACKUP_REQUIRED',
      );
    },

    async listSuppliers(): Promise<Supplier[]> {
      const rows = await selectAll<Record<string, unknown>>('suppliers');
      return rows
        .map((row) => ({
          id: row.id as string,
          name: row.name as string,
          contactName: (row.contact_name as string | null) ?? null,
          email: (row.email as string | null) ?? null,
          phone: (row.phone as string | null) ?? null,
          country: row.country as string,
          address: (row.address as string | null) ?? null,
          notes: (row.notes as string | null) ?? null,
          isDemo: Boolean(row.is_demo),
          createdAt: row.created_at as string,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    async saveSupplier(input: SupplierInput, id?: UUID): Promise<Supplier> {
      const payload = {
        ...(id ? { id } : {}),
        name: input.name,
        contact_name: input.contactName ?? null,
        email: input.email ?? null,
        phone: input.phone ?? null,
        country: input.country,
        address: input.address ?? null,
        notes: input.notes ?? null,
      };
      const { data, error } = await client
        .from('suppliers')
        .upsert(payload)
        .select('*')
        .single();
      if (error) throw new BusinessError(error.message);
      return {
        id: data.id,
        name: data.name,
        contactName: data.contact_name,
        email: data.email,
        phone: data.phone,
        country: data.country,
        address: data.address,
        notes: data.notes,
        isDemo: Boolean(data.is_demo),
        createdAt: data.created_at,
      };
    },

    async listBuyers(): Promise<Buyer[]> {
      const rows = await selectAll<Record<string, unknown>>('buyers');
      return rows
        .map((row) => ({
          id: row.id as string,
          name: row.name as string,
          contactName: (row.contact_name as string | null) ?? null,
          email: (row.email as string | null) ?? null,
          phone: (row.phone as string | null) ?? null,
          country: row.country as string,
          address: (row.address as string | null) ?? null,
          notes: (row.notes as string | null) ?? null,
          isDemo: Boolean(row.is_demo),
          createdAt: row.created_at as string,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    async saveBuyer(input: BuyerInput, id?: UUID): Promise<Buyer> {
      const payload = {
        ...(id ? { id } : {}),
        name: input.name,
        contact_name: input.contactName ?? null,
        email: input.email ?? null,
        phone: input.phone ?? null,
        country: input.country,
        address: input.address ?? null,
        notes: input.notes ?? null,
      };
      const { data, error } = await client.from('buyers').upsert(payload).select('*').single();
      if (error) throw new BusinessError(error.message);
      return {
        id: data.id,
        name: data.name,
        contactName: data.contact_name,
        email: data.email,
        phone: data.phone,
        country: data.country,
        address: data.address,
        notes: data.notes,
        isDemo: Boolean(data.is_demo),
        createdAt: data.created_at,
      };
    },

    async listInventory(): Promise<InventoryRow[]> {
      const [products, balances, warehouses] = await Promise.all([
        selectAll<ProductRow>('products'),
        loadBalances(),
        selectAll<{ id: string; code: string; is_active: boolean }>('warehouses'),
      ]);

      return products
        .map((product) => {
          const byWarehouse = warehouses
            .filter((warehouse) => warehouse.is_active)
            .map((warehouse) => ({
              warehouseId: warehouse.id,
              quantity: balances.get(`${product.id}:${warehouse.id}`) ?? 0,
            }));

          return {
            productId: product.id,
            code: product.code,
            description: product.description_english,
            unit: product.unit,
            brand: product.brand,
            lowStockThreshold: product.low_stock_threshold,
            total: byWarehouse.reduce((sum, row) => sum + row.quantity, 0),
            byWarehouse,
          };
        })
        .sort((a, b) => a.code.localeCompare(b.code));
    },

    async listMovements(filter?: MovementFilter): Promise<MovementRecord[]> {
      // Running balances come from a SQL window function so the ledger view is
      // correct in cloud mode too, including when filtering by movement type.
      const { data, error } = await client.rpc('list_inventory_movements', {
        p_product: filter?.productId ?? null,
        p_warehouse: filter?.warehouseId ?? null,
        p_type: filter?.type ?? null,
        p_limit: filter?.limit ?? 200,
      });

      if (error) throw new BusinessError(error.message);

      return (data ?? []).map((row: Record<string, unknown>) => ({
        id: row.id as string,
        productId: row.product_id as string,
        productCode: (row.product_code as string) ?? '—',
        description: (row.description as string) ?? 'Unknown product',
        warehouseId: row.warehouse_id as string,
        warehouseCode: (row.warehouse_code as string) ?? '—',
        warehouseName: (row.warehouse_name as string) ?? 'Unknown warehouse',
        movementType: row.movement_type as MovementRecord['movementType'],
        quantityDelta: Number(row.quantity_delta),
        balanceAfter: Number(row.balance_after),
        transactionId: (row.transaction_id as string | null) ?? null,
        transactionReference: (row.transaction_reference as string | null) ?? null,
        transactionType: (row.transaction_type as MovementRecord['transactionType']) ?? null,
        note: (row.note as string | null) ?? null,
        createdAt: row.created_at as string,
      }));
    },

    async listTransactions(filter?: TransactionFilter): Promise<TransactionSummary[]> {
      const rows = await loadSummaries({
        type: filter?.type,
        status: filter?.status,
        limit: filter?.limit ?? 200,
      });

      const category = filter?.category ? normalizeCode(filter.category) : '';
      const query = filter?.search ? normalizeSearch(filter.search) : '';
      if (!category && !query) return rows;

      const [products, identifiers, supplierLinks] = await Promise.all([
        selectAll<{ id: string; code: string; category: string | null }>('products'),
        selectAll<{ product_id: string; value: string }>('product_identifiers'),
        selectAll<{ product_id: string; supplier_part_no: string }>('product_suppliers'),
      ]);

      const productByCode = new Map(products.map((product) => [normalizeSearch(product.code), product]));
      const categoryProductIds = category
        ? new Set(
            products
              .filter((product) => product.category && normalizeCode(product.category) === category)
              .map((product) => product.id),
          )
        : null;

      const identifierProductIds = new Set(
        identifiers
          .filter((identifier) => normalizeSearch(identifier.value).includes(query))
          .map((identifier) => identifier.product_id),
      );
      const supplierProductIds = new Set(
        supplierLinks
          .filter((link) => normalizeSearch(link.supplier_part_no).includes(query))
          .map((link) => link.product_id),
      );

      return rows.filter((row) => {
        if (categoryProductIds) {
          const inCategory = row.lines.some((line) => {
            const product = productByCode.get(normalizeSearch(line.productCode));
            return product ? categoryProductIds.has(product.id) : false;
          });
          if (!inCategory) return false;
        }

        if (!query) return true;

        if (normalizeSearch(row.reference).includes(query)) return true;
        if (normalizeSearch(row.partyName ?? '').includes(query)) return true;

        return row.lines.some((line) => {
          if (normalizeSearch(line.productCode).includes(query)) return true;
          if (normalizeSearch(line.description).includes(query)) return true;
          const product = productByCode.get(normalizeSearch(line.productCode));
          if (!product) return false;
          return identifierProductIds.has(product.id) || supplierProductIds.has(product.id);
        });
      });
    },

    getTransaction: loadTransaction,

    async createTransaction(input: TransactionInput): Promise<TransactionDetail> {
      const { data, error } = await client.rpc('create_transaction', {
        p_type: input.type,
        p_date: input.transactionDate,
        p_supplier: input.supplierId ?? null,
        p_buyer: input.buyerId ?? null,
        p_source_warehouse: input.sourceWarehouseId ?? null,
        p_destination_warehouse: input.destinationWarehouseId ?? null,
        p_notes: input.notes ?? null,
        p_items: input.items.map((item) => ({
          product_id: item.productId,
          quantity: item.quantity,
        })),
      });
      if (error) throw new BusinessError(error.message);
      const detail = await loadTransaction(data as string);
      if (!detail) throw new BusinessError('Transaction could not be reloaded after saving.');
      return detail;
    },

    receiveTransaction: (id) => runStockEvent('receive_purchase', id),
    dispatchTransaction: (id) => runStockEvent('dispatch_sale', id),
    completeTransfer: (id) => runStockEvent('complete_transfer', id),
    cancelTransaction: (id) => runStockEvent('cancel_transaction', id),

    async createAdjustment(input: AdjustmentInput): Promise<TransactionDetail> {
      const { data, error } = await client.rpc('create_transaction', {
        p_type: 'adjustment',
        p_date: input.transactionDate,
        p_supplier: null,
        p_buyer: null,
        p_source_warehouse: null,
        p_destination_warehouse: input.warehouseId,
        p_notes: input.notes,
        p_items: input.items.map((item) => ({
          product_id: item.productId,
          quantity: item.quantity,
        })),
      });
      if (error) throw new BusinessError(error.message);
      const detail = await loadTransaction(data as string);
      if (!detail) throw new BusinessError('Adjustment could not be reloaded after saving.');
      return detail;
    },

    async listDocuments(): Promise<DocumentRecord[]> {
      const { data, error } = await client
        .from('documents')
        .select(
          'id, transaction_id, file_name, file_type, file_size, storage_path, is_placeholder, notes, uploaded_at, transactions(reference)',
        )
        .order('uploaded_at', { ascending: false });

      if (error) throw new BusinessError(error.message);

      return (data ?? []).map((row: Record<string, unknown>) => {
        const transaction = row.transactions as { reference: string } | null;
        return {
          id: row.id as string,
          transactionId: row.transaction_id as string,
          transactionReference: transaction?.reference ?? '—',
          fileName: row.file_name as string,
          fileType: row.file_type as string,
          fileSize: Number(row.file_size),
          storagePath: (row.storage_path as string | null) ?? null,
          isPlaceholder: Boolean(row.is_placeholder),
          notes: (row.notes as string | null) ?? null,
          uploadedAt: row.uploaded_at as string,
        };
      });
    },

    async uploadDocument(input): Promise<DocumentRecord> {
      const validationError = validateDocumentFile(input.file);
      if (validationError) throw new BusinessError(validationError, 'INVALID_FILE');

      const transaction = await loadTransaction(input.transactionId);
      if (!transaction) throw new BusinessError('Transaction not found.', 'NOT_FOUND');

      const safeName = input.file.name.replace(/[^A-Za-z0-9._-]/g, '_');
      const objectKey = `${input.transactionId}/${newId()}-${safeName}`;

      const { error: uploadError } = await client.storage
        .from(DOCUMENT_BUCKET)
        .upload(objectKey, input.file, { upsert: false, contentType: input.file.type });

      if (uploadError) {
        throw new BusinessError(`Upload failed: ${uploadError.message}`);
      }

      const { error: insertError } = await client.from('documents').insert({
        transaction_id: input.transactionId,
        file_name: input.file.name,
        file_type: input.file.type || 'application/octet-stream',
        file_size: input.file.size,
        storage_path: objectKey,
        is_placeholder: false,
        notes: input.notes ?? null,
      });

      if (insertError) {
        await client.storage.from(DOCUMENT_BUCKET).remove([objectKey]);
        throw new BusinessError(`The file uploaded but its record could not be saved: ${insertError.message}`);
      }

      const documents = await client
        .from('documents')
        .select('*')
        .eq('transaction_id', input.transactionId)
        .eq('storage_path', objectKey)
        .single();

      if (documents.error || !documents.data) {
        throw new BusinessError(
          `The file was uploaded but could not be read back: ${documents.error?.message ?? 'unknown error'}`,
        );
      }

      const row = documents.data;
      return {
        id: row.id,
        transactionId: row.transaction_id,
        transactionReference: transaction.reference,
        fileName: row.file_name,
        fileType: row.file_type,
        fileSize: Number(row.file_size),
        storagePath: row.storage_path,
        isPlaceholder: row.is_placeholder,
        notes: row.notes,
        uploadedAt: row.uploaded_at,
      };
    },

    async deleteDocument(id: UUID): Promise<void> {
      const { data, error } = await client
        .from('documents')
        .select('id, storage_path, is_placeholder')
        .eq('id', id)
        .maybeSingle();

      if (error) throw new BusinessError(error.message);
      if (!data) throw new BusinessError('Document not found.', 'NOT_FOUND');

      if (data.storage_path) {
        const { error: removeError } = await client.storage
          .from(DOCUMENT_BUCKET)
          .remove([data.storage_path]);
        if (removeError) throw new BusinessError(`Could not remove the stored file: ${removeError.message}`);
      }

      const { error: deleteError } = await client.from('documents').delete().eq('id', id);
      if (deleteError) throw new BusinessError(deleteError.message);
    },

    async getDocumentUrl(id: UUID): Promise<string> {
      const { data, error } = await client
        .from('documents')
        .select('id, storage_path, is_placeholder')
        .eq('id', id)
        .maybeSingle();

      if (error) throw new BusinessError(error.message);
      if (!data) throw new BusinessError('Document not found.', 'NOT_FOUND');
      if (data.is_placeholder || !data.storage_path) {
        throw new BusinessError(
          'This is a placeholder attachment from the sample data. Upload a real file to open it.',
          'PLACEHOLDER_DOCUMENT',
        );
      }

      // Private bucket: a short-lived signed URL, never a public link.
      const { data: signed, error: signError } = await client.storage
        .from(DOCUMENT_BUCKET)
        .createSignedUrl(data.storage_path, 120);

      if (signError || !signed) {
        throw new BusinessError(`Could not create a secure link: ${signError?.message ?? 'unknown error'}`);
      }
      return signed.signedUrl;
    },

    async searchByIdentifier(query: string): Promise<IdentifierSearchResult> {
      const normalized = query.trim().toUpperCase();
      if (!normalized) {
        return { query, normalized, products: [], transactions: [] };
      }

      const { data, error } = await client.rpc('search_identifiers', { p_query: query });
      if (error) throw new BusinessError(error.message);

      const rows = (data ?? []) as {
        product_id: string;
        source: IdentifierMatch['matches'][number]['source'];
        type_key: string;
        type_label: string;
        matched_value: string;
        supplier_name: string | null;
      }[];

      const productIds = Array.from(new Set(rows.map((row) => row.product_id)));
      if (productIds.length === 0) {
        return { query, normalized, products: [], transactions: [] };
      }

      const { data: productRows, error: productError } = await client
        .from('products')
        .select('id, code, description_english, unit, brand, photo_url')
        .in('id', productIds);

      if (productError) throw new BusinessError(productError.message);

      const products: IdentifierMatch[] = (productRows ?? []).map((product) => ({
        productId: product.id,
        code: product.code,
        descriptionEnglish: product.description_english,
        unit: product.unit,
        brand: product.brand,
        photoUrl: product.photo_url ?? null,
        matches: rows
          .filter((row) => row.product_id === product.id)
          .map((row) => ({
            source: row.source,
            typeKey: row.type_key,
            typeLabel: row.type_label,
            value: row.matched_value,
            supplierName: row.supplier_name ?? undefined,
          })),
      }));

      const { data: itemRows, error: itemError } = await client
        .from('transaction_items')
        .select('transaction_id')
        .in('product_id', productIds);

      if (itemError) throw new BusinessError(itemError.message);

      const transactionIds = Array.from(
        new Set((itemRows ?? []).map((row) => row.transaction_id as string)),
      );
      const transactions = await loadSummaries({ ids: transactionIds, limit: 500 });

      return {
        query,
        normalized,
        products: products.sort((a, b) => a.code.localeCompare(b.code)),
        transactions,
      };
    },

    async searchByReference(query: string): Promise<TransactionSummary[]> {
      const normalized = query.trim().toUpperCase();
      if (!normalized) return [];
      return loadSummaries({ referencePrefix: normalized, limit: 100 });
    },

    async getDashboard(): Promise<DashboardData> {
      const [inventory, transactions, movements, draftCount, salesOrders, purchaseOrders, recentEvents] =
        await Promise.all([
          this.listInventory(),
          this.listTransactions({ limit: 6 }),
          this.listMovements({ limit: 8 }),
          client
            .from('transactions')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'draft'),
          this.listSalesOrders(),
          this.listPurchaseOrders(),
          client
            .from('order_events')
            .select('id, order_kind, order_id, action, created_at')
            .in('action', ['confirmed', 'ordered'])
            .order('created_at', { ascending: false })
            .limit(5),
        ]);

      const warehouses = await this.listWarehouses();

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

      const recentlyConfirmedOrders = (recentEvents.data ?? []).map((event) => {
        if (event.order_kind === 'sales_order') {
          const order = salesOrders.find((row) => row.id === event.order_id);
          return {
            id: event.order_id,
            kind: 'sales_order' as const,
            reference: order?.reference ?? '—',
            partyName: order?.buyerName ?? 'Unknown customer',
            confirmedAt: event.created_at,
          };
        }
        const order = purchaseOrders.find((row) => row.id === event.order_id);
        return {
          id: event.order_id,
          kind: 'purchase_order' as const,
          reference: order?.reference ?? '—',
          partyName: order?.supplierName ?? 'Unknown supplier',
          confirmedAt: event.created_at,
        };
      });

      return {
        totalProducts: inventory.length,
        totalStock: inventory.reduce((sum, row) => sum + row.total, 0),
        draftCount: draftCount.count ?? 0,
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
        warehouseStock: warehouses
          .filter((warehouse) => warehouse.isActive)
          .map((warehouse) => ({
            warehouseId: warehouse.id,
            code: warehouse.code,
            name: warehouse.name,
            location: warehouse.location,
            quantity: inventory.reduce(
              (sum, row) =>
                sum + (row.byWarehouse.find((w) => w.warehouseId === warehouse.id)?.quantity ?? 0),
              0,
            ),
            productCount: inventory.filter(
              (row) =>
                (row.byWarehouse.find((w) => w.warehouseId === warehouse.id)?.quantity ?? 0) > 0,
            ).length,
          })),
        lowStock: inventory
          .filter((row) => row.lowStockThreshold > 0 && row.total <= row.lowStockThreshold)
          .map((row) => ({
            productId: row.productId,
            code: row.code,
            description: row.description,
            total: row.total,
            threshold: row.lowStockThreshold,
          }))
          .sort((a, b) => a.total - b.total),
        recentTransactions: transactions,
        recentMovements: movements,
      };
    },
  };
}


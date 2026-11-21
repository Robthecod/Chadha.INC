import type { DataAdapter } from '@/data/adapter';
import type {
  OrderEventView,
  OrderLineView,
  PurchaseOrderStatus,
  SalesOrderStatus,
} from '@/types/domain';

/**
 * The sales and purchase screens share one shape so the list, form and detail
 * components stay single-source. Each factory maps that shape onto the real
 * adapter methods, keeping the two workflows distinct where they differ
 * (dispatch vs goods receipt, customer vs supplier).
 */

export type OrderKind = 'sales' | 'purchase';
export type OrderStatus = SalesOrderStatus | PurchaseOrderStatus;

export interface NormalizedOrderSummary {
  id: string;
  reference: string;
  partyId: string;
  partyName: string;
  orderDate: string;
  expectedDate: string | null;
  warehouseId: string | null;
  warehouseCode: string | null;
  status: OrderStatus;
  lineCount: number;
  totalQuantity: number;
  processedQuantity: number;
  outstandingQuantity: number;
  transactionId: string | null;
  transactionReference: string | null;
  createdAt: string;
}

export interface NormalizedOrderDetail extends NormalizedOrderSummary {
  terms: string | null;
  notes: string | null;
  customerReference: string | null;
  deliveryDetails: string | null;
  lines: OrderLineView[];
  history: OrderEventView[];
}

export interface OrderFormInput {
  partyId: string;
  orderDate: string;
  expectedDate: string | null;
  warehouseId: string | null;
  customerReference: string | null;
  terms: string | null;
  notes: string | null;
  items: { productId: string; quantity: number; unitPrice: number | null }[];
}

export interface OrderMovement {
  items: { productId: string; quantity: number }[];
}

export interface OrderApi {
  kind: OrderKind;
  /** Singular noun used in messages. */
  noun: string;
  partyLabel: string;
  dateLabel: string;
  expectedLabel: string;
  warehouseLabel: string;
  warehouseHint: string;
  referenceVerb: string;
  listOrders(): Promise<NormalizedOrderSummary[]>;
  getOrder(id: string): Promise<NormalizedOrderDetail | null>;
  saveOrder(input: OrderFormInput, id?: string): Promise<void>;
  submitOrder(id: string): Promise<void>;
  /** Sales: confirm. Purchase: place with the vendor. */
  advanceOrder(id: string): Promise<void>;
  cancelOrder(id: string): Promise<void>;
  /** Sales: dispatch. Purchase: goods receipt. */
  moveOrder(id: string, movement: OrderMovement): Promise<void>;
}

export const orderStatusLabel: Record<string, string> = {
  draft: 'Draft',
  pending_confirmation: 'Pending confirmation',
  confirmed: 'Confirmed',
  ordered: 'Ordered',
  partially_dispatched: 'Partially dispatched',
  partially_received: 'Partially received',
  completed: 'Completed',
  received: 'Received',
  cancelled: 'Cancelled',
};

export function salesOrderApi(db: DataAdapter): OrderApi {
  return {
    kind: 'sales',
    noun: 'sales order',
    partyLabel: 'Customer',
    dateLabel: 'Order date',
    expectedLabel: 'Expected dispatch',
    warehouseLabel: 'Dispatch warehouse',
    warehouseHint: 'Stock leaves this warehouse only when a dispatch is recorded.',
    referenceVerb: 'Sales order',
    async listOrders() {
      const orders = await db.listSalesOrders();
      return orders.map((order) => ({
        id: order.id,
        reference: order.reference,
        partyId: order.buyerId,
        partyName: order.buyerName,
        orderDate: order.orderDate,
        expectedDate: order.expectedDispatchDate,
        warehouseId: order.sourceWarehouseId,
        warehouseCode: order.sourceWarehouseCode,
        status: order.status,
        lineCount: order.lineCount,
        totalQuantity: order.totalQuantity,
        processedQuantity: order.dispatchedQuantity,
        outstandingQuantity: order.outstandingQuantity,
        transactionId: order.transactionId,
        transactionReference: order.transactionReference,
        createdAt: order.createdAt,
      }));
    },
    async getOrder(id) {
      const order = await db.getSalesOrder(id);
      if (!order) return null;
      return {
        id: order.id,
        reference: order.reference,
        partyId: order.buyerId,
        partyName: order.buyerName,
        orderDate: order.orderDate,
        expectedDate: order.expectedDispatchDate,
        warehouseId: order.sourceWarehouseId,
        warehouseCode: order.sourceWarehouseCode,
        status: order.status,
        lineCount: order.lineCount,
        totalQuantity: order.totalQuantity,
        processedQuantity: order.dispatchedQuantity,
        outstandingQuantity: order.outstandingQuantity,
        transactionId: order.transactionId,
        transactionReference: order.transactionReference,
        createdAt: order.createdAt,
        terms: order.terms,
        notes: order.notes,
        customerReference: order.customerReference,
        deliveryDetails: order.deliveryDetails,
        lines: order.lines,
        history: order.history,
      };
    },
    async saveOrder(input, id) {
      await db.saveSalesOrder(
        {
          buyerId: input.partyId,
          orderDate: input.orderDate,
          expectedDispatchDate: input.expectedDate,
          sourceWarehouseId: input.warehouseId,
          customerReference: input.customerReference,
          terms: input.terms,
          deliveryDetails: input.notes,
          notes: input.notes,
          items: input.items,
        },
        id,
      );
    },
    async submitOrder(id) {
      await db.submitSalesOrder(id);
    },
    async advanceOrder(id) {
      await db.confirmSalesOrder(id);
    },
    async cancelOrder(id) {
      await db.cancelSalesOrder(id);
    },
    async moveOrder(id, movement) {
      await db.dispatchSalesOrder(id, movement);
    },
  };
}

export function purchaseOrderApi(db: DataAdapter): OrderApi {
  return {
    kind: 'purchase',
    noun: 'purchase order',
    partyLabel: 'Supplier',
    dateLabel: 'Order date',
    expectedLabel: 'Expected delivery',
    warehouseLabel: 'Destination warehouse',
    warehouseHint: 'Stock enters this warehouse only when a receipt is recorded.',
    referenceVerb: 'Purchase order',
    async listOrders() {
      const orders = await db.listPurchaseOrders();
      return orders.map((order) => ({
        id: order.id,
        reference: order.reference,
        partyId: order.supplierId,
        partyName: order.supplierName,
        orderDate: order.orderDate,
        expectedDate: order.expectedDeliveryDate,
        warehouseId: order.destinationWarehouseId,
        warehouseCode: order.destinationWarehouseCode,
        status: order.status,
        lineCount: order.lineCount,
        totalQuantity: order.totalQuantity,
        processedQuantity: order.receivedQuantity,
        outstandingQuantity: order.outstandingQuantity,
        transactionId: order.transactionId,
        transactionReference: order.transactionReference,
        createdAt: order.createdAt,
      }));
    },
    async getOrder(id) {
      const order = await db.getPurchaseOrder(id);
      if (!order) return null;
      return {
        id: order.id,
        reference: order.reference,
        partyId: order.supplierId,
        partyName: order.supplierName,
        orderDate: order.orderDate,
        expectedDate: order.expectedDeliveryDate,
        warehouseId: order.destinationWarehouseId,
        warehouseCode: order.destinationWarehouseCode,
        status: order.status,
        lineCount: order.lineCount,
        totalQuantity: order.totalQuantity,
        processedQuantity: order.receivedQuantity,
        outstandingQuantity: order.outstandingQuantity,
        transactionId: order.transactionId,
        transactionReference: order.transactionReference,
        createdAt: order.createdAt,
        terms: order.terms,
        notes: order.notes,
        customerReference: null,
        deliveryDetails: null,
        lines: order.lines,
        history: order.history,
      };
    },
    async saveOrder(input, id) {
      await db.savePurchaseOrder(
        {
          supplierId: input.partyId,
          orderDate: input.orderDate,
          expectedDeliveryDate: input.expectedDate,
          destinationWarehouseId: input.warehouseId,
          terms: input.terms,
          notes: input.notes,
          items: input.items,
        },
        id,
      );
    },
    async submitOrder(id) {
      await db.submitPurchaseOrder(id);
    },
    async advanceOrder(id) {
      await db.placePurchaseOrder(id);
    },
    async cancelOrder(id) {
      await db.cancelPurchaseOrder(id);
    },
    async moveOrder(id, movement) {
      await db.receivePurchaseOrder(id, movement);
    },
  };
}

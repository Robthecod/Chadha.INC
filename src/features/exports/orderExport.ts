import type { Company, OrderLineView } from '@/types/domain';
import type { NormalizedOrderDetail } from '@/features/orders/orderApi';
import { formatDate } from '@/lib/format';
import { safeFileName, type ExportSpec } from './download';

/**
 * Column set taken from the supplied sales-order reference (test.docx):
 * SR NO, DESC, VEHICLES, QTY, UNIT, RATE, PHOTO, REMARK, PACKAGING.
 * The PHOTO column carries the product image when the user asks for photos.
 */
const SALES_COLUMNS = [
  { header: 'SR NO', width: 0.6, align: 'center' as const },
  { header: 'DESC', width: 3.4 },
  { header: 'VEHICLES', width: 1.6 },
  { header: 'QTY', width: 0.8, align: 'right' as const },
  { header: 'UNIT', width: 0.7 },
  { header: 'RATE', width: 1, align: 'right' as const },
  { header: 'PHOTO', width: 0.8 },
  { header: 'REMARK', width: 1.6 },
  { header: 'PACKAGING', width: 1.2 },
];

const PURCHASE_COLUMNS = [
  { header: 'SR NO', width: 0.6, align: 'center' as const },
  { header: 'DESC', width: 3.4 },
  { header: 'VEHICLES', width: 1.6 },
  { header: 'QTY', width: 0.8, align: 'right' as const },
  { header: 'UNIT', width: 0.7 },
  { header: 'RATE', width: 1, align: 'right' as const },
  { header: 'PHOTO', width: 0.9 },
  { header: 'AMOUNT', width: 1.1, align: 'right' as const },
  { header: 'REMARK', width: 1.8 },
];

function letterhead(company: Company | null): string[] {
  if (!company) return ['Chadha INC'];
  return [
    company.name,
    ...(company.address ? company.address.split('\n') : []),
    ...(company.gstin ? [`GSTIN: ${company.gstin}`] : []),
    ...(company.phone || company.email
      ? [[company.phone, company.email].filter(Boolean).join(' · ')]
      : []),
  ];
}

function lineCells(line: OrderLineView, index: number) {
  return [
    String(index + 1),
    line.description,
    '',
    line.quantity,
    line.unit,
    line.unitPrice === null ? '' : line.unitPrice,
  ];
}

export function buildOrderExportSpec({
  order,
  company,
  kind,
  photos = {},
  includePhotos = false,
}: {
  order: NormalizedOrderDetail;
  company: Company | null;
  kind: 'sales' | 'purchase';
  /** Product photo URL per product id. */
  photos?: Record<string, string | null>;
  includePhotos?: boolean;
}): ExportSpec {
  const sales = kind === 'sales';
  const columns = sales ? SALES_COLUMNS : PURCHASE_COLUMNS;

  const rows = order.lines.map((line, index) => {
    const cells = lineCells(line, index);
    if (sales) {
      return [...cells, '', order.notes ?? '', ''];
    }
    const amount =
      line.unitPrice === null ? '' : Math.round(line.unitPrice * line.quantity * 100) / 100;
    return [...cells, '', amount, order.notes ?? ''];
  });

  const meta: [string, string][] = [
    [sales ? 'Supplier name' : 'Supplier', order.partyName],
    [sales ? 'Address / contact person' : 'Order date', sales ? '—' : formatDate(order.orderDate)],
    ['Mobile number', '—'],
    ['PO number details', order.customerReference ?? order.reference],
    [sales ? 'Approximate delivery date' : 'Expected delivery', order.expectedDate ? formatDate(order.expectedDate) : '—'],
    [sales ? 'Delivery by and up to' : 'Destination warehouse', sales ? '—' : order.warehouseCode ?? '—'],
    ['Company', company?.name ?? order.companyName ?? '—'],
  ];

  return {
    title: sales ? 'Sales Order' : 'Purchase Order',
    subtitle: `${order.reference} · ${formatDate(order.orderDate)}`,
    letterhead: letterhead(company),
    meta,
    columns,
    rows,
    includePhotos,
    photoColumn: 6,
    rowPhotos: order.lines.map((line) => photos[line.productId] ?? null),
    footer: [
      ...(order.terms ? [`Terms: ${order.terms}`] : []),
      ...(order.deliveryDetails ? [`Delivery: ${order.deliveryDetails}`] : []),
      ...(order.notes ? [`Supplier remarks: ${order.notes}`] : []),
      `Total quantity: ${order.totalQuantity}`,
      order.status === 'cancelled' ? 'This order is cancelled.' : '',
    ].filter(Boolean),
    fileName: safeFileName(`${order.reference}-${sales ? 'sales-order' : 'purchase-order'}`),
  };
}

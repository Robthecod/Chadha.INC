import type { TransactionType } from '@/types/domain';

export const referencePrefix: Record<TransactionType, string> = {
  purchase: 'PUR',
  sale: 'SAL',
  transfer: 'TRF',
  adjustment: 'ADJ',
};

/**
 * Reference format: PREFIX-YYYY-NNNN (e.g. PUR-2026-0042).
 * The chronological sequence is per type and per calendar year.
 */
export function buildReference(type: TransactionType, year: number, sequence: number): string {
  return `${referencePrefix[type]}-${year}-${String(sequence).padStart(4, '0')}`;
}

export function referenceYear(transactionDate: string): number {
  return Number(transactionDate.slice(0, 4));
}

/** Order references are separate sequences from stock transactions. */
export const orderReferencePrefix = { sales_order: 'SO', purchase_order: 'PO' } as const;

export function buildOrderReference(
  kind: keyof typeof orderReferencePrefix,
  year: number,
  sequence: number,
): string {
  return `${orderReferencePrefix[kind]}-${year}-${String(sequence).padStart(4, '0')}`;
}


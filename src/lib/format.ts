import type { MovementType, TransactionStatus, TransactionType } from '@/types/domain';

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = value.length <= 10 ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${formatDate(value)}, ${date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

export function relativeDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const diffDays = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;
  return formatDate(value);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-IN').format(value);
}

export function formatQuantity(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${formatNumber(Math.abs(value))}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const transactionTypeLabel: Record<TransactionType, string> = {
  purchase: 'Purchase',
  sale: 'Sale',
  transfer: 'Transfer',
  adjustment: 'Adjustment',
};

export const statusLabel: Record<TransactionStatus, string> = {
  draft: 'Draft',
  partially_received: 'Partially received',
  received: 'Received',
  partially_dispatched: 'Partially dispatched',
  dispatched: 'Dispatched',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const movementTypeLabel: Record<MovementType, string> = {
  receipt: 'Receipt',
  issue: 'Issue',
  transfer_in: 'Transfer in',
  transfer_out: 'Transfer out',
  adjustment: 'Adjustment',
};

export const movementDirection: Record<MovementType, 'in' | 'out'> = {
  receipt: 'in',
  issue: 'out',
  transfer_in: 'in',
  transfer_out: 'out',
  adjustment: 'in', // display uses the sign of quantityDelta
};

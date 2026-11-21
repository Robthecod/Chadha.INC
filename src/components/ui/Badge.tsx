import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { statusLabel, transactionTypeLabel } from '@/lib/format';
import type { TransactionStatus, TransactionType } from '@/types/domain';

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'outline';

const tones: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
  success: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  warning: 'bg-amber-50 text-amber-900 border-amber-200',
  danger: 'bg-rose-50 text-rose-900 border-rose-200',
  info: 'bg-accent-50 text-accent-800 border-accent-200',
  outline: 'bg-white text-slate-600 border-slate-300',
};

export function Badge({
  tone = 'neutral',
  children,
  className,
  dot = false,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded border px-1.5 py-0.5 text-[13px] font-medium leading-4',
        tones[tone],
        className,
      )}
    >
      {dot ? <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" /> : null}
      {children}
    </span>
  );
}

const statusTones: Record<TransactionStatus, Tone> = {
  draft: 'neutral',
  partially_received: 'warning',
  received: 'success',
  partially_dispatched: 'warning',
  dispatched: 'info',
  completed: 'success',
  cancelled: 'danger',
};

export function StatusBadge({ status }: { status: TransactionStatus }) {
  return (
    <Badge tone={statusTones[status]} dot>
      {statusLabel[status]}
    </Badge>
  );
}

const typeTones: Record<TransactionType, Tone> = {
  purchase: 'info',
  sale: 'success',
  transfer: 'neutral',
  adjustment: 'warning',
};

export function TypeBadge({ type }: { type: TransactionType }) {
  return <Badge tone={typeTones[type]}>{transactionTypeLabel[type]}</Badge>;
}

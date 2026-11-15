import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  CheckCircle2,
  PackageCheck,
  Send,
  Truck,
} from 'lucide-react';
import { useAppData } from '@/state/AppDataContext';
import { useAsync } from '@/hooks/useAsync';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatDateTime, formatNumber, transactionTypeLabel } from '@/lib/format';
import { PageHeader, Card, SectionHeader, LoadingState, InlineError, EmptyState } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { StatusBadge, TypeBadge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useToast } from '@/components/ui/Toast';
import { DocumentsPanel } from '@/features/documents/DocumentsPanel';

type PendingAction = 'receive' | 'dispatch' | 'complete' | 'cancel';

const actionCopy: Record<
  PendingAction,
  { title: string; description: string; confirm: string; tone: 'primary' | 'danger' }
> = {
  receive: {
    title: 'Receive the goods?',
    description:
      'Stock will increase in the receiving warehouse for every line on this purchase. This cannot be undone in the prototype.',
    confirm: 'Receive goods',
    tone: 'primary',
  },
  dispatch: {
    title: 'Dispatch the goods?',
    description:
      'Stock will decrease in the dispatch warehouse for every line. If any line is short, the whole dispatch is blocked and no stock changes.',
    confirm: 'Dispatch goods',
    tone: 'primary',
  },
  complete: {
    title: 'Complete this transfer?',
    description:
      'Both warehouse legs are recorded together. If the source warehouse is short, nothing moves.',
    confirm: 'Complete transfer',
    tone: 'primary',
  },
  cancel: {
    title: 'Cancel this draft?',
    description:
      'The draft will be marked cancelled. It has no stock effect, so no movements are reversed.',
    confirm: 'Cancel transaction',
    tone: 'danger',
  },
};

export function TransactionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { db, refresh } = useAppData();
  const toast = useToast();

  const { data: transaction, loading, error, reload } = useAsync(
    () => (id ? db.getTransaction(id) : Promise.resolve(null)),
    [id],
  );

  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);

  const runAction = async () => {
    if (!transaction || !pendingAction) return;
    setBusy(true);

    try {
      if (pendingAction === 'receive') {
        await db.receiveTransaction(transaction.id);
        toast.success('Goods received', `${transaction.reference} · stock increased.`);
      }
      if (pendingAction === 'dispatch') {
        await db.dispatchTransaction(transaction.id);
        toast.success('Goods dispatched', `${transaction.reference} · stock decreased.`);
      }
      if (pendingAction === 'complete') {
        await db.completeTransfer(transaction.id);
        toast.success('Transfer completed', `${transaction.reference} · both warehouses updated.`);
      }
      if (pendingAction === 'cancel') {
        await db.cancelTransaction(transaction.id);
        toast.success('Draft cancelled', transaction.reference);
      }
      setPendingAction(null);
      refresh();
      reload();
    } catch (actionError) {
      setPendingAction(null);
      toast.error('The operation failed', errorMessage(actionError));
    } finally {
      setBusy(false);
    }
  };

  if (loading && !transaction) {
    return (
      <Card>
        <LoadingState label="Loading transaction…" />
      </Card>
    );
  }

  if (error) {
    return (
      <div>
        <PageHeader title="Transaction" />
        <InlineError message={error} onRetry={reload} />
      </div>
    );
  }

  if (!transaction) {
    return (
      <div>
        <PageHeader title="Transaction not found" />
        <Card>
          <EmptyState
            title="This transaction does not exist"
            description="It may have been removed, or the link is incorrect."
            action={
              <Button variant="secondary" onClick={() => navigate('/transactions')}>
                Back to transactions
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  const isDraft = transaction.status === 'draft';
  const canReceive = transaction.type === 'purchase' && isDraft;
  const canDispatch = transaction.type === 'sale' && isDraft;
  const canComplete = transaction.type === 'transfer' && isDraft;

  const partyLabel = transaction.type === 'purchase' ? 'Supplier' : 'Buyer';

  return (
    <div>
      <PageHeader
        eyebrow={transactionTypeLabel[transaction.type]}
        title={transaction.reference}
        description={transaction.lines.map((line) => line.description).join(' · ') || undefined}
        actions={
          <>
            <Button
              variant="secondary"
              icon={<ArrowLeft className="h-3.5 w-3.5" />}
              onClick={() => navigate('/transactions')}
            >
              Transactions
            </Button>
            {canReceive ? (
              <Button
                variant="primary"
                icon={<PackageCheck className="h-3.5 w-3.5" />}
                onClick={() => setPendingAction('receive')}
              >
                Receive goods
              </Button>
            ) : null}
            {canDispatch ? (
              <Button
                variant="primary"
                icon={<Send className="h-3.5 w-3.5" />}
                onClick={() => setPendingAction('dispatch')}
              >
                Dispatch goods
              </Button>
            ) : null}
            {canComplete ? (
              <Button
                variant="primary"
                icon={<ArrowRight className="h-3.5 w-3.5" />}
                onClick={() => setPendingAction('complete')}
              >
                Complete transfer
              </Button>
            ) : null}
            {isDraft ? (
              <Button
                variant="secondary"
                icon={<Ban className="h-3.5 w-3.5" />}
                onClick={() => setPendingAction('cancel')}
              >
                Cancel
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <TypeBadge type={transaction.type} />
        <StatusBadge status={transaction.status} />
        {isDraft ? (
          <span className="text-[13px] text-slate-500">
            Draft — no stock has moved for this document yet.
          </span>
        ) : transaction.status === 'received' ? (
          <span className="text-[13px] text-slate-500">
            Goods receipt recorded — stock is in the receiving warehouse.
          </span>
        ) : transaction.status === 'dispatched' ? (
          <span className="text-[13px] text-slate-500">
            Dispatch recorded — stock has left the dispatch warehouse.
          </span>
        ) : transaction.status === 'completed' ? (
          <span className="text-[13px] text-slate-500">
            {transaction.type === 'transfer'
              ? 'Transfer recorded — both warehouse legs are in the ledger.'
              : 'Adjustment applied to the ledger.'}
          </span>
        ) : (
          <span className="text-[13px] text-slate-500">
            Cancelled — no stock effect and no reversal required.
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card padded={false}>
            <div className="px-4 pt-4">
              <SectionHeader
                title="Line items"
                description={`${transaction.itemCount} product line${
                  transaction.itemCount === 1 ? '' : 's'
                } · ${formatNumber(transaction.totalQuantity)} total units`}
              />
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="table-base" style={{ minWidth: 520 }}>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="text-right">Quantity</th>
                    <th>Unit</th>
                  </tr>
                </thead>
                <tbody>
                  {transaction.items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <p className="font-mono text-[13px] font-medium text-slate-900">
                          {item.productCode}
                        </p>
                        <p className="text-[13px] text-slate-600">{item.description}</p>
                      </td>
                      <td className="text-right">
                        <span className="text-[13px] font-semibold text-slate-900">
                          {formatNumber(item.quantity)}
                        </span>
                      </td>
                      <td className="text-[13px] text-slate-500">{item.unit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <DocumentsPanel transaction={transaction} />
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <SectionHeader title="Transaction details" />
            <dl className="mt-3 space-y-2.5 text-[13px]">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Reference</dt>
                <dd className="font-mono font-medium text-slate-800">{transaction.reference}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Transaction date</dt>
                <dd className="text-right font-medium text-slate-800">
                  {formatDate(transaction.transactionDate)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">{partyLabel}</dt>
                <dd className="max-w-[60%] text-right font-medium text-slate-800">
                  {transaction.partyName ?? '—'}
                </dd>
              </div>
              {transaction.type === 'transfer' ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Warehouse flow</dt>
                  <dd className="text-right font-medium text-slate-800">
                    {transaction.sourceWarehouseName} → {transaction.destinationWarehouseName}
                  </dd>
                </div>
              ) : (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Warehouse</dt>
                  <dd className="text-right font-medium text-slate-800">
                    {transaction.type === 'sale'
                      ? transaction.sourceWarehouseName
                      : transaction.destinationWarehouseName}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Created</dt>
                <dd className="text-right font-medium text-slate-800">
                  {formatDateTime(transaction.createdAt)}
                </dd>
              </div>
            </dl>

            {transaction.notes ? (
              <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-[13px] font-semibold text-slate-500">
                  Notes
                </p>
                <p className="mt-1 whitespace-pre-line text-[13px] leading-relaxed text-slate-700">
                  {transaction.notes}
                </p>
              </div>
            ) : null}
          </Card>

          <Card>
            <div className="flex items-start gap-2">
              {transaction.status === 'draft' ? (
                <Truck className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              )}
              <div>
                <p className="text-[13px] font-medium text-slate-800">Workflow</p>
                <ol className="mt-2 space-y-1.5 text-[13px] text-slate-600">
                  <li>1. Draft recorded (commercial document only)</li>
                  <li>
                    2.{' '}
                    {transaction.type === 'purchase'
                      ? 'Goods received — stock in'
                      : transaction.type === 'sale'
                        ? 'Goods dispatched — stock out'
                        : transaction.type === 'transfer'
                          ? 'Transfer completed — out and in'
                          : 'Adjustment applied to the ledger'}
                  </li>
                  <li>3. Documents attached for the audit trail</li>
                </ol>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={pendingAction ? actionCopy[pendingAction].title : ''}
        description={pendingAction ? actionCopy[pendingAction].description : undefined}
        confirmLabel={pendingAction ? actionCopy[pendingAction].confirm : 'Confirm'}
        tone={pendingAction ? actionCopy[pendingAction].tone : 'primary'}
        busy={busy}
        onClose={() => setPendingAction(null)}
        onConfirm={runAction}
      />
    </div>
  );
}

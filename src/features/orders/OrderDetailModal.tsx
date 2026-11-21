import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ban, CheckCircle2, Pencil, PackageCheck, Send, Truck } from 'lucide-react';
import type { NormalizedOrderDetail, OrderApi } from './orderApi';
import { orderStatusLabel } from './orderApi';
import { useAppData } from '@/state/AppDataContext';
import { useToast } from '@/components/ui/Toast';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Field';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatDateTime, formatNumber } from '@/lib/format';

type PendingAction = 'submit' | 'advance' | 'cancel' | null;

function statusTone(status: string): 'neutral' | 'success' | 'warning' | 'danger' | 'info' {
  if (status === 'cancelled') return 'danger';
  if (status === 'completed' || status === 'received') return 'success';
  if (status.startsWith('partially')) return 'warning';
  if (status === 'confirmed' || status === 'ordered') return 'info';
  return 'neutral';
}

export function OrderDetailModal({
  api,
  order,
  onClose,
  onEdit,
}: {
  api: OrderApi;
  order: NormalizedOrderDetail;
  onClose: () => void;
  onEdit: () => void;
}) {
  const { refresh } = useAppData();
  const toast = useToast();
  const [pending, setPending] = useState<PendingAction>(null);
  const [moving, setMoving] = useState(false);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const editable = order.status === 'draft' || order.status === 'pending_confirmation';
  const canSubmit = order.status === 'draft';
  const canAdvance = order.status === 'draft' || order.status === 'pending_confirmation';
  const canMove =
    api.kind === 'sales'
      ? order.status === 'confirmed' || order.status === 'partially_dispatched'
      : order.status === 'ordered' || order.status === 'partially_received';
  const canCancel = !['cancelled', 'completed', 'received'].includes(order.status);

  useEffect(() => {
    setPending(null);
    setMoving(false);
    setFormError(null);
    setQuantities(
      Object.fromEntries(
        order.lines.map((line) => [line.productId, String(line.outstandingQuantity)]),
      ),
    );
  }, [order.id, order.lines]);

  const runAction = async (action: Exclude<PendingAction, null>) => {
    setBusy(true);
    try {
      const fromStatus = order.status;
      if (action === 'submit') await api.submitOrder(order.id);
      if (action === 'advance') await api.advanceOrder(order.id);
      if (action === 'cancel') await api.cancelOrder(order.id);
      toast.success(
        action === 'submit'
          ? `${order.reference} sent for confirmation`
          : action === 'advance'
            ? api.kind === 'sales'
              ? `${order.reference} confirmed`
              : `${order.reference} placed with the supplier`
            : `${order.reference} cancelled`,
        action === 'advance'
          ? api.kind === 'sales'
            ? 'It now appears in Transactions as an outgoing order. Stock has not moved yet.'
            : 'It now appears in Transactions as incoming goods. Stock has not increased yet.'
          : action === 'submit'
            ? `Status moved from ${orderStatusLabel[fromStatus]} to Pending confirmation.`
            : 'No stock was affected.',
      );
      refresh();
      onClose();
    } catch (error) {
      toast.error('The order could not be updated', errorMessage(error));
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  const submitMovement = async () => {
    setFormError(null);
    const items: { productId: string; quantity: number }[] = [];

    for (const line of order.lines) {
      const raw = quantities[line.productId] ?? '';
      const quantity = Number(raw);
      if (raw.trim() === '' || quantity === 0) continue;
      if (!Number.isInteger(quantity) || quantity < 0) {
        setFormError('Enter a whole number of units for each line.');
        return;
      }
      if (quantity > line.outstandingQuantity) {
        setFormError(
          `${line.productCode}: only ${line.outstandingQuantity} remain outstanding.`,
        );
        return;
      }
      items.push({ productId: line.productId, quantity });
    }

    if (items.length === 0) {
      setFormError('Enter at least one quantity.');
      return;
    }

    setBusy(true);
    try {
      await api.moveOrder(order.id, { items });
      toast.success(
        api.kind === 'sales' ? 'Dispatch recorded' : 'Goods receipt recorded',
        api.kind === 'sales'
          ? 'Stock left the dispatch warehouse and the order now shows the dispatched quantity.'
          : 'Received quantities increased stock in the destination warehouse.',
      );
      refresh();
      onClose();
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={order.reference}
      description={`${api.referenceVerb} · ${order.partyName}`}
      size="xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          {editable ? (
            <Button variant="secondary" icon={<Pencil className="h-3.5 w-3.5" />} onClick={onEdit}>
              Edit
            </Button>
          ) : null}
          {canSubmit ? (
            <Button
              variant="secondary"
              icon={<Send className="h-3.5 w-3.5" />}
              onClick={() => setPending('submit')}
            >
              Send for confirmation
            </Button>
          ) : null}
          {canCancel ? (
            <Button
              variant="ghost"
              icon={<Ban className="h-3.5 w-3.5" />}
              onClick={() => setPending('cancel')}
            >
              Cancel
            </Button>
          ) : null}
          {canMove ? (
            <Button
              variant="primary"
              icon={
                api.kind === 'sales' ? (
                  <Truck className="h-3.5 w-3.5" />
                ) : (
                  <PackageCheck className="h-3.5 w-3.5" />
                )
              }
              onClick={() => setMoving(true)}
            >
              {api.kind === 'sales' ? 'Record dispatch' : 'Record receipt'}
            </Button>
          ) : canAdvance ? (
            <Button
              variant="primary"
              icon={<CheckCircle2 className="h-3.5 w-3.5" />}
              onClick={() => setPending('advance')}
            >
              {api.kind === 'sales' ? 'Confirm order' : 'Place order'}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={statusTone(order.status)} dot>
            {orderStatusLabel[order.status] ?? order.status}
          </Badge>
          {order.transactionReference && order.transactionId ? (
            <span className="text-[13px] text-slate-600">
              Linked transaction:{' '}
              <Link
                to={`/transactions/${order.transactionId}`}
                className="font-mono text-accent-700 hover:underline"
              >
                {order.transactionReference}
              </Link>
            </span>
          ) : (
            <span className="text-[13px] text-slate-500">No transaction yet</span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <p className="text-[13px] text-slate-500">{api.partyLabel}</p>
            <p className="mt-0.5 text-[13px] font-medium text-slate-800">{order.partyName}</p>
          </div>
          <div>
            <p className="text-[13px] text-slate-500">{api.dateLabel}</p>
            <p className="mt-0.5 text-[13px] font-medium text-slate-800">
              {formatDate(order.orderDate)}
            </p>
          </div>
          <div>
            <p className="text-[13px] text-slate-500">{api.expectedLabel}</p>
            <p className="mt-0.5 text-[13px] font-medium text-slate-800">
              {order.expectedDate ? formatDate(order.expectedDate) : 'Not set'}
            </p>
          </div>
          <div>
            <p className="text-[13px] text-slate-500">{api.warehouseLabel}</p>
            <p className="mt-0.5 text-[13px] font-medium text-slate-800">
              {order.warehouseCode ?? 'Not set'}
            </p>
          </div>
        </div>

        <div>
          <p className="mb-2 text-[13px] font-semibold text-slate-500">Lines</p>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Product</th>
                  <th className="px-3 py-2 text-right font-medium">Ordered</th>
                  <th className="px-3 py-2 text-right font-medium">
                    {api.kind === 'sales' ? 'Dispatched' : 'Received'}
                  </th>
                  <th className="px-3 py-2 text-right font-medium">Outstanding</th>
                  <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {order.lines.map((line) => (
                  <tr key={line.id}>
                    <td className="px-3 py-2">
                      <p className="font-mono text-slate-800">{line.productCode}</p>
                      <p className="truncate text-slate-500">{line.description}</p>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatNumber(line.quantity)} {line.unit}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatNumber(line.processedQuantity)}
                    </td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums">
                      {formatNumber(line.outstandingQuantity)}
                    </td>
                    <td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">
                      {line.unitPrice === null ? '—' : line.unitPrice.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {moving ? (
          <div className="rounded-lg border border-accent-200 bg-accent-50/40 p-3">
            <p className="text-[13px] font-semibold text-slate-800">
              {api.kind === 'sales' ? 'Record a dispatch' : 'Record a goods receipt'}
            </p>
            <p className="mt-1 text-[13px] text-slate-600">
              Enter only the quantity that physically {api.kind === 'sales' ? 'left' : 'arrived at'}{' '}
              the warehouse. Part quantities leave the rest outstanding.
            </p>
            <div className="mt-3 space-y-2">
              {order.lines.map((line) => (
                <div key={line.productId} className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-[13px] text-slate-800">{line.productCode}</p>
                    <p className="text-[13px] text-slate-500">
                      {formatNumber(line.outstandingQuantity)} {line.unit} outstanding
                    </p>
                  </div>
                  <Input
                    aria-label={`${line.productCode} quantity`}
                    type="number"
                    min={0}
                    max={line.outstandingQuantity}
                    step={1}
                    value={quantities[line.productId] ?? ''}
                    onChange={(event) =>
                      setQuantities((current) => ({
                        ...current,
                        [line.productId]: event.target.value,
                      }))
                    }
                    className="w-24"
                  />
                </div>
              ))}
            </div>
            {formError ? <p className="field-error mt-2">{formError}</p> : null}
            <div className="mt-3 flex gap-2">
              <Button variant="primary" size="sm" loading={busy} onClick={submitMovement}>
                Save {api.kind === 'sales' ? 'dispatch' : 'receipt'}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setMoving(false)} disabled={busy}>
                Back
              </Button>
            </div>
          </div>
        ) : null}

        {(order.terms || order.notes || order.customerReference || order.deliveryDetails) && (
          <div className="space-y-1.5 rounded-lg border border-slate-200 p-3 text-[13px] text-slate-600">
            {order.customerReference ? (
              <p>
                <span className="text-slate-500">Customer reference:</span>{' '}
                {order.customerReference}
              </p>
            ) : null}
            {order.terms ? (
              <p>
                <span className="text-slate-500">Terms:</span> {order.terms}
              </p>
            ) : null}
            {order.deliveryDetails ? (
              <p>
                <span className="text-slate-500">Delivery:</span> {order.deliveryDetails}
              </p>
            ) : null}
            {order.notes && order.notes !== order.deliveryDetails ? (
              <p>
                <span className="text-slate-500">Notes:</span> {order.notes}
              </p>
            ) : null}
          </div>
        )}

        <div>
          <p className="mb-2 text-[13px] font-semibold text-slate-500">History</p>
          {order.history.length === 0 ? (
            <p className="text-[13px] text-slate-500">No status changes recorded yet.</p>
          ) : (
            <ol className="space-y-2">
              {order.history.map((event) => (
                <li key={event.id} className="flex items-start gap-3 text-[13px]">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300" />
                  <div>
                    <p className="text-slate-800">
                      {event.action.replace(/_/g, ' ')}
                      {event.toStatus
                        ? ` → ${orderStatusLabel[event.toStatus] ?? event.toStatus}`
                        : ''}
                    </p>
                    <p className="text-slate-500">
                      {formatDateTime(event.createdAt)}
                      {event.note ? ` · ${event.note}` : ''}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={pending !== null}
        title={
          pending === 'submit'
            ? `Send ${order.reference} for confirmation?`
            : pending === 'advance'
              ? api.kind === 'sales'
                ? `Confirm ${order.reference}?`
                : `Place ${order.reference} with ${order.partyName}?`
              : `Cancel ${order.reference}?`
        }
        description={
          pending === 'submit'
            ? 'The order moves to Pending confirmation. No stock and no transaction are changed.'
            : pending === 'advance'
              ? api.kind === 'sales'
                ? 'A linked sale transaction is created in draft and appears in Transactions. Stock is not reduced until a dispatch is recorded.'
                : 'A linked purchase transaction is created in draft and appears in Transactions as incoming goods. Stock is not increased until a receipt is recorded.'
              : 'The order is cancelled. If no stock has moved, the linked transaction is cancelled too.'
        }
        confirmLabel={
          pending === 'submit'
            ? 'Send for confirmation'
            : pending === 'advance'
              ? api.kind === 'sales'
                ? 'Confirm order'
                : 'Place order'
              : 'Cancel order'
        }
        tone={pending === 'cancel' ? 'danger' : 'primary'}
        busy={busy}
        onConfirm={() => pending && void runAction(pending)}
        onClose={() => setPending(null)}
      />
    </Modal>
  );
}

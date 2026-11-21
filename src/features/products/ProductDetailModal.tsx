import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, ArrowDownLeft, ArrowUpRight, Pencil, RotateCcw } from 'lucide-react';
import type { ProductRecord } from '@/types/domain';
import { useAppData } from '@/state/AppDataContext';
import { useToast } from '@/components/ui/Toast';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useAsync } from '@/hooks/useAsync';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatNumber, formatQuantity, movementTypeLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { EmptyState, LoadingState, InlineError } from '@/components/ui/Layout';

const dimensionUnitLabel = { in: 'in', cm: 'cm' } as const;
const weightUnitLabel = { kg: 'kg', lb: 'lbs', t: 't' } as const;

function formatMeasurements(product: ProductRecord): string {
  const parts: string[] = [];
  if (product.lengthValue !== null) parts.push(`L ${product.lengthValue}`);
  if (product.breadthValue !== null) parts.push(`B ${product.breadthValue}`);
  if (product.heightValue !== null) parts.push(`H ${product.heightValue}`);
  if (parts.length === 0) return '—';
  return `${parts.join(' × ')} ${dimensionUnitLabel[product.dimensionUnit]}`;
}

export function ProductDetailModal({
  product,
  onClose,
  onEdit,
}: {
  product: ProductRecord;
  onClose: () => void;
  onEdit?: () => void;
}) {
  const { db, refresh } = useAppData();
  const toast = useToast();
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const { data: movements, loading, error, reload } = useAsync(
    () => db.listMovements({ productId: product.id, limit: 12 }),
    [product.id],
  );

  const toggleArchive = async () => {
    setArchiving(true);
    try {
      const updated = await db.setProductActive(product.id, !product.isActive);
      toast.success(
        updated.isActive ? 'Product restored' : 'Product archived',
        updated.isActive
          ? `${updated.code} is active again.`
          : `${updated.code} is hidden from the default list; its history is preserved.`,
      );
      refresh();
      setConfirmArchive(false);
      onClose();
    } catch (archiveError) {
      toast.error('Could not change the product state', errorMessage(archiveError));
      setArchiving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={product.code}
      description={product.descriptionEnglish}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button
            variant="secondary"
            icon={
              product.isActive ? (
                <Archive className="h-3.5 w-3.5" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )
            }
            onClick={() => setConfirmArchive(true)}
          >
            {product.isActive ? 'Archive' : 'Restore'}
          </Button>
          {onEdit ? (
            <Button variant="primary" icon={<Pencil className="h-3.5 w-3.5" />} onClick={onEdit}>
              Edit product
            </Button>
          ) : null}
        </>
      }
    >
      <div className="space-y-5">
        {product.photoUrl ? (
          <div className="space-y-2">
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
              <a href={product.photoUrl} target="_blank" rel="noreferrer" title="Open full photo">
                <img
                  src={product.photoUrl}
                  alt={product.descriptionEnglish}
                  className="max-h-[320px] w-full object-contain"
                />
              </a>
            </div>
            {product.images.length > 1 ? (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {product.images.map((image) => (
                  <a
                    key={image.id}
                    href={image.url}
                    target="_blank"
                    rel="noreferrer"
                    className={
                      image.isMaster
                        ? 'relative h-16 w-16 shrink-0 overflow-hidden rounded border border-accent-500 bg-slate-50'
                        : 'relative h-16 w-16 shrink-0 overflow-hidden rounded border border-slate-200 bg-slate-50'
                    }
                    title={image.isMaster ? 'Master image' : 'Open image'}
                  >
                    <img src={image.url} alt="" className="h-full w-full object-cover" />
                    {image.isMaster ? (
                      <span className="absolute bottom-0 left-0 right-0 bg-accent-700/85 py-0.5 text-center text-[11px] font-medium text-white">
                        Master
                      </span>
                    ) : null}
                  </a>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <p className="text-[13px] text-slate-500">Brand</p>
            <p className="mt-0.5 text-[13px] font-medium text-slate-800">{product.brand ?? '—'}</p>
          </div>
          <div>
            <p className="text-[13px] text-slate-500">Unit</p>
            <p className="mt-0.5 text-[13px] font-medium text-slate-800">{product.unit}</p>
          </div>
          <div>
            <p className="text-[13px] text-slate-500">Vendor</p>
            <p className="mt-0.5 text-[13px] font-medium text-slate-800">
              {product.vendor ?? '—'}
            </p>
          </div>
          <div>
            <p className="text-[13px] text-slate-500">Category</p>
            <p className="mt-0.5 text-[13px] font-medium text-slate-800">
              {product.category ?? '—'}
            </p>
          </div>
          <div>
            <p className="text-[13px] text-slate-500">Dimensions</p>
            <p className="mt-0.5 text-[13px] font-medium text-slate-800">
              {formatMeasurements(product)}
            </p>
          </div>
          <div>
            <p className="text-[13px] text-slate-500">Weight</p>
            <p className="mt-0.5 text-[13px] font-medium text-slate-800">
              {product.weightValue === null
                ? '—'
                : `${product.weightValue} ${weightUnitLabel[product.weightUnit]}`}
            </p>
          </div>
          <div>
            <p className="text-[13px] text-slate-500">Application</p>
            <p className="mt-0.5 text-[13px] font-medium text-slate-800">
              {[product.applicationBrand, product.applicationModel].filter(Boolean).join(' · ') || '—'}
            </p>
          </div>
          <div>
            <p className="text-[13px] text-slate-500">Low stock at</p>
            <p className="mt-0.5 text-[13px] font-medium text-slate-800">
              {product.lowStockThreshold > 0 ? `${product.lowStockThreshold} ${product.unit}` : 'Not set'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-200 p-3">
            <p className="mb-2 text-[13px] font-semibold text-slate-500">
              Identifiers
            </p>
            {product.identifiers.length === 0 ? (
              <p className="text-[13px] text-slate-500">No identifiers recorded.</p>
            ) : (
              <dl className="space-y-1.5">
                {product.identifiers.map((identifier) => (
                  <div key={identifier.id} className="flex items-baseline justify-between gap-3">
                    <dt className="text-[13px] text-slate-500">
                      {identifier.typeLabel}
                    </dt>
                    <dd className="font-mono text-[13px] font-medium text-slate-800">
                      {identifier.value}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 p-3">
            <p className="mb-2 text-[13px] font-semibold text-slate-500">
              Suppliers & vendor codes
            </p>
            {product.suppliers.length === 0 ? (
              <p className="text-[13px] text-slate-500">No suppliers linked.</p>
            ) : (
              <ul className="space-y-2">
                {product.suppliers.map((link) => (
                  <li key={link.id} className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] text-slate-700">{link.supplierName}</p>
                      <p className="font-mono text-[13px] text-slate-500">{link.supplierPartNo}</p>
                    </div>
                    {link.isPreferred ? <Badge tone="info">Preferred</Badge> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div>
          <p className="mb-2 text-[13px] font-semibold text-slate-500">
            Stock by warehouse
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {product.stockByWarehouse.map((row) => (
              <div
                key={row.warehouseId}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5"
              >
                <div>
                  <p className="text-[13px] font-medium text-slate-800">{row.warehouseCode}</p>
                  <p className="text-[13px] text-slate-500">{row.warehouseName}</p>
                </div>
                <p className="text-[16px] font-semibold text-slate-900 tabular-nums">
                  {formatNumber(row.quantity)}
                </p>
              </div>
            ))}
            <div className="flex items-center justify-between rounded-lg border border-ink-900/10 bg-slate-50 px-3 py-2.5 sm:col-span-2">
              <p className="text-[13px] font-medium text-slate-700">Combined stock</p>
              <p className="text-[16px] font-semibold text-slate-900 tabular-nums">
                {formatNumber(product.totalStock)} {product.unit}
              </p>
            </div>
          </div>
        </div>

        {(product.descriptionSpanish || product.descriptionFrench || product.remarks) && (
          <div className="space-y-2 rounded-lg border border-slate-200 p-3">
            {product.descriptionSpanish ? (
              <p className="text-[13px] text-slate-600">
                <span className="text-slate-500">ES:</span> {product.descriptionSpanish}
              </p>
            ) : null}
            {product.descriptionFrench ? (
              <p className="text-[13px] text-slate-600">
                <span className="text-slate-500">FR:</span> {product.descriptionFrench}
              </p>
            ) : null}
            {product.remarks ? (
              <p className="text-[13px] text-slate-600">
                <span className="text-slate-500">Remarks:</span> {product.remarks}
              </p>
            ) : null}
          </div>
        )}

        <div>
          <p className="mb-2 text-[13px] font-semibold text-slate-500">
            Recent movements
          </p>
          {error ? <InlineError message={error} onRetry={reload} /> : null}
          {loading ? (
            <LoadingState label="Loading movements…" />
          ) : movements && movements.length > 0 ? (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {movements.map((movement) => {
                const inbound = movement.quantityDelta > 0;
                return (
                  <li key={movement.id} className="flex items-center gap-3 px-3 py-2">
                    <span
                      className={cn(
                        'flex h-6 w-6 items-center justify-center rounded border',
                        inbound
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-600'
                          : 'border-rose-200 bg-rose-50 text-rose-600',
                      )}
                    >
                      {inbound ? (
                        <ArrowDownLeft className="h-3 w-3" />
                      ) : (
                        <ArrowUpRight className="h-3 w-3" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] text-slate-700">
                        {movementTypeLabel[movement.movementType]} · {movement.warehouseCode}
                      </p>
                      <p className="text-[13px] text-slate-500">
                        {formatDate(movement.createdAt)}
                        {movement.transactionId ? (
                          <>
                            {' · '}
                            <Link
                              to={`/transactions/${movement.transactionId}`}
                              className="font-mono text-accent-700 hover:underline"
                            >
                              {movement.transactionReference}
                            </Link>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <p
                      className={cn(
                        'text-[13px] font-semibold tabular-nums',
                        inbound ? 'text-emerald-700' : 'text-rose-700',
                      )}
                    >
                      {formatQuantity(movement.quantityDelta)}
                    </p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState title="No movements for this product yet" className="py-6" />
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmArchive}
        title={product.isActive ? `Archive ${product.code}?` : `Restore ${product.code}?`}
        description={
          product.isActive
            ? 'Archived products are hidden from the default list and from new transaction pickers, but their identifiers, stock history and transactions are kept.'
            : 'The product becomes selectable again. Its identifiers and history are unchanged.'
        }
        confirmLabel={product.isActive ? 'Archive product' : 'Restore product'}
        tone={product.isActive ? 'danger' : 'primary'}
        busy={archiving}
        onConfirm={() => void toggleArchive()}
        onClose={() => setConfirmArchive(false)}
      />
    </Modal>
  );
}

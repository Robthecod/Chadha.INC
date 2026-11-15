import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { ZodIssue } from 'zod';
import type { InventoryRow, ProductRecord, Supplier, Warehouse } from '@/types/domain';
import { adjustmentSchema, transactionSchema } from '@/lib/validation';
import { errorMessage } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { todayIsoDate } from '@/lib/utils';
import { useAppData } from '@/state/AppDataContext';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';

export type StockActionMode = 'receive' | 'issue' | 'transfer' | 'adjust';

interface LineRow {
  productId: string;
  quantity: string;
}

const modeMeta: Record<
  StockActionMode,
  { title: string; description: string; submit: string; reasonRequired: boolean }
> = {
  receive: {
    title: 'Receive stock',
    description:
      'Creates a purchase and immediately receives the goods. Stock increases as soon as you save.',
    submit: 'Receive into warehouse',
    reasonRequired: false,
  },
  issue: {
    title: 'Issue stock',
    description:
      'Writes stock off with a stock adjustment. Quantities are removed from the selected warehouse.',
    submit: 'Issue stock',
    reasonRequired: true,
  },
  transfer: {
    title: 'Transfer between warehouses',
    description:
      'Records an outgoing and an incoming movement in one operation. Both warehouses change together.',
    submit: 'Complete transfer',
    reasonRequired: false,
  },
  adjust: {
    title: 'Stock adjustment',
    description:
      'Positive quantities add stock; negative quantities remove it. Use this for count corrections.',
    submit: 'Apply adjustment',
    reasonRequired: true,
  },
};

function toErrorMap(issues: ZodIssue[]): Record<string, string> {
  const map: Record<string, string> = {};
  issues.forEach((issue) => {
    const key = issue.path.join('.');
    if (key && !map[key]) map[key] = issue.message;
  });
  return map;
}

export function StockActionModal({
  open,
  mode,
  onClose,
  products,
  warehouses,
  suppliers,
  inventory,
}: {
  open: boolean;
  mode: StockActionMode;
  onClose: () => void;
  products: ProductRecord[];
  warehouses: Warehouse[];
  suppliers: Supplier[];
  inventory: InventoryRow[];
}) {
  const { db, refresh } = useAppData();
  const toast = useToast();
  const meta = modeMeta[mode];

  const [date, setDate] = useState(todayIsoDate());
  const [supplierId, setSupplierId] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [destinationId, setDestinationId] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<LineRow[]>([{ productId: '', quantity: '' }]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDate(todayIsoDate());
    setSupplierId(suppliers[0]?.id ?? '');
    setSourceId(warehouses[0]?.id ?? '');
    // Receipts and adjustments default to the first warehouse; a transfer
    // defaults to moving from the first into the second.
    setDestinationId(
      mode === 'transfer'
        ? (warehouses[1]?.id ?? warehouses[0]?.id ?? '')
        : (warehouses[0]?.id ?? ''),
    );
    setNotes('');
    setLines([{ productId: '', quantity: '' }]);
    setErrors({});
    setFormError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode]);

  const availableFor = (productId: string, warehouseId: string): number => {
    const row = inventory.find((item) => item.productId === productId);
    return row?.byWarehouse.find((entry) => entry.warehouseId === warehouseId)?.quantity ?? 0;
  };

  const warehouseForLine = mode === 'receive' ? destinationId : sourceId;

  const submit = async () => {
    setFormError(null);
    const items = lines
      .filter((line) => line.productId && line.quantity.trim() !== '')
      .map((line) => ({ productId: line.productId, quantity: Number(line.quantity) }));

    if (items.length === 0) {
      setFormError('Add at least one product line with a quantity.');
      return;
    }

    if (mode === 'receive') {
      const parsed = transactionSchema.safeParse({
        type: 'purchase',
        transactionDate: date,
        supplierId: supplierId || null,
        buyerId: null,
        sourceWarehouseId: null,
        destinationWarehouseId: destinationId || null,
        notes,
        items: items.map((item) => ({
          productId: item.productId,
          quantity: Math.trunc(item.quantity),
        })),
      });

      if (!parsed.success) {
        setErrors(toErrorMap(parsed.error.issues));
        setFormError('Check the highlighted fields before saving.');
        return;
      }

      setErrors({});
      setBusy(true);
      try {
        const draft = await db.createTransaction({
          type: 'purchase',
          transactionDate: parsed.data.transactionDate,
          supplierId: parsed.data.supplierId ?? null,
          destinationWarehouseId: parsed.data.destinationWarehouseId ?? null,
          notes: parsed.data.notes ?? null,
          items: parsed.data.items,
        });

        try {
          await db.receiveTransaction(draft.id);
          toast.success(
            'Stock received',
            `${draft.reference} · ${formatNumber(
              items.reduce((sum, item) => sum + item.quantity, 0),
            )} units added.`,
          );
          refresh();
          onClose();
        } catch (receiptError) {
          refresh();
          setFormError(
            `Purchase ${draft.reference} was saved as a draft, but receiving it failed: ${errorMessage(
              receiptError,
            )} No stock was changed.`,
          );
        }
      } catch (error) {
        setFormError(errorMessage(error));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'transfer') {
      const parsed = transactionSchema.safeParse({
        type: 'transfer',
        transactionDate: date,
        supplierId: null,
        buyerId: null,
        sourceWarehouseId: sourceId || null,
        destinationWarehouseId: destinationId || null,
        notes,
        items: items.map((item) => ({
          productId: item.productId,
          quantity: Math.trunc(item.quantity),
        })),
      });

      if (!parsed.success) {
        setErrors(toErrorMap(parsed.error.issues));
        setFormError('Check the highlighted fields before saving.');
        return;
      }

      setErrors({});
      setBusy(true);
      try {
        const draft = await db.createTransaction({
          type: 'transfer',
          transactionDate: parsed.data.transactionDate,
          sourceWarehouseId: parsed.data.sourceWarehouseId ?? null,
          destinationWarehouseId: parsed.data.destinationWarehouseId ?? null,
          notes: parsed.data.notes ?? null,
          items: parsed.data.items,
        });

        try {
          await db.completeTransfer(draft.id);
          toast.success('Transfer completed', `${draft.reference} moved between warehouses.`);
          refresh();
          onClose();
        } catch (transferError) {
          refresh();
          setFormError(
            `Transfer ${draft.reference} was saved as a draft, but completing it failed: ${errorMessage(
              transferError,
            )} No stock was changed.`,
          );
        }
      } catch (error) {
        setFormError(errorMessage(error));
      } finally {
        setBusy(false);
      }
      return;
    }

    // Issue and adjust both go through an adjustment so the ledger always has
    // a transaction behind the movement.
    const adjustmentItems = items.map((item) => ({
      productId: item.productId,
      quantity:
        mode === 'issue' ? -Math.abs(Math.trunc(item.quantity)) : Math.trunc(item.quantity),
    }));

    const parsed = adjustmentSchema.safeParse({
      transactionDate: date,
      warehouseId: sourceId || null,
      notes,
      items: adjustmentItems,
    });

    if (!parsed.success) {
      setErrors(toErrorMap(parsed.error.issues));
      setFormError('Check the highlighted fields before saving.');
      return;
    }

    setErrors({});
    setBusy(true);
    try {
      const adjustment = await db.createAdjustment(parsed.data);
      toast.success(
        mode === 'issue' ? 'Stock issued' : 'Adjustment applied',
        `${adjustment.reference} recorded.`,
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
      open={open}
      onClose={onClose}
      title={meta.title}
      description={meta.description}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} loading={busy}>
            {meta.submit}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {formError ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] leading-relaxed text-rose-800">
            {formError}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Date" required htmlFor="stock-date" error={errors.transactionDate}>
            <Input
              id="stock-date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              invalid={Boolean(errors.transactionDate)}
            />
          </Field>

          {mode === 'receive' ? (
            <Field label="Supplier" required htmlFor="stock-supplier" error={errors.supplierId}>
              <Select
                id="stock-supplier"
                value={supplierId}
                onChange={(event) => setSupplierId(event.target.value)}
                invalid={Boolean(errors.supplierId)}
              >
                <option value="">Select supplier…</option>
                {suppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}

          {mode === 'receive' || mode === 'issue' || mode === 'adjust' ? (
            <Field
              label={mode === 'receive' ? 'Receiving warehouse' : 'Warehouse'}
              required
              htmlFor="stock-warehouse"
              error={errors.destinationWarehouseId ?? errors.warehouseId}
            >
              <Select
                id="stock-warehouse"
                value={mode === 'receive' ? destinationId : sourceId}
                onChange={(event) =>
                  mode === 'receive'
                    ? setDestinationId(event.target.value)
                    : setSourceId(event.target.value)
                }
                invalid={Boolean(errors.destinationWarehouseId ?? errors.warehouseId)}
              >
                {warehouses.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>
                    {warehouse.code} · {warehouse.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
        </div>

        {mode === 'transfer' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="From warehouse" required htmlFor="stock-from" error={errors.sourceWarehouseId}>
              <Select
                id="stock-from"
                value={sourceId}
                onChange={(event) => setSourceId(event.target.value)}
                invalid={Boolean(errors.sourceWarehouseId)}
              >
                {warehouses.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>
                    {warehouse.code} · {warehouse.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="To warehouse" required htmlFor="stock-to" error={errors.destinationWarehouseId}>
              <Select
                id="stock-to"
                value={destinationId}
                onChange={(event) => setDestinationId(event.target.value)}
                invalid={Boolean(errors.destinationWarehouseId)}
              >
                {warehouses.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>
                    {warehouse.code} · {warehouse.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        ) : null}

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[13px] font-medium text-slate-600">
              Products <span className="text-rose-500">*</span>
            </p>
            <Button
              size="sm"
              variant="secondary"
              icon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => setLines([...lines, { productId: '', quantity: '' }])}
            >
              Add line
            </Button>
          </div>

          <div className="space-y-2">
            {lines.map((line, index) => (
              <div key={index} className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_120px_auto]">
                <div>
                  <Select
                    aria-label={`Product ${index + 1}`}
                    value={line.productId}
                    invalid={Boolean(errors[`items.${index}.productId`])}
                    onChange={(event) => {
                      const next = [...lines];
                      next[index] = { ...next[index], productId: event.target.value };
                      setLines(next);
                    }}
                  >
                    <option value="">Select product…</option>
                    {products.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.code} — {product.descriptionEnglish}
                      </option>
                    ))}
                  </Select>
                  {errors[`items.${index}.productId`] ? (
                    <p className="field-error">{errors[`items.${index}.productId`]}</p>
                  ) : null}
                </div>
                <div>
                  <Input
                    aria-label={`Quantity ${index + 1}`}
                    type="number"
                    step={1}
                    value={line.quantity}
                    placeholder={mode === 'adjust' ? '±0' : '0'}
                    invalid={Boolean(errors[`items.${index}.quantity`])}
                    onChange={(event) => {
                      const next = [...lines];
                      next[index] = { ...next[index], quantity: event.target.value };
                      setLines(next);
                    }}
                  />
                  {errors[`items.${index}.quantity`] ? (
                    <p className="field-error">{errors[`items.${index}.quantity`]}</p>
                  ) : null}
                </div>
                <Button
                  variant="ghost"
                  aria-label="Remove line"
                  onClick={() => setLines(lines.filter((_, rowIndex) => rowIndex !== index))}
                  disabled={lines.length === 1}
                >
                  <Trash2 className="h-4 w-4 text-slate-500" />
                </Button>
                {line.productId && warehouseForLine && mode !== 'adjust' ? (
                  <p className="text-[13px] text-slate-500 sm:col-span-3 sm:-mt-1">
                    Available in selected warehouse:{' '}
                    <span className="font-medium text-slate-600">
                      {formatNumber(availableFor(line.productId, warehouseForLine))}
                    </span>
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </div>

        <Field
          label={meta.reasonRequired ? 'Reason' : 'Notes'}
          required={meta.reasonRequired}
          htmlFor="stock-notes"
          error={errors.notes}
          hint={
            meta.reasonRequired
              ? 'Required. This becomes the movement note in the ledger.'
              : 'Optional context recorded on the transaction.'
          }
        >
          <Textarea
            id="stock-notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder={
              mode === 'issue'
                ? 'Damaged in storage, sample sent to customer…'
                : mode === 'adjust'
                  ? 'Physical count difference…'
                  : 'Optional note'
            }
            invalid={Boolean(errors.notes)}
          />
        </Field>
      </div>
    </Modal>
  );
}

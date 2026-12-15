import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { ZodIssue } from 'zod';
import { ArrowLeft, Info } from 'lucide-react';
import type { TransactionType } from '@/types/domain';
import { useAppData } from '@/state/AppDataContext';
import { useAsync } from '@/hooks/useAsync';
import { transactionSchema } from '@/lib/validation';
import { errorMessage } from '@/lib/errors';
import { todayIsoDate } from '@/lib/utils';
import { PageHeader, Card, LoadingState, InlineError } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { LineItemsEditor, type DraftLine } from './LineItemsEditor';

const creatableTypes: { value: Exclude<TransactionType, 'adjustment'>; label: string; hint: string }[] = [
  { value: 'purchase', label: 'Purchase', hint: 'Stock enters when goods are received' },
  { value: 'sale', label: 'Sale', hint: 'Stock leaves when goods are dispatched' },
  { value: 'transfer', label: 'Transfer', hint: 'Both warehouse legs recorded together' },
];

function toErrorMap(issues: ZodIssue[]): Record<string, string> {
  const map: Record<string, string> = {};
  issues.forEach((issue) => {
    const key = issue.path.join('.');
    if (key && !map[key]) map[key] = issue.message;
  });
  return map;
}

export function NewTransactionPage() {
  const { db, refresh } = useAppData();
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams] = useSearchParams();

  const requestedType = searchParams.get('type');
  const initialType: Exclude<TransactionType, 'adjustment'> =
    requestedType === 'sale' || requestedType === 'transfer' || requestedType === 'purchase'
      ? requestedType
      : 'purchase';

  const { data, loading, error, reload } = useAsync(async () => {
    const [products, suppliers, buyers, warehouses, inventory, companies] = await Promise.all([
      db.listProducts(),
      db.listSuppliers(),
      db.listBuyers(),
      db.listWarehouses(),
      db.listInventory(),
      db.listCompanies(),
    ]);
    return { products, suppliers, buyers, warehouses, inventory, companies };
  }, []);

  const [type, setType] = useState<Exclude<TransactionType, 'adjustment'>>(initialType);
  const [date, setDate] = useState(todayIsoDate());
  const [companyId, setCompanyId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [buyerId, setBuyerId] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [destinationId, setDestinationId] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([{ productId: '', quantity: '' }]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!data) return;
    setCompanyId(
      (current) =>
        current ||
        data.companies.find((company) => company.isDefault)?.id ||
        data.companies[0]?.id ||
        '',
    );
    setSupplierId((current) => current || data.suppliers[0]?.id || '');
    setBuyerId((current) => current || data.buyers[0]?.id || '');
    setSourceId((current) => current || data.warehouses[0]?.id || '');
    setDestinationId(
      (current) => current || data.warehouses[1]?.id || data.warehouses[0]?.id || '',
    );
  }, [data]);

  const sourceWarehouse = data?.warehouses.find((warehouse) => warehouse.id === sourceId);
  const destinationWarehouse = data?.warehouses.find((warehouse) => warehouse.id === destinationId);

  const stockHint = useMemo(() => {
    if (!data || (type !== 'sale' && type !== 'transfer')) return undefined;
    const warehouse = sourceWarehouse;
    if (!warehouse) return undefined;
    return {
      warehouseLabel: `Available at ${warehouse.code}`,
      quantityFor: (productId: string) =>
        data.inventory
          .find((row) => row.productId === productId)
          ?.byWarehouse.find((entry) => entry.warehouseId === warehouse.id)?.quantity ?? 0,
    };
  }, [data, type, sourceWarehouse]);

  const submit = async () => {
    setFormError(null);

    const items = lines
      .filter((line) => line.productId)
      .map((line) => ({
        productId: line.productId,
        quantity: Number(line.quantity || 0),
      }));

    const parsed = transactionSchema.safeParse({
      type,
      companyId: companyId || null,
      transactionDate: date,
      supplierId: type === 'purchase' ? supplierId : null,
      buyerId: type === 'sale' ? buyerId : null,
      sourceWarehouseId: type === 'transfer' ? sourceId : type === 'sale' ? sourceId : null,
      destinationWarehouseId:
        type === 'transfer' ? destinationId : type === 'purchase' ? destinationId : null,
      notes,
      items,
    });

    if (!parsed.success) {
      setErrors(toErrorMap(parsed.error.issues));
      setFormError('Check the highlighted fields before saving.');
      return;
    }

    setErrors({});
    setBusy(true);
    try {
      const created = await db.createTransaction(parsed.data);
      toast.success(
        `Draft ${type} ${created.reference} created`,
        type === 'purchase'
          ? 'No stock has moved yet. Record the goods receipt when the shipment arrives.'
          : type === 'sale'
            ? 'No stock has moved yet. Dispatch the goods when they leave the warehouse.'
            : 'No stock has moved yet. Complete the transfer to move stock between warehouses.',
      );
      refresh();
      navigate(`/transactions/${created.id}`);
    } catch (submitError) {
      setFormError(errorMessage(submitError));
    } finally {
      setBusy(false);
    }
  };

  const activeType = creatableTypes.find((option) => option.value === type);

  return (
    <div>
      <PageHeader
        eyebrow="Trading"
        title="New transaction"
        description="Create a draft document. Physical stock changes only when the receipt, dispatch or transfer is recorded."
        actions={
          <Button
            variant="secondary"
            icon={<ArrowLeft className="h-3.5 w-3.5" />}
            onClick={() => navigate('/transactions')}
          >
            Back to transactions
          </Button>
        }
      />

      {error ? (
        <div className="mb-4">
          <InlineError message={error} onRetry={reload} />
        </div>
      ) : null}

      {loading && !data ? (
        <Card>
          <LoadingState label="Preparing the form…" />
        </Card>
      ) : data ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
          <Card>
            <div className="mb-4">
              <p className="field-label">Transaction type</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {creatableTypes.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      setType(option.value);
                      setErrors({});
                    }}
                    className={
                      type === option.value
                        ? 'rounded-xl border border-accent-500 bg-accent-50 px-3 py-2.5 text-left text-slate-900 shadow-sm transition-colors'
                        : 'rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition-colors hover:border-slate-300 hover:bg-slate-50'
                    }
                  >
                    <p className="text-[13px] font-medium">{option.label}</p>
                    <p
                      className={
                        type === option.value
                          ? 'mt-0.5 text-[13px] leading-snug text-accent-800'
                          : 'mt-0.5 text-[13px] leading-snug text-slate-500'
                      }
                    >
                      {option.hint}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              {formError ? (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] leading-relaxed text-rose-800">
                  {formError}
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Company" htmlFor="tx-company" hint="Used on exported documents for this transaction.">
                  <Select
                    id="tx-company"
                    value={companyId}
                    onChange={(event) => setCompanyId(event.target.value)}
                  >
                    <option value="">No company</option>
                    {(data?.companies ?? []).map((company) => (
                      <option key={company.id} value={company.id}>
                        {company.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Transaction date" required htmlFor="tx-date" error={errors.transactionDate}>
                  <Input
                    id="tx-date"
                    type="date"
                    value={date}
                    onChange={(event) => setDate(event.target.value)}
                    invalid={Boolean(errors.transactionDate)}
                  />
                </Field>

                {type === 'purchase' ? (
                  <Field label="Supplier" required htmlFor="tx-supplier" error={errors.supplierId}>
                    <Select
                      id="tx-supplier"
                      value={supplierId}
                      onChange={(event) => setSupplierId(event.target.value)}
                      invalid={Boolean(errors.supplierId)}
                    >
                      <option value="">Select supplier…</option>
                      {data.suppliers.map((supplier) => (
                        <option key={supplier.id} value={supplier.id}>
                          {supplier.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}

                {type === 'sale' ? (
                  <Field label="Buyer" required htmlFor="tx-buyer" error={errors.buyerId}>
                    <Select
                      id="tx-buyer"
                      value={buyerId}
                      onChange={(event) => setBuyerId(event.target.value)}
                      invalid={Boolean(errors.buyerId)}
                    >
                      <option value="">Select buyer…</option>
                      {data.buyers.map((buyer) => (
                        <option key={buyer.id} value={buyer.id}>
                          {buyer.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}

                {type === 'transfer' ? (
                  <Field
                    label="Destination warehouse"
                    required
                    htmlFor="tx-dest"
                    error={errors.destinationWarehouseId}
                  >
                    <Select
                      id="tx-dest"
                      value={destinationId}
                      onChange={(event) => setDestinationId(event.target.value)}
                      invalid={Boolean(errors.destinationWarehouseId)}
                    >
                      {data.warehouses.map((warehouse) => (
                        <option key={warehouse.id} value={warehouse.id}>
                          {warehouse.code} · {warehouse.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {type === 'purchase' ? (
                  <Field
                    label="Receiving warehouse"
                    required
                    htmlFor="tx-dest-wh"
                    error={errors.destinationWarehouseId}
                  >
                    <Select
                      id="tx-dest-wh"
                      value={destinationId}
                      onChange={(event) => setDestinationId(event.target.value)}
                      invalid={Boolean(errors.destinationWarehouseId)}
                    >
                      {data.warehouses.map((warehouse) => (
                        <option key={warehouse.id} value={warehouse.id}>
                          {warehouse.code} · {warehouse.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}

                {type === 'sale' || type === 'transfer' ? (
                  <Field
                    label={type === 'sale' ? 'Dispatch warehouse' : 'Source warehouse'}
                    required
                    htmlFor="tx-source"
                    error={errors.sourceWarehouseId}
                  >
                    <Select
                      id="tx-source"
                      value={sourceId}
                      onChange={(event) => setSourceId(event.target.value)}
                      invalid={Boolean(errors.sourceWarehouseId)}
                    >
                      {data.warehouses.map((warehouse) => (
                        <option key={warehouse.id} value={warehouse.id}>
                          {warehouse.code} · {warehouse.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}

                <Field label="Notes" htmlFor="tx-notes" error={errors.notes} className="sm:col-span-2">
                  <Textarea
                    id="tx-notes"
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder="Buyer order number, shipping instructions, internal notes…"
                  />
                </Field>
              </div>

              <LineItemsEditor
                lines={lines}
                onChange={setLines}
                products={data.products}
                errors={errors}
                stockHint={stockHint}
              />

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-3">
                <Button variant="secondary" onClick={() => navigate('/transactions')} disabled={busy}>
                  Cancel
                </Button>
                <Button variant="primary" onClick={submit} loading={busy}>
                  Save draft {activeType?.label.toLowerCase()}
                </Button>
              </div>
            </div>
          </Card>

          <div className="space-y-4">
            <Card>
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent-600" />
                <div>
                  <p className="text-[13px] font-medium text-slate-800">Draft first, stock second</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-slate-600">
                    A draft document is a commercial record only. It does not change any balance.
                    Stock moves on the transaction page when you record the goods receipt,
                    dispatch or transfer.
                  </p>
                </div>
              </div>
            </Card>

            <Card>
              <p className="text-[13px] font-medium text-slate-800">Summary</p>
              <dl className="mt-3 space-y-2 text-[13px]">
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Type</dt>
                  <dd className="font-medium text-slate-800">{activeType?.label}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Date</dt>
                  <dd className="font-medium text-slate-800">{date}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Warehouse</dt>
                  <dd className="text-right font-medium text-slate-800">
                    {type === 'purchase'
                      ? destinationWarehouse?.code ?? '—'
                      : type === 'sale'
                        ? sourceWarehouse?.code ?? '—'
                        : `${sourceWarehouse?.code ?? '—'} → ${destinationWarehouse?.code ?? '—'}`}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 border-t border-slate-100 pt-2">
                  <dt className="text-slate-500">Lines</dt>
                  <dd className="font-medium text-slate-800">
                    {lines.filter((line) => line.productId).length}
                  </dd>
                </div>
              </dl>
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}

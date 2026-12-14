import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ProductPicker } from '@/components/ui/ProductPicker';
import { eventToCombo, normalizeCombo, usePreferences } from '@/state/preferences';
import type { Buyer, Company, ProductRecord, Supplier, Warehouse } from '@/types/domain';
import { useAppData } from '@/state/AppDataContext';
import { useToast } from '@/components/ui/Toast';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { errorMessage } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { todayIsoDate } from '@/lib/utils';
import type { NormalizedOrderDetail, OrderApi, OrderFormInput } from './orderApi';

interface LineRow {
  productId: string;
  quantity: string;
  unitPrice: string;
}

interface FormState {
  partyId: string;
  companyId: string;
  orderDate: string;
  expectedDate: string;
  warehouseId: string;
  customerReference: string;
  terms: string;
  notes: string;
  lines: LineRow[];
}

function blankForm(
  parties: (Buyer | Supplier)[],
  warehouses: Warehouse[],
  companies: Company[],
): FormState {
  return {
    partyId: parties[0]?.id ?? '',
    companyId: companies.find((company) => company.isDefault)?.id ?? companies[0]?.id ?? '',
    orderDate: todayIsoDate(),
    expectedDate: '',
    warehouseId: warehouses[0]?.id ?? '',
    customerReference: '',
    terms: '',
    notes: '',
    lines: [{ productId: '', quantity: '1', unitPrice: '' }],
  };
}

function fromOrder(
  order: NormalizedOrderDetail,
  parties: (Buyer | Supplier)[],
  companies: Company[],
): FormState {
  return {
    partyId: order.partyId || parties[0]?.id || '',
    companyId:
      order.companyId || companies.find((company) => company.isDefault)?.id || companies[0]?.id || '',
    orderDate: order.orderDate,
    expectedDate: order.expectedDate ?? '',
    warehouseId: order.warehouseId ?? '',
    customerReference: order.customerReference ?? '',
    terms: order.terms ?? '',
    notes: order.deliveryDetails ?? order.notes ?? '',
    lines: order.lines.map((line) => ({
      productId: line.productId,
      quantity: String(line.quantity),
      unitPrice: line.unitPrice === null ? '' : String(line.unitPrice),
    })),
  };
}

export function OrderFormModal({
  api,
  open,
  order,
  parties,
  warehouses,
  products,
  companies,
  onClose,
}: {
  api: OrderApi;
  open: boolean;
  order: NormalizedOrderDetail | null;
  parties: (Buyer | Supplier)[];
  warehouses: Warehouse[];
  products: ProductRecord[];
  companies: Company[];
  onClose: () => void;
}) {
  const { refresh } = useAppData();
  const toast = useToast();
  const { preferences, shortcutLabel } = usePreferences();
  const [form, setForm] = useState<FormState>(() => blankForm(parties, warehouses, companies));
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [focusRow, setFocusRow] = useState<number | null>(null);

  const addLine = () => {
    setForm((current) => ({
      ...current,
      lines: [...current.lines, { productId: '', quantity: '1', unitPrice: '' }],
    }));
    setFocusRow(form.lines.length);
  };

  // Release the focus request once the new row has mounted.
  useEffect(() => {
    if (focusRow === null) return;
    const timer = window.setTimeout(() => setFocusRow(null), 0);
    return () => window.clearTimeout(timer);
  }, [focusRow]);

  useEffect(() => {
    if (!open) return;
    setForm(order ? fromOrder(order, parties, companies) : blankForm(parties, warehouses, companies));
    setFormError(null);
    setBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, order]);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const updateLine = (index: number, patch: Partial<LineRow>) => {
    setForm((current) => {
      const lines = [...current.lines];
      lines[index] = { ...lines[index], ...patch };
      return { ...current, lines };
    });
  };

  const submit = async () => {
    setFormError(null);

    if (!form.partyId) {
      setFormError(`Select the ${api.partyLabel.toLowerCase()}.`);
      return;
    }

    const lines = form.lines.filter((line) => line.productId);
    if (lines.length === 0) {
      setFormError('Add at least one product line.');
      return;
    }

    const items: OrderFormInput['items'] = [];
    for (const line of lines) {
      const quantity = Number(line.quantity);
      if (!Number.isInteger(quantity) || quantity < 1) {
        setFormError('Every quantity must be a whole number of at least 1.');
        return;
      }
      const price = line.unitPrice.trim() === '' ? null : Number(line.unitPrice);
      if (price !== null && (!Number.isFinite(price) || price < 0)) {
        setFormError('Prices cannot be negative.');
        return;
      }
      items.push({ productId: line.productId, quantity, unitPrice: price });
    }

    setBusy(true);
    try {
      await api.saveOrder(
        {
          partyId: form.partyId,
          companyId: form.companyId || null,
          orderDate: form.orderDate,
          expectedDate: form.expectedDate || null,
          warehouseId: form.warehouseId || null,
          customerReference: form.customerReference || null,
          terms: form.terms || null,
          notes: form.notes || null,
          items,
        },
        order?.id,
      );
      toast.success(
        order ? `${order.reference} updated` : `${api.referenceVerb} created`,
        order
          ? 'The lines and terms were saved.'
          : 'It stays in Draft until you send it for confirmation.',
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
      title={order ? `Edit ${order.reference}` : `New ${api.noun}`}
      description={`A ${api.noun} never changes stock. Only a recorded ${
        api.kind === 'sales' ? 'dispatch' : 'goods receipt'
      } moves inventory.`}
      size="xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} loading={busy}>
            {order ? 'Save changes' : `Create ${api.noun}`}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {formError ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] leading-relaxed text-rose-800">
            {formError}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Company" htmlFor="orderCompany" hint="Sets the letterhead used when this order is exported.">
            <Select
              id="orderCompany"
              value={form.companyId}
              onChange={(event) => update('companyId', event.target.value)}
            >
              <option value="">No company</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={api.partyLabel} required htmlFor="orderParty">
            <Select
              id="orderParty"
              value={form.partyId}
              onChange={(event) => update('partyId', event.target.value)}
            >
              <option value="">Select {api.partyLabel.toLowerCase()}…</option>
              {parties.map((party) => (
                <option key={party.id} value={party.id}>
                  {party.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={api.warehouseLabel} htmlFor="orderWarehouse" hint={api.warehouseHint}>
            <Select
              id="orderWarehouse"
              value={form.warehouseId}
              onChange={(event) => update('warehouseId', event.target.value)}
            >
              <option value="">Select warehouse…</option>
              {warehouses.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.code} — {warehouse.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={api.dateLabel} required htmlFor="orderDate">
            <Input
              id="orderDate"
              type="date"
              value={form.orderDate}
              onChange={(event) => update('orderDate', event.target.value)}
            />
          </Field>
          <Field label={api.expectedLabel} htmlFor="orderExpected">
            <Input
              id="orderExpected"
              type="date"
              value={form.expectedDate}
              onChange={(event) => update('expectedDate', event.target.value)}
            />
          </Field>
          {api.kind === 'sales' ? (
            <Field label="Customer reference" htmlFor="orderCustomerRef">
              <Input
                id="orderCustomerRef"
                value={form.customerReference}
                onChange={(event) => update('customerReference', event.target.value)}
                placeholder="Their PO number"
              />
            </Field>
          ) : null}
          <Field label="Terms" htmlFor="orderTerms">
            <Input
              id="orderTerms"
              value={form.terms}
              onChange={(event) => update('terms', event.target.value)}
              placeholder="Agreed terms, payment, freight…"
            />
          </Field>
          <Field
            label={api.kind === 'sales' ? 'Delivery details' : 'Notes'}
            htmlFor="orderNotes"
            className="sm:col-span-2"
          >
            <Textarea
              id="orderNotes"
              rows={2}
              value={form.notes}
              onChange={(event) => update('notes', event.target.value)}
              placeholder={
                api.kind === 'sales'
                  ? 'Delivery address, contact, instructions…'
                  : 'Delivery instructions, packing, contact…'
              }
            />
          </Field>
        </div>

        <section
          onKeyDown={(event) => {
            if (eventToCombo(event) !== normalizeCombo(preferences.shortcuts['add-row'])) return;
            event.preventDefault();
            addLine();
          }}
        >
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[13px] font-semibold text-slate-500">Products</h3>
              <p className="mt-1 text-[13px] text-slate-500">
                Quantities are what was agreed. Received / dispatched quantities are recorded
                later.
              </p>
            </div>
            <div className="flex flex-none items-center gap-2">
              <span className="hidden text-[12px] text-slate-400 sm:inline">{shortcutLabel('add-row')}</span>
              <Button
                size="sm"
                variant="secondary"
                icon={<Plus className="h-3.5 w-3.5" />}
                onClick={addLine}
              >
                Add product
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            {form.lines.map((line, index) => {
              const product = products.find((row) => row.id === line.productId);
              return (
                <div
                  key={index}
                  className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 p-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,0.7fr)_minmax(0,0.9fr)_auto]"
                >
                  <ProductPicker
                    ariaLabel={`Product ${index + 1}`}
                    products={products}
                    value={line.productId}
                    autoFocus={focusRow === index}
                    onChange={(productId) => {
                      updateLine(index, { productId });
                      if (index === form.lines.length - 1) addLine();
                    }}
                  />
                  <Input
                    aria-label={`Quantity ${index + 1}`}
                    type="number"
                    min={1}
                    step={1}
                    value={line.quantity}
                    onChange={(event) => updateLine(index, { quantity: event.target.value })}
                    placeholder="Qty"
                  />
                  <Input
                    aria-label={`Unit price ${index + 1}`}
                    type="number"
                    min={0}
                    step="any"
                    value={line.unitPrice}
                    onChange={(event) => updateLine(index, { unitPrice: event.target.value })}
                    placeholder="Agreed price"
                  />
                  <Button
                    variant="ghost"
                    aria-label="Remove line"
                    onClick={() =>
                      update(
                        'lines',
                        form.lines.filter((_, rowIndex) => rowIndex !== index),
                      )
                    }
                  >
                    <Trash2 className="h-4 w-4 text-slate-500" />
                  </Button>
                  {product ? (
                    <p className="text-[13px] text-slate-500 sm:col-span-4">
                      {formatNumber(product.totalStock)} {product.unit} in stock ·{' '}
                      {product.category ?? 'No category'}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>

        </section>
      </div>
    </Modal>
  );
}

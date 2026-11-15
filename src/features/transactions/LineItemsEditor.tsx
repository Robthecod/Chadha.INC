import { Plus, Trash2 } from 'lucide-react';
import type { ProductRecord } from '@/types/domain';
import { formatNumber } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Field';

export interface DraftLine {
  productId: string;
  quantity: string;
}

export function LineItemsEditor({
  lines,
  onChange,
  products,
  errors,
  stockHint,
  signed = false,
}: {
  lines: DraftLine[];
  onChange: (lines: DraftLine[]) => void;
  products: ProductRecord[];
  errors: Record<string, string>;
  stockHint?: { warehouseLabel: string; quantityFor: (productId: string) => number };
  signed?: boolean;
}) {
  const total = lines.reduce((sum, line) => {
    const quantity = Number(line.quantity);
    return Number.isFinite(quantity) ? sum + quantity : sum;
  }, 0);

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <div>
          <p className="text-[13px] font-medium text-slate-600">
            Products <span className="text-rose-500">*</span>
          </p>
          <p className="text-[13px] text-slate-500">One line per product. Quantities are whole units.</p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          icon={<Plus className="h-3.5 w-3.5" />}
          onClick={() => onChange([...lines, { productId: '', quantity: '' }])}
        >
          Add line
        </Button>
      </div>

      <div className="space-y-2">
        {lines.map((line, index) => {
          const product = products.find((item) => item.id === line.productId);
          return (
            <div key={index} className="rounded-lg border border-slate-200 p-2">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_110px_auto]">
                <div>
                  <Select
                    aria-label={`Product ${index + 1}`}
                    value={line.productId}
                    invalid={Boolean(errors[`items.${index}.productId`])}
                    onChange={(event) => {
                      const next = [...lines];
                      next[index] = { ...next[index], productId: event.target.value };
                      onChange(next);
                    }}
                  >
                    <option value="">Select product…</option>
                    {products.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.code} — {option.descriptionEnglish}
                      </option>
                    ))}
                  </Select>
                  {errors[`items.${index}.productId`] ? (
                    <p className="field-error">{errors[`items.${index}.productId`]}</p>
                  ) : null}
                </div>

                <div>
                  <div className="relative">
                    <Input
                      aria-label={`Quantity ${index + 1}`}
                      type="number"
                      step={1}
                      value={line.quantity}
                      placeholder={signed ? '±0' : '0'}
                      invalid={Boolean(errors[`items.${index}.quantity`])}
                      onChange={(event) => {
                        const next = [...lines];
                        next[index] = { ...next[index], quantity: event.target.value };
                        onChange(next);
                      }}
                      className="pr-10"
                    />
                    {product ? (
                      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[13px] text-slate-500">
                        {product.unit}
                      </span>
                    ) : null}
                  </div>
                  {errors[`items.${index}.quantity`] ? (
                    <p className="field-error">{errors[`items.${index}.quantity`]}</p>
                  ) : null}
                </div>

                <Button
                  variant="ghost"
                  aria-label="Remove line"
                  disabled={lines.length === 1}
                  onClick={() => onChange(lines.filter((_, rowIndex) => rowIndex !== index))}
                >
                  <Trash2 className="h-4 w-4 text-slate-500" />
                </Button>
              </div>

              {stockHint && line.productId ? (
                <p className="mt-1.5 text-[13px] text-slate-500">
                  {stockHint.warehouseLabel}:{' '}
                  <span className="font-medium text-slate-700">
                    {formatNumber(stockHint.quantityFor(line.productId))}
                  </span>{' '}
                  available
                  {Number(line.quantity) > stockHint.quantityFor(line.productId)
                    ? ' — dispatch will be blocked if this is short'
                    : ''}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
        <p className="text-[13px] text-slate-500">
          {lines.filter((line) => line.productId).length} product line
          {lines.filter((line) => line.productId).length === 1 ? '' : 's'}
        </p>
        <p className="text-[13px] text-slate-600">
          Total units: <span className="font-semibold text-slate-900">{formatNumber(total)}</span>
        </p>
      </div>
    </div>
  );
}

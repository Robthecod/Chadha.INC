import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { ProductRecord } from '@/types/domain';
import { formatNumber } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { ProductPicker } from '@/components/ui/ProductPicker';
import { eventToCombo, normalizeCombo, usePreferences } from '@/state/preferences';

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
  const { preferences, shortcutLabel } = usePreferences();
  const [focusRow, setFocusRow] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const total = lines.reduce((sum, line) => {
    const quantity = Number(line.quantity);
    return Number.isFinite(quantity) ? sum + quantity : sum;
  }, 0);

  // Clear the focus request once the new row has mounted.
  useEffect(() => {
    if (focusRow === null) return;
    const timer = window.setTimeout(() => setFocusRow(null), 0);
    return () => window.clearTimeout(timer);
  }, [focusRow]);

  const addRow = () => {
    onChange([...lines, { productId: '', quantity: '' }]);
    setFocusRow(lines.length);
  };

  const rowShortcut = normalizeCombo(preferences.shortcuts['add-row']);

  return (
    <div
      ref={containerRef}
      onKeyDown={(event) => {
        if (eventToCombo(event) !== rowShortcut) return;
        event.preventDefault();
        addRow();
      }}
    >
      <div className="mb-2 flex items-start justify-between gap-3">
        <div>
          <p className="text-[13px] font-medium text-slate-600">
            Products <span className="text-rose-500">*</span>
          </p>
          <p className="text-[13px] text-slate-500">
            One line per product. Picking a product on the last line adds the next line for you.
          </p>
        </div>
        <div className="flex flex-none items-center gap-2">
          <span className="hidden text-[12px] text-slate-400 sm:inline">{shortcutLabel('add-row')}</span>
          <Button size="sm" variant="secondary" icon={<Plus className="h-3.5 w-3.5" />} onClick={addRow}>
            Add product
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        {lines.map((line, index) => {
          const product = products.find((item) => item.id === line.productId);
          const isLast = index === lines.length - 1;
          return (
            <div key={index} className="rounded-lg border border-slate-200 p-2">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_110px_auto]">
                <div>
                  <ProductPicker
                    ariaLabel={`Product ${index + 1}`}
                    products={products}
                    value={line.productId}
                    invalid={Boolean(errors[`items.${index}.productId`])}
                    autoFocus={focusRow === index}
                    onChange={(productId) => {
                      const next = [...lines];
                      next[index] = { ...next[index], productId };
                      // Continuous entry: the last line always offers a fresh row.
                      if (isLast) next.push({ productId: '', quantity: '' });
                      onChange(next);
                      if (isLast) setFocusRow(index + 1);
                    }}
                  />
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

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ImageOff, Search } from 'lucide-react';
import type { ProductRecord } from '@/types/domain';
import { normalizeSearch } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Modal } from '@/components/ui/Modal';

function searchHaystack(product: ProductRecord): string {
  return normalizeSearch(
    [
      product.code,
      product.descriptionEnglish,
      product.descriptionSpanish ?? '',
      product.descriptionFrench ?? '',
      product.brand ?? '',
      product.applicationBrand ?? '',
      product.applicationModel ?? '',
      product.category ?? '',
      product.vendor ?? '',
      ...product.identifiers.map((identifier) => identifier.value),
      ...product.suppliers.map((link) => link.supplierPartNo),
    ].join(' '),
  );
}

function matchingIdentifier(product: ProductRecord, query: string): string | null {
  const needle = normalizeSearch(query);
  if (!needle) return null;
  const hit = product.identifiers.find((identifier) => normalizeSearch(identifier.value).includes(needle));
  return hit ? hit.value : null;
}

function Thumb({ product }: { product: ProductRecord }) {
  const url = product.photoUrl ?? product.images.find((image) => image.isMaster)?.url ?? product.images[0]?.url;
  if (!url) {
    return (
      <div className="flex h-9 w-9 flex-none items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-400">
        <ImageOff className="h-3.5 w-3.5" />
      </div>
    );
  }
  return (
    <img
      src={url}
      alt=""
      className="h-9 w-9 flex-none rounded-md border border-slate-200 object-cover"
      loading="lazy"
    />
  );
}

/**
 * Searchable product selection used everywhere a document row is filled in.
 * Searching ignores case, spaces and hyphens, so "oe-12345" finds "OE 12345".
 */
export function ProductPicker({
  products,
  value,
  onChange,
  ariaLabel,
  invalid = false,
  placeholder = 'Select product…',
  autoFocus = false,
}: {
  products: ProductRecord[];
  value: string;
  onChange: (productId: string, product: ProductRecord) => void;
  ariaLabel: string;
  invalid?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (autoFocus) buttonRef.current?.focus();
  }, [autoFocus]);

  const selected = products.find((product) => product.id === value) ?? null;
  const haystacks = useMemo(
    () => new Map(products.map((product) => [product.id, searchHaystack(product)])),
    [products],
  );

  const results = useMemo(() => {
    const needle = normalizeSearch(query);
    const pool = needle
      ? products.filter((product) => (haystacks.get(product.id) ?? '').includes(needle))
      : products;
    return pool.slice(0, 60);
  }, [products, query, haystacks]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
  }, [open]);

  useEffect(() => {
    if (active >= results.length) setActive(0);
  }, [results.length, active]);

  const choose = (product: ProductRecord) => {
    onChange(product.id, product);
    setOpen(false);
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={cn(
          'focus-ring flex h-10 w-full items-center gap-2 rounded-xl border bg-white px-3 text-left text-[13px] shadow-sm transition-all duration-150 hover:border-slate-400 hover:shadow-lifted',
          invalid ? 'border-rose-400' : 'border-slate-300',
          selected ? 'text-slate-900' : 'text-slate-500',
        )}
      >
        {selected ? <Thumb product={selected} /> : null}
        <span className="min-w-0 flex-1 truncate">
          {selected ? (
            <>
              <span className="font-medium">{selected.code}</span>
              <span className="text-slate-500"> — {selected.descriptionEnglish}</span>
            </>
          ) : (
            placeholder
          )}
        </span>
        <ChevronDown className="h-3.5 w-3.5 flex-none text-slate-400" />
      </button>

      <Modal open={open} onClose={() => setOpen(false)} title="Select a product" size="md">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            autoFocus
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActive((current) => Math.min(current + 1, results.length - 1));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActive((current) => Math.max(current - 1, 0));
              } else if (event.key === 'Enter') {
                const product = results[active];
                if (product) {
                  event.preventDefault();
                  choose(product);
                }
              }
            }}
            placeholder="Search by name, code, OE or any registered number"
            className="focus-ring h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-[14px] text-slate-900 placeholder:text-slate-400"
          />
        </div>

        <p className="mt-2 text-[12px] text-slate-500">
          {results.length} {results.length === 1 ? 'product' : 'products'}
          {query ? ` matching “${query}”` : ''}. Hyphens and spaces are ignored.
        </p>

        <div ref={listRef} className="mt-2 max-h-[52vh] overflow-y-auto rounded-md border border-slate-200">
          {results.length === 0 ? (
            <p className="px-3 py-6 text-center text-[13px] text-slate-500">No product matches that search.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {results.map((product, index) => {
                const identifier = matchingIdentifier(product, query);
                return (
                  <li key={product.id}>
                    <button
                      type="button"
                      onMouseEnter={() => setActive(index)}
                      onClick={() => choose(product)}
                      className={cn(
                        'flex w-full items-center gap-3 px-3 py-2 text-left',
                        index === active ? 'bg-accent-50' : 'bg-white',
                      )}
                    >
                      <Thumb product={product} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-slate-900">
                          {product.code} — {product.descriptionEnglish}
                        </span>
                        <span className="mt-0.5 block truncate text-[12px] text-slate-500">
                          {[
                            product.brand,
                            identifier ? `matched ${identifier}` : null,
                            product.applicationModel,
                            `${formatNumber(product.totalStock)} ${product.unit} in stock`,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Modal>
    </>
  );
}

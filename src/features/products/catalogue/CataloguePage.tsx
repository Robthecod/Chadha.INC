import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckSquare, Printer, Square, X } from 'lucide-react';
import type { IdentifierType, ProductRecord } from '@/types/domain';
import { useAppData } from '@/state/AppDataContext';
import { usePreferences } from '@/state/preferences';
import { useAsync } from '@/hooks/useAsync';
import { normalizeSearch } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { PageHeader, Card, LoadingState, InlineError, EmptyState } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { Input, Select, Checkbox } from '@/components/ui/Field';
import { Badge } from '@/components/ui/Badge';
import { ExportMenu } from '@/features/exports/ExportMenu';
import { exportCardsToPdf, exportSpecToPdf } from '@/features/exports/pdf';
import { exportSpecToDocx } from '@/features/exports/docx';
import { exportSpecToXlsx } from '@/features/exports/xlsx';

const dimensionUnitLabel = { in: 'in', cm: 'cm' } as const;
const weightUnitLabel = { kg: 'kg', lb: 'lbs', t: 't' } as const;

interface FieldOption {
  key: string;
  label: string;
  group: 'Identifiers' | 'Descriptions' | 'Attributes' | 'Media';
}

function dimensionsText(product: ProductRecord): string | null {
  const parts: string[] = [];
  if (product.lengthValue !== null) parts.push(`L ${product.lengthValue}`);
  if (product.breadthValue !== null) parts.push(`B ${product.breadthValue}`);
  if (product.heightValue !== null) parts.push(`H ${product.heightValue}`);
  if (parts.length === 0) return null;
  return `${parts.join(' × ')} ${dimensionUnitLabel[product.dimensionUnit]}`;
}

function fieldValue(product: ProductRecord, key: string): string | null {
  if (key === 'code') return product.code;
  if (key.startsWith('id:')) {
    const typeKey = key.slice(3);
    return product.identifiers.find((identifier) => identifier.typeKey === typeKey)?.value ?? null;
  }
  switch (key) {
    case 'descriptionEnglish':
      return product.descriptionEnglish;
    case 'descriptionSpanish':
      return product.descriptionSpanish;
    case 'descriptionFrench':
      return product.descriptionFrench;
    case 'application':
      return (
        [product.applicationBrand, product.applicationModel].filter(Boolean).join(' · ') || null
      );
    case 'remarks':
      return product.remarks;
    case 'brand':
      return product.brand;
    case 'vendor':
      return product.vendor;
    case 'unit':
      return product.unit;
    case 'dimensions':
      return dimensionsText(product);
    case 'weight':
      return product.weightValue === null
        ? null
        : `${product.weightValue} ${weightUnitLabel[product.weightUnit]}`;
    default:
      return null;
  }
}

const DEFAULT_FIELDS = [
  'code',
  'id:oe_part_no',
  'descriptionEnglish',
  'brand',
  'unit',
  'image',
];

export function CataloguePage() {
  const { db } = useAppData();
  const { preferences } = usePreferences();
  const { data, loading, error, reload } = useAsync(async () => {
    const [products, identifierTypes] = await Promise.all([
      db.listProducts(),
      db.listIdentifierTypes(),
    ]);
    return { products, identifierTypes };
  }, []);

  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(() => searchParams.get('q') ?? '');
  const [category, setCategory] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [fields, setFields] = useState<Set<string>>(new Set(DEFAULT_FIELDS));
  const [preview, setPreview] = useState(false);

  const products = (data?.products ?? []).filter((product) => product.isActive);
  const identifierTypes: IdentifierType[] = data?.identifierTypes ?? [];

  const fieldOptions: FieldOption[] = useMemo(
    () => [
      { key: 'code', label: 'HERO CODE (internal code)', group: 'Identifiers' },
      ...identifierTypes.map((type) => ({
        key: `id:${type.key}`,
        label: type.label,
        group: 'Identifiers' as const,
      })),
      { key: 'descriptionEnglish', label: 'English description', group: 'Descriptions' },
      { key: 'descriptionSpanish', label: 'Spanish description', group: 'Descriptions' },
      { key: 'descriptionFrench', label: 'French description', group: 'Descriptions' },
      { key: 'application', label: 'Application brand & model', group: 'Attributes' },
      { key: 'remarks', label: 'Remarks', group: 'Attributes' },
      { key: 'brand', label: 'Brand', group: 'Attributes' },
      { key: 'vendor', label: 'Vendor', group: 'Attributes' },
      { key: 'unit', label: 'Unit', group: 'Attributes' },
      { key: 'dimensions', label: 'Dimensions', group: 'Attributes' },
      { key: 'weight', label: 'Weight', group: 'Attributes' },
      { key: 'image', label: 'Product image (master)', group: 'Media' },
    ],
    [identifierTypes],
  );

  const categories = useMemo(
    () =>
      Array.from(
        new Set(products.map((product) => product.category).filter(Boolean) as string[]),
      ).sort(),
    [products],
  );

  const matching = useMemo(() => {
    const query = normalizeSearch(search);
    return products.filter((product) => {
      if (category && product.category !== category) return false;
      if (!query) return true;
      const haystack = [
        product.code,
        product.descriptionEnglish,
        product.descriptionSpanish ?? '',
        product.descriptionFrench ?? '',
        product.brand ?? '',
        product.vendor ?? '',
        product.category ?? '',
        ...product.identifiers.map((identifier) => identifier.value),
        ...product.suppliers.map((link) => link.supplierPartNo),
      ];
      return haystack.some((value) => normalizeSearch(value).includes(query));
    });
  }, [products, search, category]);

  const selectedProducts = products.filter((product) => selectedIds.has(product.id));

  const toggleField = (key: string) => {
    setFields((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleProduct = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  /** Selects every product matching the current search/filters, not the page. */
  const selectAllMatching = () => {
    setSelectedIds(new Set(matching.map((product) => product.id)));
  };

  const clearSelection = () => setSelectedIds(new Set());

  const exportPdf = () => {
    // Browsers print the preview area and offer "Save as PDF" in the dialog.
    window.print();
  };

  /** Builds the same content as the preview for DOCX and XLSX. */
  const buildCatalogueSpec = () => {
    const options = fieldOptions.filter((option) => fields.has(option.key));
    const photoColumn = options.findIndex((option) => option.key === 'image');
    return {
      title: 'Product catalogue',
      subtitle: `${selectedProducts.length} products · ${new Date().toLocaleDateString()}`,
      columns: options.map((option) => ({ header: option.label, width: 1 })),
      includePhotos: preferences.exportPhotos && photoColumn >= 0,
      photoColumn: photoColumn >= 0 ? photoColumn : undefined,
      rowPhotos: selectedProducts.map((product) => product.photoUrl),
      rows: selectedProducts.map((product) =>
        options.map((option) => {
          const value = fieldValue(product, option.key);
          return Array.isArray(value) ? value.join(', ') : (value ?? '');
        }),
      ),
      fileName: `product-catalogue-${new Date().toISOString().slice(0, 10)}`,
    };
  };

  const exportCatalogue = async (format: 'pdf' | 'docx' | 'xlsx') => {
    if (format === 'docx') {
      await exportSpecToDocx(buildCatalogueSpec());
      return;
    }
    if (format === 'xlsx') {
      await exportSpecToXlsx(buildCatalogueSpec());
      return;
    }
    const cards = Array.from(document.querySelectorAll<HTMLElement>('.catalogue-grid .catalogue-card'));
    if (cards.length > 0) {
      await exportCardsToPdf(cards, buildCatalogueSpec().fileName);
      return;
    }
    await exportSpecToPdf(buildCatalogueSpec());
  };

  if (loading && !data) {
    return (
      <div>
        <PageHeader title="Catalogue PDF" />
        <Card>
          <LoadingState label="Loading the catalogue…" />
        </Card>
      </div>
    );
  }

  if (preview) {
    return (
      <div className="print-area-container">
          <div className="catalogue-export-header print-area">
            <p className="catalogue-export-title">Product catalogue</p>
            <p className="catalogue-export-meta">
              {selectedProducts.length}{' '}
              {selectedProducts.length === 1 ? 'product' : 'products'} ·{' '}
              {fields.size} field{fields.size === 1 ? '' : 's'} · Printed{' '}
              {new Date().toLocaleDateString(undefined, {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </p>
          </div>

          <div className="print-hide">
          <PageHeader
            title="Catalogue preview"
            description={`${selectedProducts.length} product${
              selectedProducts.length === 1 ? '' : 's'
            } · ${fields.size} field${fields.size === 1 ? '' : 's'} selected. This is exactly what the PDF will contain.`}
            actions={
              <>
                <Button
                  variant="secondary"
                  icon={<ArrowLeft className="h-3.5 w-3.5" />}
                  onClick={() => setPreview(false)}
                >
                  Back to selection
                </Button>
                <Button variant="secondary" icon={<Printer className="h-3.5 w-3.5" />} onClick={exportPdf}>
                  Print
                </Button>
                <ExportMenu onExport={exportCatalogue} />
              </>
            }
          />
          <p className="mb-4 text-[13px] text-slate-500 print-hide">
            Export creates a real PDF, Word or Excel file from the products you selected. Print
            still opens the browser dialog, and headers and controls are never included.
          </p>
        </div>

        <div className="print-area-container">
          <div className="catalogue-export-header print-area">
            <p className="catalogue-export-title">Product catalogue</p>
            <p className="catalogue-export-meta">
              {selectedProducts.length}{' '}
              {selectedProducts.length === 1 ? 'product' : 'products'} ·{' '}
              {fields.size} field{fields.size === 1 ? '' : 's'} · Printed{' '}
              {new Date().toLocaleDateString(undefined, {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </p>
          </div>

            <div className="catalogue-export-header print-area">
              <p className="catalogue-export-title">Product catalogue</p>
              <p className="catalogue-export-meta">
                {selectedProducts.length}{' '}
                {selectedProducts.length === 1 ? 'product' : 'products'} ·{' '}
                {fields.size} field{fields.size === 1 ? '' : 's'} · Printed{' '}
                {new Date().toLocaleDateString(undefined, {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })}
              </p>
            </div>          </div>

          <div className="catalogue-grid print-area">
            {selectedProducts.map((product) => (
              <article key={product.id} className="catalogue-card">
              <div className="catalogue-card-media">
                {fields.has('image') && product.photoUrl ? (
                  <img src={product.photoUrl} alt={product.descriptionEnglish} />
                ) : (
                  <div className="catalogue-missing-image">
                    <span className="catalogue-missing-code">{product.code}</span>
                    <span className="catalogue-missing-label">no image</span>
                  </div>
                )}
              </div>
              <div className="catalogue-card-body">
                <p className="catalogue-code">{product.code}</p>
                {fields.has('descriptionEnglish') && product.descriptionEnglish ? (
                  <p className="catalogue-title">{product.descriptionEnglish}</p>
                ) : null}
                <dl className="catalogue-fields">
                  {fieldOptions
                    .filter(
                      (option) =>
                        fields.has(option.key) &&
                        !['code', 'descriptionEnglish', 'image'].includes(option.key),
                    )
                    .map((option) => {
                      const value = fieldValue(product, option.key);
                      if (!value) return null;
                      return (
                        <div key={option.key} className="catalogue-field">
                          <dt>{option.label}</dt>
                          <dd>{value}</dd>
                        </div>
                      );
                    })}
                </dl>
              </div>
            </article>
            ))}
          </div>
          {selectedProducts.length === 0 ? (
            <EmptyState title="No products selected" description="Go back and select at least one product." />
          ) : null}
        </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Catalogue PDF"
        description="Choose products and the exact fields to include, review the preview, then export a professional product-card catalogue."
        actions={
          <Link
            to="/products"
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-[13px] font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Products
          </Link>
        }
      />

      {error ? (
        <div className="mb-4">
          <InlineError message={error} onRetry={reload} />
        </div>
      ) : null}

      <div className="grid gap-3 xl:grid-cols-12">
        <Card className="xl:col-span-7" padded={false}>
          <div className="flex flex-col gap-2 border-b border-slate-200 p-3 sm:flex-row sm:items-center">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search products, identifiers or supplier codes"
              aria-label="Search products for the catalogue"
              className="flex-1"
            />
            <Select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              aria-label="Filter catalogue by category"
              className="sm:w-[180px]"
            >
              <option value="">All categories</option>
              {categories.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
            <p className="text-[13px] text-slate-500">
              {matching.length} matching · {selectedIds.size} selected
              {selectedIds.size === 0 ? '' : ` · ${matching.length - selectedIds.size} remaining`}
            </p>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                icon={<CheckSquare className="h-3.5 w-3.5" />}
                onClick={selectAllMatching}
              >
                Select all matching
              </Button>
              <Button size="sm" variant="ghost" onClick={clearSelection} icon={<X className="h-3.5 w-3.5" />}>
                Clear
              </Button>
            </div>
          </div>

          <ul className="max-h-[520px] divide-y divide-slate-100 overflow-y-auto">
            {matching.map((product) => {
              const checked = selectedIds.has(product.id);
              return (
                <li key={product.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-slate-50">
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 rounded border-slate-300 accent-ink-900"
                      checked={checked}
                      onChange={() => toggleProduct(product.id)}
                    />
                    {product.photoUrl ? (
                      <img
                        src={product.photoUrl}
                        alt=""
                        className="h-9 w-9 shrink-0 rounded border border-slate-200 bg-white object-contain p-0.5"
                      />
                    ) : (
                      <span className="h-9 w-9 shrink-0 rounded border border-dashed border-slate-200" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-[13px] font-medium text-slate-800">
                        {product.code}
                      </p>
                      <p className="truncate text-[13px] text-slate-600">
                        {product.descriptionEnglish}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      {product.category ? <Badge tone="outline">{product.category}</Badge> : null}
                      <p className="mt-1 text-[13px] text-slate-500">
                        {formatNumber(product.totalStock)} {product.unit}
                      </p>
                    </div>
                  </label>
                </li>
              );
            })}
          </ul>
          {matching.length === 0 ? (
            <EmptyState
              icon={<Square className="h-4 w-4" />}
              title="No products match"
              description="Adjust the search or category filter."
            />
          ) : null}
        </Card>

        <Card className="xl:col-span-5" padded={false}>
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-[16px] font-semibold text-slate-900">Fields to include</h2>
            <p className="mt-1 text-[13px] leading-5 text-slate-500">
              This applies to the current export only; product records are not changed.
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {(['Identifiers', 'Descriptions', 'Attributes', 'Media'] as const).map((group) => (
              <div key={group} className="px-5 py-3">
                <p className="mb-2 text-[13px] font-medium text-slate-600">{group}</p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {fieldOptions
                    .filter((option) => option.group === group)
                    .map((option) => (
                      <Checkbox
                        key={option.key}
                        label={option.label}
                        checked={fields.has(option.key)}
                        onChange={() => toggleField(option.key)}
                      />
                    ))}
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-slate-200 p-4">
            <Button
              variant="primary"
              className="w-full justify-center"
              icon={<Printer className="h-3.5 w-3.5" />}
              disabled={selectedProducts.length === 0 || fields.size === 0}
              onClick={() => setPreview(true)}
            >
              Preview {selectedProducts.length} product
              {selectedProducts.length === 1 ? '' : 's'}
              {selectedProducts.length > 0 && fields.size > 0 ? ` · ${fields.size} field${fields.size === 1 ? '' : 's'}` : ''}
            </Button>
            {selectedProducts.length === 0 ? (
              <p className="mt-2 text-center text-[13px] text-slate-500">
                Select at least one product to preview.
              </p>
            ) : null}
          </div>
        </Card>
      </div>
    </div>
  );
}

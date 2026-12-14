import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FileText, Package, Pencil, Plus, Search, Upload, X } from 'lucide-react';
import type { ProductRecord } from '@/types/domain';
import { useAppData } from '@/state/AppDataContext';
import { useAsync } from '@/hooks/useAsync';
import { formatNumber } from '@/lib/format';
import { normalizeCode, normalizeSearch } from '@/lib/errors';
import { PageHeader, Card, LoadingState, InlineError, EmptyState } from '@/components/ui/Layout';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Field';
import { Badge } from '@/components/ui/Badge';
import { Checkbox } from '@/components/ui/Field';
import { ProductFormModal } from './ProductFormModal';
import { ProductDetailModal } from './ProductDetailModal';
import { ImportProductsModal } from './import/ImportProductsModal';

export function ProductsPage() {
  const { db } = useAppData();
  const { data, loading, error, reload } = useAsync(async () => {
    const [products, identifierTypes, suppliers] = await Promise.all([
      db.listProducts(),
      db.listIdentifierTypes(),
      db.listSuppliers(),
    ]);
    return { products, identifierTypes, suppliers };
  }, []);

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(() => searchParams.get('q') ?? '');
  const [brand, setBrand] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<ProductRecord | null>(null);

  const products = data?.products ?? [];

  const brands = useMemo(
    () =>
      Array.from(new Set(products.map((product) => product.brand).filter(Boolean) as string[])).sort(),
    [products],
  );

  const filtered = useMemo(() => {
    const query = normalizeCode(search);

    return products.filter((product) => {
      if (!showArchived && !product.isActive) return false;
      if (brand && product.brand !== brand) return false;
      if (supplierId && !product.suppliers.some((link) => link.supplierId === supplierId)) {
        return false;
      }
      if (!query) return true;

      const haystack = [
        product.code,
        product.descriptionEnglish,
        product.descriptionSpanish ?? '',
        product.descriptionFrench ?? '',
        product.brand ?? '',
        product.category ?? '',
        product.applicationBrand ?? '',
        product.applicationModel ?? '',
        ...product.identifiers.map((identifier) => identifier.value),
        ...product.suppliers.map((link) => `${link.supplierPartNo} ${link.supplierName}`),
      ];

      // Separator-insensitive: OE-12345, OE12345 and OE 12345 all match.
      return haystack.some((value) => normalizeSearch(value).includes(normalizeSearch(query)));
    });
  }, [products, search, brand, supplierId, showArchived]);

  const selected = selectedId ? products.find((product) => product.id === selectedId) ?? null : null;

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (product: ProductRecord) => {
    setSelectedId(null);
    setEditing(product);
    setFormOpen(true);
  };

  // Keyboard shortcuts and other screens ask this page to act.
  useEffect(() => {
    const onAction = (event: Event) => {
      const detail = (event as CustomEvent<{ id: string }>).detail;
      if (detail?.id === 'add-product') openCreate();
      if (detail?.id === 'search-products') {
        document.getElementById('productSearch')?.focus();
      }
    };
    window.addEventListener('erp:action', onAction);
    return () => window.removeEventListener('erp:action', onAction);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const columns: Column<ProductRecord>[] = [
    {
      key: 'code',
      header: 'Code',
      render: (row) => (
        <span className="inline-flex items-center gap-1.5">
          <span className="font-mono text-[13px] font-medium text-slate-900">{row.code}</span>
          {!row.isActive ? <Badge tone="outline">Archived</Badge> : null}
        </span>
      ),
      sortValue: (row) => row.code,
      hideBelow: 'sm',
    },
    {
      key: 'product',
      header: 'Product',
      render: (row) => (
        <div className="flex min-w-0 max-w-[340px] items-center gap-2.5 sm:min-w-[240px]">
          {row.photoUrl ? (
            <div className="h-9 w-9 shrink-0 overflow-hidden rounded border border-slate-200 bg-slate-50">
              <img
                src={row.photoUrl}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover"
              />
            </div>
          ) : null}
          <div className="min-w-0">
            <p className="font-mono text-[13px] font-medium text-slate-600 sm:hidden">{row.code}</p>
            <p className="truncate font-medium text-slate-800">{row.descriptionEnglish}</p>
            <p className="mt-0.5 truncate text-[13px] text-slate-500">
              {[row.brand, row.applicationBrand, row.applicationModel].filter(Boolean).join(' · ') ||
                'No application recorded'}
            </p>
          </div>
        </div>
      ),
      sortValue: (row) => row.descriptionEnglish,
    },
    {
      key: 'identifiers',
      header: 'Identifiers',
      render: (row) => (
        <div className="flex max-w-[260px] flex-wrap gap-1">
          {row.identifiers.length === 0 ? (
            <span className="text-[13px] text-slate-500">None</span>
          ) : (
            <>
              {row.identifiers.slice(0, 2).map((identifier) => (
                <span
                  key={identifier.id}
                  className="inline-flex max-w-full items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[13px] text-slate-600"
                  title={`${identifier.typeLabel}: ${identifier.value}`}
                >
                  <span className="text-slate-500">
                    {identifier.typeLabel.replace(' CODE', '').replace(/ PART NO\.?$/, '')}
                  </span>
                  <span className="truncate font-mono text-slate-700">{identifier.value}</span>
                </span>
              ))}
              {row.identifiers.length > 2 ? (
                <span className="text-[13px] text-slate-500">
                  +{row.identifiers.length - 2}
                </span>
              ) : null}
            </>
          )}
        </div>
      ),
      hideBelow: 'lg',
    },
    {
      key: 'vendor',
      header: 'Vendor',
      render: (row) =>
        row.vendor ? (
          <span className="text-[13px] text-slate-700">{row.vendor}</span>
        ) : (
          <span className="text-[13px] text-slate-500">—</span>
        ),
      sortValue: (row) => row.vendor ?? '',
      hideBelow: 'lg',
    },
    {
      key: 'suppliers',
      header: 'Suppliers',
      render: (row) => (
        <div className="max-w-[210px]">
          {row.suppliers.length === 0 ? (
            <span className="text-[13px] text-slate-500">None</span>
          ) : (
            <>
              <p className="truncate text-[13px] text-slate-700">
                {row.suppliers.find((link) => link.isPreferred)?.supplierName ??
                  row.suppliers[0].supplierName}
              </p>
              <p className="text-[13px] text-slate-500">
                {row.suppliers.length} supplier{row.suppliers.length === 1 ? '' : 's'}
              </p>
            </>
          )}
        </div>
      ),
      sortValue: (row) => row.suppliers.length,
      align: 'left',
      hideBelow: 'lg',
    },
    {
      key: 'stock',
      header: 'Stock',
      align: 'right',
      render: (row) => (
        <div>
          <p className="text-[13px] font-semibold text-slate-900">
            {formatNumber(row.totalStock)}
            <span className="ml-1 text-[13px] font-normal text-slate-500">{row.unit}</span>
          </p>
          <p className="mt-0.5 hidden text-[13px] text-slate-500 sm:block">
            {row.stockByWarehouse
              .map((warehouse) => `${warehouse.warehouseCode} ${formatNumber(warehouse.quantity)}`)
              .join(' · ')}
          </p>
        </div>
      ),
      sortValue: (row) => row.totalStock,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      hideBelow: 'md',
      render: (row) => (
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Edit ${row.code}`}
          icon={<Pencil className="h-3.5 w-3.5" />}
          onClick={(event) => {
            event.stopPropagation();
            openEdit(row);
          }}
        />
      ),
    },
  ];

  const hasFilters = Boolean(search || brand || supplierId);

  return (
    <div>
      <PageHeader
        eyebrow="Catalogue"
        title="Products"
        description="One record per distinct component. Identifiers and supplier codes resolve back to the same product."
        actions={
          <>
            <Button
              variant="secondary"
              icon={<FileText className="h-3.5 w-3.5" />}
              onClick={() =>
                navigate(
                  search ? `/products/catalogue?q=${encodeURIComponent(search)}` : '/products/catalogue',
                )
              }
            >
              Catalogue PDF
            </Button>
            <Button
              variant="secondary"
              icon={<Upload className="h-3.5 w-3.5" />}
              onClick={() => setImportOpen(true)}
            >
              Import products
            </Button>
            <Button variant="primary" icon={<Plus className="h-3.5 w-3.5" />} onClick={openCreate}>
              Add product
            </Button>
          </>
        }
      />

      {error ? (
        <div className="mb-4">
          <InlineError message={error} onRetry={reload} />
        </div>
      ) : null}

      <Card padded={false}>
        <div className="flex flex-col gap-2 border-b border-slate-200 p-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <Input
              id="productSearch"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search products"
              className="pl-8"
              aria-label="Search products"
            />
          </div>
          <div className="flex gap-2">
            <Select
              value={brand}
              onChange={(event) => setBrand(event.target.value)}
              aria-label="Filter by brand"
              className="w-full sm:w-[160px]"
            >
              <option value="">All brands</option>
              {brands.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </Select>
            <Select
              value={supplierId}
              onChange={(event) => setSupplierId(event.target.value)}
              aria-label="Filter by supplier"
              className="w-full sm:w-[190px]"
            >
              <option value="">All suppliers</option>
              {(data?.suppliers ?? []).map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
            </Select>
            <Checkbox
              label="Show archived"
              checked={showArchived}
              onChange={(event) => setShowArchived(event.target.checked)}
              className="whitespace-nowrap"
            />
            {hasFilters ? (
              <Button
                variant="ghost"
                size="md"
                onClick={() => {
                  setSearch('');
                  setBrand('');
                  setSupplierId('');
                  setShowArchived(false);
                }}
                icon={<X className="h-3.5 w-3.5" />}
              >
                Clear
              </Button>
            ) : null}
          </div>
        </div>

        {loading && !data ? (
          <LoadingState label="Loading the catalogue…" />
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
              <p className="text-[13px] text-slate-500">
                {filtered.length} of {products.length} products
              </p>
              {brand || supplierId ? (
                <div className="flex items-center gap-1.5">
                  {brand ? <Badge tone="outline">{brand}</Badge> : null}
                  {supplierId ? (
                    <Badge tone="outline">
                      {data?.suppliers.find((supplier) => supplier.id === supplierId)?.name}
                    </Badge>
                  ) : null}
                </div>
              ) : null}
            </div>
            <DataTable
              columns={columns}
              rows={filtered}
              getRowKey={(row) => row.id}
              onRowClick={(row) => setSelectedId(row.id)}
              defaultSort={{ key: 'code', dir: 'asc' }}
              minWidth={1040}
              empty={
                hasFilters ? (
                  <EmptyState
                    icon={<Search className="h-4 w-4" />}
                    title="No products match this search"
                    description="Try a different code, identifier or supplier filter."
                    action={
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setSearch('');
                          setBrand('');
                          setSupplierId('');
                        }}
                      >
                        Clear filters
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState
                    icon={<Package className="h-4 w-4" />}
                    title="No products yet"
                    description="Add the first component to start building the catalogue."
                    action={
                      <Button size="sm" variant="primary" onClick={openCreate}>
                        Add product
                      </Button>
                    }
                  />
                )
              }
            />
          </>
        )}
      </Card>

      {data ? (
        <ProductFormModal
          open={formOpen}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
          product={editing}
          identifierTypes={data.identifierTypes}
          suppliers={data.suppliers}
        />
      ) : null}

      {data ? (
        <ImportProductsModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          identifierTypes={data.identifierTypes}
          existingProducts={products}
        />
      ) : null}

      {selected ? (
        <ProductDetailModal
          product={selected}
          onClose={() => setSelectedId(null)}
          onEdit={() => openEdit(selected)}
        />
      ) : null}
    </div>
  );
}

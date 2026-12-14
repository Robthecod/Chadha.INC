import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Boxes,
  ClipboardEdit,
  PackageMinus,
  PackagePlus,
  Search,
  TriangleAlert,
} from 'lucide-react';
import type { MovementRecord } from '@/types/domain';
import { useAppData } from '@/state/AppDataContext';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime, formatNumber, formatQuantity, movementTypeLabel } from '@/lib/format';
import { normalizeCode, normalizeSearch } from '@/lib/errors';
import { cn } from '@/lib/utils';
import { PageHeader, Card, SectionHeader, LoadingState, InlineError, EmptyState } from '@/components/ui/Layout';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input, Select } from '@/components/ui/Field';
import { ProductDetailModal } from '@/features/products/ProductDetailModal';
import { StockActionModal, type StockActionMode } from './StockActionModal';

export function InventoryPage() {
  const { db } = useAppData();
  const { data, loading, error, reload } = useAsync(async () => {
    const [inventory, warehouses, products, suppliers, movements] = await Promise.all([
      db.listInventory(),
      db.listWarehouses(),
      db.listProducts(),
      db.listSuppliers(),
      db.listMovements({ limit: 200 }),
    ]);
    return { inventory, warehouses, products, suppliers, movements };
  }, []);

  const [searchParams] = useSearchParams();
  const requestedAction = searchParams.get('action');
  const initialAction: StockActionMode | null =
    requestedAction === 'receive' ||
    requestedAction === 'transfer' ||
    requestedAction === 'adjust' ||
    requestedAction === 'issue'
      ? requestedAction
      : null;

  const [viewWarehouseId, setViewWarehouseId] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(() => searchParams.get('low') === '1');
  const [action, setAction] = useState<StockActionMode | null>(initialAction);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);

  const [movementSearch, setMovementSearch] = useState('');
  const [movementWarehouse, setMovementWarehouse] = useState('');
  const [movementType, setMovementType] = useState('');

  const warehouses = data?.warehouses.filter((warehouse) => warehouse.isActive) ?? [];
  const activeViewWarehouse =
    viewWarehouseId === 'all'
      ? null
      : warehouses.find((warehouse) => warehouse.id === viewWarehouseId) ?? null;

  // Identifiers live on the product, so the stock search reads them from there.
  const identifierIndex = useMemo(() => {
    const index = new Map<string, string>();
    for (const product of data?.products ?? []) {
      index.set(
        product.id,
        normalizeSearch(
          [
            ...product.identifiers.map((identifier) => identifier.value),
            ...product.suppliers.map((link) => link.supplierPartNo),
            product.applicationBrand ?? '',
            product.applicationModel ?? '',
          ].join(' '),
        ),
      );
    }
    return index;
  }, [data?.products]);

  const rows = useMemo(() => {
    const query = normalizeSearch(search);
    return (data?.inventory ?? []).filter((row) => {
      if (lowOnly) {
        // The threshold is defined on combined stock across warehouses.
        if (row.lowStockThreshold === 0 || row.total > row.lowStockThreshold) return false;
      }
      if (!query) return true;
      const haystack = normalizeSearch(
        `${row.code} ${row.description} ${row.brand ?? ''} ${identifierIndex.get(row.productId) ?? ''}`,
      );
      return haystack.includes(query);
    });
  }, [data?.inventory, identifierIndex, search, lowOnly, activeViewWarehouse]);

  const filteredMovements = useMemo(() => {
    const query = normalizeCode(movementSearch);
    return (data?.movements ?? []).filter((movement) => {
      if (movementWarehouse && movement.warehouseId !== movementWarehouse) return false;
      if (movementType && movement.movementType !== movementType) return false;
      if (!query) return true;
      return `${movement.productCode} ${movement.description} ${movement.transactionReference ?? ''}`
        .toUpperCase()
        .includes(query);
    });
  }, [data?.movements, movementSearch, movementWarehouse, movementType]);

  const inventoryColumns: Column<(typeof rows)[number]>[] = [
    {
      key: 'product',
      header: 'Product',
      render: (row) => (
        <div className="min-w-0 max-w-[340px] sm:min-w-[220px]">
          <p className="font-mono text-[13px] font-medium text-slate-900">{row.code}</p>
          <p className="truncate text-[13px] text-slate-600">{row.description}</p>
          <p className="mt-0.5 text-[13px] text-slate-500 lg:hidden">
            {row.byWarehouse
              .map((entry) => {
                const code =
                  warehouses.find((warehouse) => warehouse.id === entry.warehouseId)?.code ?? '—';
                return `${code} ${formatNumber(entry.quantity)}`;
              })
              .join(' · ')}
          </p>
        </div>
      ),
      sortValue: (row) => row.code,
    },
    ...(activeViewWarehouse
      ? [
          {
            key: 'warehouse',
            header: activeViewWarehouse.code,
            align: 'right' as const,
            render: (row: (typeof rows)[number]) => {
              const quantity =
                row.byWarehouse.find((entry) => entry.warehouseId === activeViewWarehouse.id)
                  ?.quantity ?? 0;
              return (
                <span className={cn('text-[13px] font-medium', quantity === 0 && 'text-slate-500')}>
                  {formatNumber(quantity)}
                </span>
              );
            },
            sortValue: (row: (typeof rows)[number]) =>
              row.byWarehouse.find((entry) => entry.warehouseId === activeViewWarehouse.id)
                ?.quantity ?? 0,
            hideBelow: 'lg' as const,
          },
        ]
      : warehouses.map((warehouse) => ({
          key: `warehouse-${warehouse.id}`,
          header: warehouse.code,
          align: 'right' as const,
          render: (row: (typeof rows)[number]) => {
            const quantity =
              row.byWarehouse.find((entry) => entry.warehouseId === warehouse.id)?.quantity ?? 0;
            return (
              <span className={cn('text-[13px]', quantity === 0 && 'text-slate-500')}>
                {formatNumber(quantity)}
              </span>
            );
          },
          sortValue: (row: (typeof rows)[number]) =>
            row.byWarehouse.find((entry) => entry.warehouseId === warehouse.id)?.quantity ?? 0,
          hideBelow: 'lg' as const,
        }))),
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      render: (row) => (
        <span className="text-[13px] font-semibold text-slate-900">{formatNumber(row.total)}</span>
      ),
      sortValue: (row) => row.total,
    },
    {
      key: 'threshold',
      header: 'Threshold',
      align: 'right',
      render: (row) => (
        <span className="text-[13px] text-slate-500">
          {row.lowStockThreshold > 0 ? formatNumber(row.lowStockThreshold) : '—'}
        </span>
      ),
      sortValue: (row) => row.lowStockThreshold,
      hideBelow: 'lg',
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => {
        const total = row.total;
        const low = row.lowStockThreshold > 0 && total <= row.lowStockThreshold;
        if (total === 0) return <Badge tone="danger">Out of stock</Badge>;
        if (low) return <Badge tone="warning">Low stock</Badge>;
        return <Badge tone="success">In stock</Badge>;
      },
    },
  ];

  const movementColumns: Column<MovementRecord>[] = [
    {
      key: 'date',
      header: 'Date',
      render: (row) => <span className="whitespace-nowrap text-[13px]">{formatDateTime(row.createdAt)}</span>,
      sortValue: (row) => row.createdAt,
      hideBelow: 'md',
    },
    {
      key: 'product',
      header: 'Product',
      render: (row) => (
        <div className="min-w-[170px]">
          <p className="font-mono text-[13px] font-medium text-slate-800">{row.productCode}</p>
          <p className="truncate text-[13px] text-slate-500">{row.description}</p>
        </div>
      ),
      sortValue: (row) => row.productCode,
    },
    {
      key: 'warehouse',
      header: 'Warehouse',
      render: (row) => <span className="text-[13px]">{row.warehouseCode}</span>,
      sortValue: (row) => row.warehouseCode,
      hideBelow: 'lg',
    },
    {
      key: 'type',
      header: 'Movement',
      render: (row) => (
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              'flex h-5 w-5 items-center justify-center rounded',
              row.quantityDelta > 0
                ? 'bg-emerald-50 text-emerald-600'
                : 'bg-rose-50 text-rose-600',
            )}
          >
            {row.quantityDelta > 0 ? (
              <ArrowDownLeft className="h-3 w-3" />
            ) : (
              <ArrowUpRight className="h-3 w-3" />
            )}
          </span>
          <span className="text-[13px]">{movementTypeLabel[row.movementType]}</span>
        </div>
      ),
      sortValue: (row) => row.movementType,
    },
    {
      key: 'change',
      header: 'Change',
      align: 'right',
      render: (row) => (
        <span
          className={cn(
            'text-[13px] font-semibold',
            row.quantityDelta > 0 ? 'text-emerald-700' : 'text-rose-700',
          )}
        >
          {formatQuantity(row.quantityDelta)}
        </span>
      ),
      sortValue: (row) => row.quantityDelta,
    },
    {
      key: 'balance',
      header: 'Balance after',
      align: 'right',
      render: (row) => (
        <span className="text-[13px] text-slate-600">{formatNumber(row.balanceAfter)}</span>
      ),
      sortValue: (row) => row.balanceAfter,
      hideBelow: 'lg',
    },
    {
      key: 'reference',
      header: 'Reference',
      render: (row) =>
        row.transactionId ? (
          <Link
            to={`/transactions/${row.transactionId}`}
            onClick={(event) => event.stopPropagation()}
            className="font-mono text-[13px] font-medium text-accent-700 hover:underline"
          >
            {row.transactionReference}
          </Link>
        ) : (
          <span className="text-[13px] text-slate-500">—</span>
        ),
      sortValue: (row) => row.transactionReference ?? '',
      hideBelow: 'lg',
    },
  ];

  const selectedProduct = selectedProductId
    ? data?.products.find((product) => product.id === selectedProductId) ?? null
    : null;

  const actionButtons: { mode: StockActionMode; label: string; icon: typeof Boxes; variant: 'primary' | 'secondary' }[] = [
    { mode: 'receive', label: 'Receive stock', icon: PackagePlus, variant: 'primary' },
    { mode: 'transfer', label: 'Transfer', icon: ArrowLeftRight, variant: 'secondary' },
    { mode: 'adjust', label: 'Adjust', icon: ClipboardEdit, variant: 'secondary' },
    { mode: 'issue', label: 'Issue', icon: PackageMinus, variant: 'secondary' },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Inventory"
        title="Stock & movements"
        description="Balances are derived from the movement ledger. Every receipt, dispatch, transfer and adjustment is recorded against a transaction."
        actions={
          <>
            {actionButtons.map((button) => {
              const Icon = button.icon;
              return (
                <Button
                  key={button.mode}
                  variant={button.variant}
                  size="sm"
                  icon={<Icon className="h-3.5 w-3.5" />}
                  onClick={() => setAction(button.mode)}
                >
                  {button.label}
                </Button>
              );
            })}
          </>
        }
      />

      {error ? (
        <div className="mb-4">
          <InlineError message={error} onRetry={reload} />
        </div>
      ) : null}

      <Card padded={false} className="mb-4">
        <div className="flex flex-col gap-2 border-b border-slate-200 p-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setViewWarehouseId('all')}
              className={cn(
                'rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors',
                viewWarehouseId === 'all'
                  ? 'bg-white text-slate-900 '
                  : 'text-slate-500 hover:text-slate-700',
              )}
            >
              Combined
            </button>
            {warehouses.map((warehouse) => (
              <button
                key={warehouse.id}
                type="button"
                onClick={() => setViewWarehouseId(warehouse.id)}
                className={cn(
                  'rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors',
                  viewWarehouseId === warehouse.id
                    ? 'bg-white text-slate-900 '
                    : 'text-slate-500 hover:text-slate-700',
                )}
              >
                {warehouse.code}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search products"
                className="pl-8 sm:w-[250px]"
                aria-label="Search stock"
              />
            </div>
            <Button
              variant={lowOnly ? 'primary' : 'secondary'}
              size="md"
              icon={<TriangleAlert className="h-3.5 w-3.5" />}
              onClick={() => setLowOnly((current) => !current)}
            >
              Low stock
            </Button>
          </div>
        </div>

        {loading && !data ? (
          <LoadingState label="Loading stock…" />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
              <p className="text-[13px] text-slate-500">
                {rows.length} product{rows.length === 1 ? '' : 's'}
                {lowOnly ? ' at or below threshold' : ''}
              </p>
              <p className="text-[13px] text-slate-500">
                {activeViewWarehouse
                  ? `${activeViewWarehouse.name} · ${formatNumber(
                      rows.reduce(
                        (sum, row) =>
                          sum +
                          (row.byWarehouse.find(
                            (entry) => entry.warehouseId === activeViewWarehouse.id,
                          )?.quantity ?? 0),
                        0,
                      ),
                    )} units`
                  : `Combined · ${formatNumber(rows.reduce((sum, row) => sum + row.total, 0))} units`}
              </p>
            </div>
            <DataTable
              columns={inventoryColumns}
              rows={rows}
              getRowKey={(row) => row.productId}
              onRowClick={(row) => setSelectedProductId(row.productId)}
              defaultSort={{ key: 'product', dir: 'asc' }}
              minWidth={760}
              empty={
                <EmptyState
                  icon={<Boxes className="h-4 w-4" />}
                  title={lowOnly ? 'No products at or below threshold' : 'No stock records'}
                  description={
                    lowOnly
                      ? 'Every product is currently above its reorder threshold.'
                      : 'Add products to the catalogue to start tracking stock.'
                  }
                />
              }
            />
          </>
        )}
      </Card>

      <Card padded={false}>
        <div className="flex flex-col gap-2 border-b border-slate-200 p-3 lg:flex-row lg:items-center lg:justify-between">
          <SectionHeader
            title="Movement ledger"
            description="Newest first. Balances shown are the running balance after each movement."
          />
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={movementSearch}
              onChange={(event) => setMovementSearch(event.target.value)}
              placeholder="Filter by product or reference"
              aria-label="Filter movements"
              className="sm:w-[220px]"
            />
            <Select
              value={movementWarehouse}
              onChange={(event) => setMovementWarehouse(event.target.value)}
              aria-label="Filter movements by warehouse"
              className="sm:w-[130px]"
            >
              <option value="">All warehouses</option>
              {warehouses.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.code}
                </option>
              ))}
            </Select>
            <Select
              value={movementType}
              onChange={(event) => setMovementType(event.target.value)}
              aria-label="Filter movements by type"
              className="sm:w-[150px]"
            >
              <option value="">All types</option>
              <option value="receipt">Receipt</option>
              <option value="issue">Issue</option>
              <option value="transfer_in">Transfer in</option>
              <option value="transfer_out">Transfer out</option>
              <option value="adjustment">Adjustment</option>
            </Select>
          </div>
        </div>

        {loading && !data ? (
          <LoadingState label="Loading movements…" />
        ) : (
          <DataTable
            columns={movementColumns}
            rows={filteredMovements}
            getRowKey={(row) => row.id}
            defaultSort={{ key: 'date', dir: 'desc' }}
            minWidth={860}
            empty={
              <EmptyState
                title="No movements match this filter"
                description="Adjust the filters or record a receipt to start the ledger."
              />
            }
          />
        )}
      </Card>

      {data && action ? (
        <StockActionModal
          open
          mode={action}
          onClose={() => setAction(null)}
          products={data.products}
          warehouses={warehouses}
          suppliers={data.suppliers}
          inventory={data.inventory}
        />
      ) : null}

      {selectedProduct ? (
        <ProductDetailModal
          product={selectedProduct}
          onClose={() => setSelectedProductId(null)}
        />
      ) : null}
    </div>
  );
}

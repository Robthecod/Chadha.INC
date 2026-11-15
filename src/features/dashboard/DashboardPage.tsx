import { Link, useNavigate } from 'react-router-dom';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Plus } from 'lucide-react';
import { useAppData } from '@/state/AppDataContext';
import { useAsync } from '@/hooks/useAsync';
import { formatDate, formatNumber, formatQuantity, movementTypeLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  PageHeader,
  Card,
  SectionHeader,
  LoadingState,
  InlineError,
  EmptyState,
} from '@/components/ui/Layout';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { StatusBadge, TypeBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type { MovementRecord, TransactionSummary } from '@/types/domain';

function Metric({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: string;
  hint: string;
  className?: string;
}) {
  return (
    <div className={cn('px-4 py-3.5', className)}>
      <p className="text-[13px] font-normal text-slate-500">{label}</p>
      <p className="mt-1.5 text-[26px] font-normal leading-none tracking-[-0.02em] text-slate-900 tabular-nums">
        {value}
      </p>
      <p className="mt-1.5 text-[13px] leading-4 text-slate-500">{hint}</p>
    </div>
  );
}

export function DashboardPage() {
  const { db } = useAppData();
  const navigate = useNavigate();
  const { data, loading, error, reload } = useAsync(() => db.getDashboard(), []);

  const transactionColumns: Column<TransactionSummary>[] = [
    {
      key: 'reference',
      header: 'Reference',
      render: (row) => (
        <span className="font-mono text-[13px] font-medium text-slate-900">{row.reference}</span>
      ),
      sortValue: (row) => row.reference,
    },
    {
      key: 'date',
      header: 'Date',
      render: (row) => <span className="whitespace-nowrap text-slate-600">{formatDate(row.transactionDate)}</span>,
      sortValue: (row) => row.transactionDate,
      hideBelow: 'sm',
    },
    {
      key: 'type',
      header: 'Type',
      render: (row) => <TypeBadge type={row.type} />,
    },
    {
      key: 'party',
      header: 'Party',
      render: (row) => (
        <span className="block max-w-[190px] truncate text-slate-700" title={row.partyName ?? undefined}>
          {row.partyName ?? '—'}
        </span>
      ),
      sortValue: (row) => row.partyName ?? '',
      hideBelow: 'md',
    },
    {
      key: 'items',
      header: 'Lines',
      align: 'right',
      render: (row) => formatNumber(row.itemCount),
      sortValue: (row) => row.itemCount,
      hideBelow: 'sm',
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  const kpis = data
    ? [
        { label: 'Products', value: formatNumber(data.totalProducts), hint: 'Active catalogue records' },
        { label: 'Total stock', value: formatNumber(data.totalStock), hint: 'Units across both warehouses' },
        { label: 'Low stock', value: formatNumber(data.lowStock.length), hint: 'At or below reorder threshold' },
        { label: 'Draft transactions', value: formatNumber(data.draftCount), hint: 'Not yet received or dispatched' },
      ]
    : [];

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="The live stock position across Bhiwandi and Opera House, and the latest ledger activity."
        actions={
          <Button
            variant="secondary"
            onClick={() => navigate('/transactions/new')}
            icon={<Plus className="h-3.5 w-3.5" />}
          >
            New transaction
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
          <LoadingState label="Loading the dashboard…" />
        </Card>
      ) : data ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-200 bg-white sm:grid-cols-4">
            {kpis.map((kpi, index) => (
              <Metric
                key={kpi.label}
                label={kpi.label}
                value={kpi.value}
                hint={kpi.hint}
                className={cn(
                  index % 2 === 0 && 'border-r border-slate-100',
                  index < 2 && 'border-b border-slate-100 sm:border-b-0',
                  index < 3 && 'sm:border-r sm:border-slate-100',
                  index === 1 && 'sm:border-r',
                )}
              />
            ))}
          </div>

          <div className="grid gap-3 xl:grid-cols-12">
            <Card className="flex flex-col p-0 xl:col-span-8" padded={false}>
              <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-[13px] font-medium text-slate-600">Stock on hand</p>
                  <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-1">
                    <p
                      className={cn(
                        'text-[40px] font-semibold leading-none tracking-[-0.03em] tabular-nums',
                        data.totalStock === 0 ? 'text-slate-500' : 'text-slate-900',
                      )}
                    >
                      {formatNumber(data.totalStock)}
                    </p>
                    <p className="pb-1 text-[13px] text-slate-500">
                      units across {data.warehouseStock.length} warehouses
                    </p>
                  </div>
                  <p className="mt-3 max-w-xl text-[13px] leading-5 text-slate-600">
                    {data.totalStock === 0
                      ? `All ${formatNumber(data.totalProducts)} products are at zero, so all ${formatNumber(
                          data.lowStock.length,
                        )} are at or below their reorder threshold. Receive stock to start the ledger.`
                      : `${formatNumber(data.lowStock.length)} product${
                          data.lowStock.length === 1 ? ' is' : 's are'
                        } at or below the reorder threshold.`}
                  </p>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => navigate('/inventory?action=receive')}
                  className="shrink-0"
                >
                  Receive stock
                </Button>
              </div>

              <div className="grid flex-1 border-t border-slate-100 sm:grid-cols-2 sm:divide-x sm:divide-slate-100">
                {data.warehouseStock.map((warehouse) => {
                  const share =
                    data.totalStock > 0 ? Math.round((warehouse.quantity / data.totalStock) * 100) : 0;
                  return (
                    <div key={warehouse.warehouseId} className="border-b border-slate-100 px-5 py-4 last:border-b-0 sm:border-b-0">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[13px] text-slate-500">{warehouse.code}</p>
                          <p className="mt-0.5 truncate text-[15px] font-medium text-slate-900">
                            {warehouse.name}
                          </p>
                          <p className="mt-1 truncate text-[13px] text-slate-500" title={warehouse.location ?? undefined}>
                            {warehouse.location ?? 'Location not set'}
                          </p>
                          <p className="mt-1 text-[13px] text-slate-500">
                            {formatNumber(warehouse.productCount)} product
                            {warehouse.productCount === 1 ? '' : 's'} with stock
                          </p>
                        </div>
                        <p
                          className={cn(
                            'shrink-0 text-[28px] font-normal leading-none tabular-nums',
                            warehouse.quantity === 0 ? 'text-slate-500' : 'text-slate-900',
                          )}
                        >
                          {formatNumber(warehouse.quantity)}
                        </p>
                      </div>
                      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-accent-600"
                          style={{ width: `${share}%` }}
                        />
                      </div>
                      <p className="mt-1.5 text-[13px] text-slate-500">{share}% of on-hand stock</p>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 border-t border-slate-100 sm:grid-cols-3 sm:divide-x sm:divide-slate-100">
                <div className="px-5 py-3">
                  <p className="text-[13px] text-slate-500">Active warehouses</p>
                  <p className="mt-1 text-[13px] font-medium text-slate-800 tabular-nums">
                    {formatNumber(data.warehouseStock.length)}
                  </p>
                </div>
                <div className="border-t border-slate-100 px-5 py-3 sm:border-t-0">
                  <p className="text-[13px] text-slate-500">Last movement</p>
                  <p className="mt-1 text-[13px] font-medium text-slate-800">
                    {data.recentMovements[0]
                      ? formatDate(data.recentMovements[0].createdAt)
                      : 'No entries yet'}
                  </p>
                </div>
                <div className="border-t border-slate-100 px-5 py-3 sm:border-t-0">
                  <p className="text-[13px] text-slate-500">Above reorder threshold</p>
                  <p className="mt-1 text-[13px] font-medium text-slate-800 tabular-nums">
                    {formatNumber(data.totalProducts - data.lowStock.length)} of{' '}
                    {formatNumber(data.totalProducts)}
                  </p>
                </div>
              </div>

              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-5 py-3">
                <p className="text-[13px] text-slate-500">Balances derive from the movement ledger.</p>
                <Link
                  to="/inventory"
                  className="inline-flex items-center gap-1 text-[13px] font-medium text-accent-800 hover:text-accent-900 hover:underline"
                >
                  Open inventory <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </Card>

            <Card className="flex h-full flex-col p-0 xl:col-span-4" padded={false}>
              <div className="flex items-start justify-between gap-3 px-5 py-4">
                <div>
                  <h2 className="text-[16px] font-semibold text-slate-900">Low stock</h2>
                  <p className="mt-1 text-[13px] leading-5 text-slate-500">
                    Products at or below their reorder threshold.
                  </p>
                </div>
                <p className="shrink-0 text-[13px] text-slate-500">
                  {formatNumber(data.lowStock.length)} items
                </p>
              </div>
              {data.lowStock.length === 0 ? (
                <div className="flex flex-1 items-center">
                  <EmptyState
                    title="All products are above their threshold"
                    description="Reorder points can be edited on each product record."
                    className="w-full py-8"
                  />
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 border-t border-slate-100">
                  {data.lowStock.slice(0, 5).map((product) => (
                    <li
                      key={product.productId}
                      className="flex items-center justify-between gap-3 px-5 py-[11px]"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-[13px] font-medium text-slate-800">
                          {product.code}
                        </p>
                        <p className="mt-0.5 truncate text-[13px] text-slate-500">
                          {product.description}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p
                          className={cn(
                            'text-[13px] font-medium tabular-nums',
                            product.total === 0 ? 'text-amber-900' : 'text-slate-800',
                          )}
                        >
                          {formatNumber(product.total)}
                        </p>
                        <p className="text-[13px] text-slate-500">min {formatNumber(product.threshold)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-auto border-t border-slate-100 px-5 py-3">
                <Link
                  to="/inventory?low=1"
                  className="inline-flex items-center gap-1 text-[13px] font-medium text-accent-800 hover:text-accent-900 hover:underline"
                >
                  Review low stock <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </Card>
          </div>

          <Card padded={false}>
            <div className="px-5 py-4">
              <SectionHeader
                title="Recent transactions"
                description="Newest first. Drafts have no stock effect until received or dispatched."
                action={
                  <Link
                    to="/transactions"
                    className="inline-flex items-center gap-1 text-[13px] font-medium text-accent-800 hover:text-accent-900 hover:underline"
                  >
                    View all <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                }
              />
            </div>
            <div className="border-t border-slate-100">
              <DataTable
                columns={transactionColumns}
                rows={data.recentTransactions}
                getRowKey={(row) => row.id}
                onRowClick={(row) => navigate(`/transactions/${row.id}`)}
                minWidth={640}
                empty={
                  <EmptyState
                    title="No transactions yet"
                    description="Record a purchase or sale to start the ledger."
                    action={
                      <Button size="sm" variant="primary" onClick={() => navigate('/transactions/new')}>
                        New transaction
                      </Button>
                    }
                  />
                }
              />
            </div>
          </Card>

          <Card padded={false}>
            <div className="px-5 py-4">
              <SectionHeader
                title="Recent stock movements"
                description="Every movement is linked to the transaction that caused it."
                action={
                  <Link
                    to="/inventory"
                    className="inline-flex items-center gap-1 text-[13px] font-medium text-accent-800 hover:text-accent-900 hover:underline"
                  >
                    Full ledger <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                }
              />
            </div>
            {data.recentMovements.length === 0 ? (
              <div className="border-t border-slate-100">
                <EmptyState
                  title="No stock movements yet"
                  description="Receive stock or transfer between warehouses to start the movement ledger."
                  action={
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => navigate('/inventory?action=receive')}
                    >
                      Receive stock
                    </Button>
                  }
                  className="py-8"
                />
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 border-t border-slate-100">
                {data.recentMovements.map((movement: MovementRecord) => {
                  const inbound = movement.quantityDelta > 0;
                  return (
                    <li key={movement.id} className="flex items-center gap-3 px-5 py-3">
                      <span
                        className={cn(
                          'flex h-6 w-6 shrink-0 items-center justify-center rounded',
                          inbound ? 'text-emerald-700' : 'text-rose-700',
                        )}
                      >
                        {inbound ? (
                          <ArrowDownLeft className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] text-slate-800">
                          <span className="font-mono text-[13px] font-medium">
                            {movement.productCode}
                          </span>
                          <span className="text-slate-500"> · </span>
                          {movementTypeLabel[movement.movementType]}
                        </p>
                        <p className="truncate text-[13px] text-slate-500">
                          {movement.warehouseName}
                          {movement.transactionReference ? ` · ${movement.transactionReference}` : ''}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p
                          className={cn(
                            'text-[13px] font-medium tabular-nums',
                            inbound ? 'text-emerald-800' : 'text-rose-800',
                          )}
                        >
                          {formatQuantity(movement.quantityDelta)}
                        </p>
                        <p className="text-[13px] text-slate-500">{formatDate(movement.createdAt)}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      ) : null}
    </div>
  );
}

import { Link, useNavigate } from 'react-router-dom';
import { ArrowDownToLine, ArrowRight, ArrowUpFromLine, Plus } from 'lucide-react';
import { useAppData } from '@/state/AppDataContext';
import { useAsync } from '@/hooks/useAsync';
import { formatDate, formatNumber } from '@/lib/format';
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
import { Badge } from '@/components/ui/Badge';
import { StatusBadge, TypeBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type { TransactionSummary } from '@/types/domain';

const orderStatusLabel: Record<string, string> = {
  draft: 'Draft',
  pending_confirmation: 'Pending confirmation',
  confirmed: 'Confirmed',
  ordered: 'Ordered',
  partially_dispatched: 'Partially dispatched',
  partially_received: 'Partially received',
  completed: 'Completed',
  received: 'Received',
  cancelled: 'Cancelled',
};

function statusTone(status: string): 'neutral' | 'success' | 'warning' | 'danger' | 'info' {
  if (status === 'cancelled') return 'danger';
  if (status === 'completed' || status === 'received') return 'success';
  if (status.startsWith('partially')) return 'warning';
  if (status === 'confirmed' || status === 'ordered') return 'info';
  return 'neutral';
}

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
      <p className="text-[13px] text-slate-500">{label}</p>
      <p className="mt-1.5 text-[26px] font-normal leading-none tracking-[-0.02em] text-slate-900 tabular-nums">
        {value}
      </p>
      <p className="mt-1.5 text-[13px] leading-4 text-slate-500">{hint}</p>
    </div>
  );
}

function GoodsRow({
  reference,
  party,
  dateLabel,
  date,
  warehouse,
  status,
  quantity,
}: {
  reference: string;
  party: string;
  dateLabel: string;
  date: string | null;
  warehouse: string | null;
  status: string;
  quantity: number;
}) {
  return (
    <li className="flex items-start justify-between gap-3 px-5 py-3">
      <div className="min-w-0">
        <p className="font-mono text-[13px] font-medium text-slate-900">{reference}</p>
        <p className="mt-0.5 truncate text-[13px] text-slate-600">{party}</p>
        <p className="mt-0.5 text-[13px] text-slate-500">
          {dateLabel}: {date ? formatDate(date) : 'not set'}
          {warehouse ? ` · ${warehouse}` : ''}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-[13px] font-semibold text-slate-900 tabular-nums">
          {formatNumber(quantity)}
        </p>
        <Badge tone={statusTone(status)} className="mt-1">
          {orderStatusLabel[status] ?? status}
        </Badge>
      </div>
    </li>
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
      render: (row) => (
        <span className="whitespace-nowrap text-slate-600">{formatDate(row.transactionDate)}</span>
      ),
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
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  const kpis = data
    ? [
        {
          label: 'Incoming',
          value: formatNumber(data.incoming.totalQuantity),
          hint: `${data.incoming.orderCount} purchase order${
            data.incoming.orderCount === 1 ? '' : 's'
          } outstanding`,
        },
        {
          label: 'Outgoing',
          value: formatNumber(data.outgoing.totalQuantity),
          hint: `${data.outgoing.orderCount} sales order${
            data.outgoing.orderCount === 1 ? '' : 's'
          } outstanding`,
        },
        {
          label: 'Pending sales orders',
          value: formatNumber(data.pendingSalesOrders),
          hint: 'Draft or awaiting confirmation',
        },
        {
          label: 'Pending purchase orders',
          value: formatNumber(data.pendingPurchaseOrders),
          hint: 'Draft or awaiting confirmation',
        },
      ]
    : [];

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="What is expected in and out of the warehouses, and what has actually moved. Expected quantities are never counted as stock on hand."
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
                )}
              />
            ))}
          </div>

          <div className="grid gap-3 xl:grid-cols-2">
            <Card padded={false}>
              <div className="flex items-start justify-between gap-3 px-5 py-4">
                <div>
                  <div className="flex items-center gap-2">
                    <ArrowDownToLine className="h-4 w-4 text-accent-700" strokeWidth={1.8} />
                    <h2 className="text-[16px] font-semibold text-slate-900">Incoming goods</h2>
                  </div>
                  <p className="mt-1 text-[13px] leading-5 text-slate-500">
                    Outstanding purchase quantities. Expected — not yet in stock.
                  </p>
                </div>
                <p className="shrink-0 text-[22px] font-normal tabular-nums text-slate-900">
                  {formatNumber(data.incoming.totalQuantity)}
                </p>
              </div>

              {data.incoming.lines.length === 0 ? (
                <div className="border-t border-slate-100">
                  <EmptyState
                    title="No incoming goods expected"
                    description="Place a purchase order to see its outstanding quantities here."
                    action={
                      <Button size="sm" variant="secondary" onClick={() => navigate('/purchase-orders')}>
                        Purchase orders
                      </Button>
                    }
                    className="py-8"
                  />
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 border-t border-slate-100">
                  {data.incoming.lines.slice(0, 6).map((line) => (
                    <GoodsRow
                      key={line.purchaseOrderId}
                      reference={line.reference}
                      party={line.supplierName}
                      dateLabel="Delivery by"
                      date={line.expectedDeliveryDate}
                      warehouse={line.warehouseCode}
                      status={line.status}
                      quantity={line.outstandingQuantity}
                    />
                  ))}
                </ul>
              )}

              <div className="mt-auto flex items-center justify-between border-t border-slate-100 px-5 py-3">
                <p className="text-[13px] text-slate-500">
                  {data.incoming.orderCount} order{data.incoming.orderCount === 1 ? '' : 's'}
                </p>
                <Link
                  to="/purchase-orders"
                  className="inline-flex items-center gap-1 text-[13px] font-medium text-accent-800 hover:text-accent-900 hover:underline"
                >
                  Open purchase orders <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </Card>

            <Card padded={false}>
              <div className="flex items-start justify-between gap-3 px-5 py-4">
                <div>
                  <div className="flex items-center gap-2">
                    <ArrowUpFromLine className="h-4 w-4 text-accent-700" strokeWidth={1.8} />
                    <h2 className="text-[16px] font-semibold text-slate-900">Outgoing goods</h2>
                  </div>
                  <p className="mt-1 text-[13px] leading-5 text-slate-500">
                    Outstanding confirmed sales quantities. Expected — still on hand.
                  </p>
                </div>
                <p className="shrink-0 text-[22px] font-normal tabular-nums text-slate-900">
                  {formatNumber(data.outgoing.totalQuantity)}
                </p>
              </div>

              {data.outgoing.lines.length === 0 ? (
                <div className="border-t border-slate-100">
                  <EmptyState
                    title="No outgoing goods expected"
                    description="Confirm a sales order to see its outstanding quantities here."
                    action={
                      <Button size="sm" variant="secondary" onClick={() => navigate('/sales-orders')}>
                        Sales orders
                      </Button>
                    }
                    className="py-8"
                  />
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 border-t border-slate-100">
                  {data.outgoing.lines.slice(0, 6).map((line) => (
                    <GoodsRow
                      key={line.salesOrderId}
                      reference={line.reference}
                      party={line.buyerName}
                      dateLabel="Dispatch by"
                      date={line.expectedDispatchDate}
                      warehouse={line.warehouseCode}
                      status={line.status}
                      quantity={line.outstandingQuantity}
                    />
                  ))}
                </ul>
              )}

              <div className="mt-auto flex items-center justify-between border-t border-slate-100 px-5 py-3">
                <p className="text-[13px] text-slate-500">
                  {data.outgoing.orderCount} order{data.outgoing.orderCount === 1 ? '' : 's'}
                </p>
                <Link
                  to="/sales-orders"
                  className="inline-flex items-center gap-1 text-[13px] font-medium text-accent-800 hover:text-accent-900 hover:underline"
                >
                  Open sales orders <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </Card>
          </div>

          <div className="grid gap-3 xl:grid-cols-12">
            <Card className="xl:col-span-4" padded={false}>
              <div className="px-5 py-4">
                <p className="text-[13px] text-slate-500">Stock on hand</p>
                <p className="mt-2 text-[32px] font-normal leading-none tracking-[-0.02em] text-slate-900 tabular-nums">
                  {formatNumber(data.totalStock)}
                </p>
                <p className="mt-2 text-[13px] leading-5 text-slate-500">
                  Units physically in {data.warehouseStock.length} warehouse
                  {data.warehouseStock.length === 1 ? '' : 's'}. This is actual stock and excludes
                  both incoming and outgoing expectations above.
                </p>
              </div>
              <div className="border-t border-slate-100">
                {data.warehouseStock.map((warehouse) => (
                  <div
                    key={warehouse.warehouseId}
                    className="flex items-center justify-between border-b border-slate-100 px-5 py-2.5 last:border-b-0"
                  >
                    <div>
                      <p className="text-[13px] font-medium text-slate-800">{warehouse.code}</p>
                      <p className="text-[13px] text-slate-500">{warehouse.name}</p>
                    </div>
                    <p className="text-[15px] font-medium text-slate-900 tabular-nums">
                      {formatNumber(warehouse.quantity)}
                    </p>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="xl:col-span-8" padded={false}>
              <div className="px-5 py-4">
                <SectionHeader
                  title="Recently confirmed orders"
                  description="Sales orders confirmed and purchase orders placed with their vendor."
                />
              </div>
              {data.recentlyConfirmedOrders.length === 0 ? (
                <div className="border-t border-slate-100">
                  <EmptyState
                    title="No orders confirmed yet"
                    description="Confirm a sales order or place a purchase order to see it here."
                    className="py-8"
                  />
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 border-t border-slate-100">
                  {data.recentlyConfirmedOrders.map((entry) => (
                    <li
                      key={`${entry.kind}-${entry.id}`}
                      className="flex items-center justify-between gap-3 px-5 py-3"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-[13px] font-medium text-slate-900">
                          {entry.reference}
                        </p>
                        <p className="truncate text-[13px] text-slate-500">{entry.partyName}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <Badge tone={entry.kind === 'sales_order' ? 'info' : 'neutral'}>
                          {entry.kind === 'sales_order' ? 'Sales order' : 'Purchase order'}
                        </Badge>
                        <p className="mt-1 text-[13px] text-slate-500">
                          {formatDate(entry.confirmedAt)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-5 py-3">
                <p className="text-[13px] text-slate-500">
                  Confirmation records the order; it does not move stock.
                </p>
                <Link
                  to="/transactions"
                  className="inline-flex items-center gap-1 text-[13px] font-medium text-accent-800 hover:text-accent-900 hover:underline"
                >
                  Transactions <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </Card>
          </div>

          <Card padded={false}>
            <div className="px-5 py-4">
              <SectionHeader
                title="Recently recorded transactions"
                description="Stock events already recorded. Drafts have no stock effect until received or dispatched."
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
        </div>
      ) : null}
    </div>
  );
}

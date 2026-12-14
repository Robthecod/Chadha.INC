import { useEffect, useMemo, useState } from 'react';
import { ClipboardList, Plus, Search, X } from 'lucide-react';
import { useAppData } from '@/state/AppDataContext';
import { useAsync } from '@/hooks/useAsync';
import { PageHeader, Card, LoadingState, InlineError, EmptyState } from '@/components/ui/Layout';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Field';
import { Badge } from '@/components/ui/Badge';
import { formatDate, formatNumber } from '@/lib/format';
import { normalizeSearch } from '@/lib/errors';
import type { Buyer, ProductRecord, Supplier, Warehouse } from '@/types/domain';
import {
  orderStatusLabel,
  purchaseOrderApi,
  salesOrderApi,
  type NormalizedOrderDetail,
  type NormalizedOrderSummary,
  type OrderApi,
  type OrderKind,
} from './orderApi';
import { OrderFormModal } from './OrderFormModal';
import { OrderDetailModal } from './OrderDetailModal';

function statusTone(status: string): 'neutral' | 'success' | 'warning' | 'danger' | 'info' {
  if (status === 'cancelled') return 'danger';
  if (status === 'completed' || status === 'received') return 'success';
  if (status.startsWith('partially')) return 'warning';
  if (status === 'confirmed' || status === 'ordered') return 'info';
  return 'neutral';
}

export function OrdersPage({ kind }: { kind: OrderKind }) {
  const { db } = useAppData();
  const api: OrderApi = useMemo(
    () => (kind === 'sales' ? salesOrderApi(db) : purchaseOrderApi(db)),
    [db, kind],
  );

  const { data, loading, error, reload } = useAsync(async () => {
    const [orders, parties, warehouses, products, companies] = await Promise.all([
      api.listOrders(),
      kind === 'sales' ? db.listBuyers() : db.listSuppliers(),
      db.listWarehouses(),
      db.listProducts(),
      db.listCompanies(),
    ]);
    return { orders, parties, warehouses, products, companies };
  }, [api]);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<NormalizedOrderDetail | null>(null);
  const [selected, setSelected] = useState<NormalizedOrderDetail | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const orders = data?.orders ?? [];
  const parties = (data?.parties ?? []) as (Buyer | Supplier)[];
  const warehouses = (data?.warehouses ?? []) as Warehouse[];
  const companies = data?.companies ?? [];
  const products = (data?.products ?? []) as ProductRecord[];

  const filtered = useMemo(() => {
    const query = normalizeSearch(search);
    return orders.filter((order) => {
      if (status && order.status !== status) return false;
      if (!query) return true;
      return (
        normalizeSearch(order.reference).includes(query) ||
        normalizeSearch(order.partyName).includes(query) ||
        normalizeSearch(order.transactionReference ?? '').includes(query)
      );
    });
  }, [orders, search, status]);

  const openDetail = async (order: NormalizedOrderSummary) => {
    setDetailBusy(true);
    setDetailError(null);
    try {
      const detail = await api.getOrder(order.id);
      if (detail) setSelected(detail);
      else setDetailError('That order could not be loaded.');
    } catch (loadError) {
      setDetailError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setDetailBusy(false);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  // The matching shortcut opens this page's create dialog.
  useEffect(() => {
    const actionId = kind === 'sales' ? 'new-sales-order' : 'new-purchase-order';
    const onAction = (event: Event) => {
      const detail = (event as CustomEvent<{ id: string }>).detail;
      if (detail?.id !== actionId) return;
      setEditing(null);
      setFormOpen(true);
    };
    window.addEventListener('erp:action', onAction);
    return () => window.removeEventListener('erp:action', onAction);
  }, [kind]);

  const openEdit = (order: NormalizedOrderDetail) => {
    setSelected(null);
    setEditing(order);
    setFormOpen(true);
  };

  const statuses =
    kind === 'sales'
      ? ['draft', 'pending_confirmation', 'confirmed', 'partially_dispatched', 'completed', 'cancelled']
      : ['draft', 'pending_confirmation', 'ordered', 'partially_received', 'received', 'cancelled'];

  const columns: Column<NormalizedOrderSummary>[] = [
    {
      key: 'reference',
      header: 'Reference',
      render: (row) => (
        <div>
          <span className="whitespace-nowrap font-mono text-[13px] font-medium text-slate-900">
            {row.reference}
          </span>
          <p className="mt-0.5 text-[13px] text-slate-500 md:hidden">
            {formatDate(row.orderDate)} · {row.partyName}
          </p>
        </div>
      ),
      sortValue: (row) => row.reference,
    },
    {
      key: 'party',
      header: kind === 'sales' ? 'Customer' : 'Supplier',
      render: (row) => (
        <span className="block max-w-[230px] truncate text-[13px] text-slate-700" title={row.partyName}>
          {row.partyName}
        </span>
      ),
      sortValue: (row) => row.partyName,
      hideBelow: 'md',
    },
    {
      key: 'date',
      header: 'Ordered',
      render: (row) => (
        <span className="whitespace-nowrap text-[13px] text-slate-600">
          {formatDate(row.orderDate)}
        </span>
      ),
      sortValue: (row) => row.orderDate,
      hideBelow: 'lg',
    },
    {
      key: 'expected',
      header: kind === 'sales' ? 'Dispatch by' : 'Delivery by',
      render: (row) => (
        <span className="whitespace-nowrap text-[13px] text-slate-600">
          {row.expectedDate ? formatDate(row.expectedDate) : '—'}
        </span>
      ),
      sortValue: (row) => row.expectedDate ?? '',
      hideBelow: 'lg',
    },
    {
      key: 'warehouse',
      header: 'Warehouse',
      render: (row) => (
        <span className="text-[13px] text-slate-600">{row.warehouseCode ?? '—'}</span>
      ),
      hideBelow: 'xl',
    },
    /** Sales keeps the open quantity; a purchase order shows what has arrived. */
    {
      key: 'outstanding',
      header: kind === 'sales' ? 'Outstanding' : 'Received',
      align: 'right',
      render: (row) =>
        kind === 'sales' ? (
          <div>
            <p className="text-[13px] font-medium text-slate-900 tabular-nums">
              {formatNumber(row.outstandingQuantity)}
            </p>
            <p className="text-[13px] text-slate-500">
              of {formatNumber(row.totalQuantity)} · {row.lineCount} line
              {row.lineCount === 1 ? '' : 's'}
            </p>
          </div>
        ) : (
          <div>
            <p className="text-[13px] font-medium text-slate-900 tabular-nums">
              {formatNumber(row.totalQuantity - row.outstandingQuantity)}
            </p>
            <p className="text-[13px] text-slate-500">
              of {formatNumber(row.totalQuantity)} · {row.lineCount} line
              {row.lineCount === 1 ? '' : 's'}
            </p>
          </div>
        ),
      sortValue: (row) =>
        kind === 'sales' ? row.outstandingQuantity : row.totalQuantity - row.outstandingQuantity,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge tone={statusTone(row.status)} dot>
          {orderStatusLabel[row.status] ?? row.status}
        </Badge>
      ),
      sortValue: (row) => row.status,
    },
  ];

  const hasFilters = Boolean(search || status);
  const title = kind === 'sales' ? 'Sales Orders' : 'Purchase Orders';

  return (
    <div>
      <PageHeader
        title={title}
        description={
          kind === 'sales'
            ? 'Customer orders from draft to dispatch. Confirmation records the order in Transactions; stock leaves only when a dispatch is recorded.'
            : 'Vendor orders from draft to goods receipt. Quantities increase stock only when a receipt is recorded, and partial receipts stay outstanding.'
        }
        actions={
          <Button variant="primary" icon={<Plus className="h-3.5 w-3.5" />} onClick={openCreate}>
            New {kind === 'sales' ? 'sales' : 'purchase'} order
          </Button>
        }
      />

      {error ? (
        <div className="mb-4">
          <InlineError message={error} onRetry={reload} />
        </div>
      ) : null}
      {detailError ? (
        <div className="mb-4">
          <InlineError message={detailError} />
        </div>
      ) : null}

      <Card padded={false}>
        <div className="flex flex-col gap-2 border-b border-slate-200 p-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Reference, party or linked transaction"
              className="pl-8"
              aria-label={`Search ${title.toLowerCase()}`}
            />
          </div>
          <div className="flex gap-2">
            <Select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              aria-label="Filter by status"
              className="w-full sm:w-[190px]"
            >
              <option value="">All statuses</option>
              {statuses.map((value) => (
                <option key={value} value={value}>
                  {orderStatusLabel[value] ?? value}
                </option>
              ))}
            </Select>
            {hasFilters ? (
              <Button
                variant="ghost"
                onClick={() => {
                  setSearch('');
                  setStatus('');
                }}
                icon={<X className="h-3.5 w-3.5" />}
              >
                Clear
              </Button>
            ) : null}
          </div>
        </div>

        {loading && !data ? (
          <LoadingState label={`Loading ${title.toLowerCase()}…`} />
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
              <p className="text-[13px] text-slate-500">
                {filtered.length} order{filtered.length === 1 ? '' : 's'} · newest first
              </p>
              {detailBusy ? <p className="text-[13px] text-slate-500">Opening…</p> : null}
            </div>
            <DataTable
              columns={columns}
              rows={filtered}
              getRowKey={(row) => row.id}
              onRowClick={(row) => void openDetail(row)}
              defaultSort={{ key: 'date', dir: 'desc' }}
              minWidth={920}
              empty={
                <EmptyState
                  icon={<ClipboardList className="h-4 w-4" />}
                  title={hasFilters ? `No ${title.toLowerCase()} match` : `No ${title.toLowerCase()} yet`}
                  description={
                    hasFilters
                      ? 'Try clearing the search or choosing another status.'
                      : kind === 'sales'
                        ? 'Record a customer order to start the sales workflow.'
                        : 'Record a vendor order to start the procurement workflow.'
                  }
                  action={
                    hasFilters ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setSearch('');
                          setStatus('');
                        }}
                      >
                        Clear filters
                      </Button>
                    ) : (
                      <Button size="sm" variant="primary" onClick={openCreate}>
                        New order
                      </Button>
                    )
                  }
                />
              }
            />
          </>
        )}
      </Card>

      {data ? (
        <OrderFormModal
          api={api}
          open={formOpen}
          order={editing}
          parties={parties}
          warehouses={warehouses.filter((warehouse) => warehouse.isActive)}
          products={products.filter((product) => product.isActive)}
          companies={companies}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
            reload();
          }}
        />
      ) : null}

      {selected ? (
        <OrderDetailModal
          api={api}
          order={selected}
          onClose={() => {
            setSelected(null);
            reload();
          }}
          onEdit={() => openEdit(selected)}
        />
      ) : null}
    </div>
  );
}

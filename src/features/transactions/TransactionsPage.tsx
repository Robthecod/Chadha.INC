import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ProductRecord } from '@/types/domain';
import { ArrowLeftRight, ChevronRight, Plus, Search, X } from 'lucide-react';
import type { TransactionSummary, TransactionType } from '@/types/domain';
import { useAppData } from '@/state/AppDataContext';
import { useAsync } from '@/hooks/useAsync';
import { formatDate, formatNumber } from '@/lib/format';
import { normalizeCode } from '@/lib/errors';
import { cn } from '@/lib/utils';
import { PageHeader, Card, LoadingState, InlineError, EmptyState } from '@/components/ui/Layout';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Field';
import { StatusBadge, TypeBadge } from '@/components/ui/Badge';

const typeTabs: { value: TransactionType | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'purchase', label: 'Purchases' },
  { value: 'sale', label: 'Sales' },
  { value: 'transfer', label: 'Transfers' },
  { value: 'adjustment', label: 'Adjustments' },
];

export function TransactionsPage({ lockedType }: { lockedType?: TransactionType } = {}) {
  const { db } = useAppData();
  const navigate = useNavigate();
  const { data, loading, error, reload } = useAsync(async () => {
    const [transactions, products] = await Promise.all([
      db.listTransactions({ limit: 500 }),
      db.listProducts(),
    ]);
    return { transactions, products };
  }, []);

  const [type, setType] = useState<TransactionType | 'all'>(lockedType ?? 'all');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');

  const products = (data?.products ?? []) as ProductRecord[];

  const categories = useMemo(
    () =>
      Array.from(
        new Set(products.map((product) => product.category).filter(Boolean) as string[]),
      ).sort(),
    [products],
  );

  const rows = useMemo(() => {
    const query = normalizeCode(search);
    const productByCode = new Map(
      products.map((product) => [normalizeCode(product.code), product]),
    );
    const categoryCodes = category
      ? new Set(
          products
            .filter((product) => product.category === category)
            .map((product) => normalizeCode(product.code)),
        )
      : null;

    const identifierProductIds = new Set<string>();
    for (const product of products) {
      const values = [
        ...product.identifiers.map((identifier) => identifier.value),
        ...product.suppliers.map((link) => link.supplierPartNo),
      ];
      if (values.some((value) => normalizeCode(value).replace(/[\s-]/g, '').includes(query))) {
        if (query.length > 0) identifierProductIds.add(product.id);
      }
    }

    return (data?.transactions ?? []).filter((row) => {
      if (type !== 'all' && row.type !== type) return false;
      if (status && row.status !== status) return false;

      if (categoryCodes) {
        const inCategory = row.lines.some((line) =>
          categoryCodes.has(normalizeCode(line.productCode)),
        );
        if (!inCategory) return false;
      }

      if (!query) return true;

      return (
        normalizeCode(row.reference).includes(query) ||
        normalizeCode(row.partyName ?? '').includes(query) ||
        row.lines.some((line) => {
          if (normalizeCode(line.productCode).includes(query)) return true;
          if (normalizeCode(line.description).includes(query)) return true;
          const product = productByCode.get(normalizeCode(line.productCode));
          return product ? identifierProductIds.has(product.id) : false;
        })
      );
    });
  }, [data, products, type, status, category, search]);

  const columns: Column<TransactionSummary>[] = [
    {
      key: 'reference',
      header: 'Reference',
      render: (row) => (
        <div>
          <span className="whitespace-nowrap font-mono text-[13px] font-medium text-slate-900">
            {row.reference}
          </span>
          <p className="mt-0.5 text-[13px] text-slate-500 md:hidden">
            {formatDate(row.transactionDate)}
          </p>
        </div>
      ),
      sortValue: (row) => row.reference,
    },
    {
      key: 'date',
      header: 'Date',
      render: (row) => <span className="whitespace-nowrap">{formatDate(row.transactionDate)}</span>,
      sortValue: (row) => row.transactionDate,
      hideBelow: 'md',
    },
    { key: 'type', header: 'Type', render: (row) => <TypeBadge type={row.type} />, sortValue: (row) => row.type },
    {
      key: 'party',
      header: 'Supplier / buyer',
      render: (row) => (
        <span className="block max-w-[210px] truncate text-[13px]" title={row.partyName ?? undefined}>
          {row.partyName ?? '—'}
        </span>
      ),
      sortValue: (row) => row.partyName ?? '',
      hideBelow: 'lg',
    },
    {
      key: 'warehouse',
      header: 'Warehouse flow',
      render: (row) => (
        <span className="whitespace-nowrap text-[13px] text-slate-500">
          {row.type === 'transfer'
            ? `${row.sourceWarehouseName} → ${row.destinationWarehouseName}`
            : row.sourceWarehouseName
              ? `From ${row.sourceWarehouseName}`
              : row.destinationWarehouseName
                ? `To ${row.destinationWarehouseName}`
                : '—'}
        </span>
      ),
      hideBelow: 'xl',
    },
    {
      key: 'lines',
      header: 'Lines',
      align: 'right',
      render: (row) => (
        <div>
          <span className="text-[13px]">{formatNumber(row.itemCount)}</span>
          <span className="ml-1 text-[13px] text-slate-500">
            / {formatNumber(row.totalQuantity)} units
          </span>
        </div>
      ),
      sortValue: (row) => row.itemCount,
      hideBelow: 'md',
    },
    { key: 'status', header: 'Status', render: (row) => <StatusBadge status={row.status} /> },
    {
      key: 'open',
      header: '',
      align: 'right',
      render: () => <ChevronRight className="ml-auto h-4 w-4 text-slate-300" />,
      hideBelow: 'md',
    },
  ];

  const activeFilters = Boolean(search || status || category || type !== (lockedType ?? 'all'));
  const title = lockedType === 'sale' ? 'Sales' : 'Transactions';

  return (
    <div>
      <PageHeader
        title={title}
        description={
          lockedType === 'sale'
            ? 'Sales transactions only. Drafts have no stock effect until a dispatch is recorded.'
            : 'Purchases, sales, warehouse transfers and stock adjustments. Drafts do not affect stock until the stock event is recorded.'
        }
        actions={
          <Button
            variant="primary"
            icon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => navigate('/transactions/new')}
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

      <Card padded={false}>
        {!lockedType ? (
        <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 px-3 pt-3">
          {typeTabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setType(tab.value)}
              className={cn(
                'relative rounded-t-md px-2.5 pb-2 pt-1 text-[13px] font-medium transition-colors',
                type === tab.value
                  ? 'text-slate-900 after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-ink-900'
                  : 'text-slate-500 hover:text-slate-700',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
        ) : null}

        <div className="flex flex-col gap-2 border-b border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Reference, party or product"
              className="pl-8"
              aria-label="Search transactions"
            />
          </div>
          <div className="flex gap-2">
            <Select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              aria-label="Filter by status"
              className="w-full sm:w-[160px]"
            >
              <option value="">All statuses</option>
              <option value="draft">Draft</option>
              <option value="received">Received</option>
              <option value="dispatched">Dispatched</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </Select>
            <Select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              aria-label="Filter by product category"
              className="w-full sm:w-[180px]"
            >
              <option value="">All categories</option>
              {categories.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </Select>
            {activeFilters ? (
              <Button
                variant="ghost"
                onClick={() => {
                  setSearch('');
                  setStatus('');
                  setCategory('');
                  setType(lockedType ?? 'all');
                }}
                icon={<X className="h-3.5 w-3.5" />}
              >
                Clear
              </Button>
            ) : null}
          </div>
        </div>

        {loading && !data ? (
          <LoadingState label="Loading transactions…" />
        ) : (
          <>
            <div className="border-b border-slate-100 px-3 py-2">
              <p className="text-[13px] text-slate-500">
                {rows.length} transaction{rows.length === 1 ? '' : 's'} · newest first
              </p>
            </div>
            <DataTable
              columns={columns}
              rows={rows}
              getRowKey={(row) => row.id}
              onRowClick={(row) => navigate(`/transactions/${row.id}`)}
              defaultSort={{ key: 'date', dir: 'desc' }}
              minWidth={880}
              empty={
                <EmptyState
                  icon={<ArrowLeftRight className="h-4 w-4" />}
                  title={activeFilters ? 'No transactions match these filters' : 'No transactions yet'}
                  description={
                    activeFilters
                      ? 'Try clearing the search or choosing a different type.'
                      : 'Record a purchase or sale to begin the ledger.'
                  }
                  action={
                    activeFilters ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setSearch('');
                          setStatus('');
                          setCategory('');
                          setType(lockedType ?? 'all');
                        }}
                      >
                        Clear filters
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => navigate('/transactions/new')}
                      >
                        New transaction
                      </Button>
                    )
                  }
                />
              }
            />
          </>
        )}
      </Card>
    </div>
  );
}

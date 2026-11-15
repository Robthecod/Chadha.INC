import { useMemo, useState } from 'react';
import { Handshake, Mail, MapPin, Pencil, Phone, Plus, Search } from 'lucide-react';
import type { Buyer } from '@/types/domain';
import { useAppData } from '@/state/AppDataContext';
import { useAsync } from '@/hooks/useAsync';
import { normalizeCode } from '@/lib/errors';
import { PageHeader, Card, LoadingState, InlineError, EmptyState } from '@/components/ui/Layout';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { PartnerFormModal } from './PartnerFormModal';

export function BuyersPage() {
  const { db } = useAppData();
  const { data, loading, error, reload } = useAsync(() => db.listBuyers(), []);

  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Buyer | null>(null);

  const rows = useMemo(() => {
    const query = normalizeCode(search);
    return (data ?? []).filter((buyer) => {
      if (!query) return true;
      return `${buyer.name} ${buyer.country} ${buyer.contactName ?? ''} ${buyer.email ?? ''}`
        .toUpperCase()
        .includes(query);
    });
  }, [data, search]);

  const columns: Column<Buyer>[] = [
    {
      key: 'name',
      header: 'Buyer',
      render: (row) => (
        <div className="min-w-[220px]">
          <p className="font-medium text-slate-900">{row.name}</p>
          <p className="mt-0.5 flex items-center gap-1 text-[13px] text-slate-500">
            <MapPin className="h-3 w-3" />
            {row.country}
          </p>
        </div>
      ),
      sortValue: (row) => row.name,
    },
    {
      key: 'contact',
      header: 'Contact',
      render: (row) => (
        <div className="space-y-0.5 text-[13px] text-slate-600">
          <p>{row.contactName ?? '—'}</p>
          {row.email ? (
            <p className="flex items-center gap-1">
              <Mail className="h-3 w-3 text-slate-500" />
              {row.email}
            </p>
          ) : null}
          {row.phone ? (
            <p className="flex items-center gap-1">
              <Phone className="h-3 w-3 text-slate-500" />
              {row.phone}
            </p>
          ) : null}
        </div>
      ),
      hideBelow: 'lg',
    },
    {
      key: 'address',
      header: 'Address',
      render: (row) => (
        <span className="block max-w-[240px] text-[13px] text-slate-500">
          {row.address ?? '—'}
        </span>
      ),
      hideBelow: 'lg',
    },
    {
      key: 'notes',
      header: 'Notes',
      render: (row) => (
        <span className="block max-w-[240px] truncate text-[13px] text-slate-500" title={row.notes ?? undefined}>
          {row.notes ?? '—'}
        </span>
      ),
      hideBelow: 'lg',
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
          aria-label={`Edit ${row.name}`}
          icon={<Pencil className="h-3.5 w-3.5" />}
          onClick={() => {
            setEditing(row);
            setFormOpen(true);
          }}
        />
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Partners"
        title="Buyers"
        description="Export customers and domestic buyers who receive dispatched stock."
        actions={
          <Button
            variant="primary"
            icon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            Add buyer
          </Button>
        }
      />

      {error ? (
        <div className="mb-4">
          <InlineError message={error} onRetry={reload} />
        </div>
      ) : null}

      <Card padded={false}>
        <div className="border-b border-slate-200 p-3">
          <div className="relative sm:max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search buyers"
              className="pl-8"
              aria-label="Search buyers"
            />
          </div>
        </div>

        {loading && !data ? (
          <LoadingState label="Loading buyers…" />
        ) : (
          <DataTable
            columns={columns}
            rows={rows}
            getRowKey={(row) => row.id}
            defaultSort={{ key: 'name', dir: 'asc' }}
            minWidth={820}
            empty={
              <EmptyState
                icon={<Handshake className="h-4 w-4" />}
                title={search ? 'No buyers match this search' : 'No buyers yet'}
                description={
                  search ? 'Try a different name or country.' : 'Add the customers you dispatch stock to.'
                }
                action={
                  search ? undefined : (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        setEditing(null);
                        setFormOpen(true);
                      }}
                    >
                      Add buyer
                    </Button>
                  )
                }
              />
            }
          />
        )}
      </Card>

      <PartnerFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        kind="buyer"
        partner={editing}
      />
    </div>
  );
}

import { useMemo, useState } from 'react';
import { Mail, MapPin, Pencil, Phone, Plus, Search, Truck } from 'lucide-react';
import type { Supplier } from '@/types/domain';
import { useAppData } from '@/state/AppDataContext';
import { useAsync } from '@/hooks/useAsync';
import { normalizeCode } from '@/lib/errors';
import { PageHeader, Card, LoadingState, InlineError, EmptyState } from '@/components/ui/Layout';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { PartnerFormModal } from './PartnerFormModal';

export function SuppliersPage() {
  const { db } = useAppData();
  const { data, loading, error, reload } = useAsync(async () => {
    const [suppliers, products] = await Promise.all([db.listSuppliers(), db.listProducts()]);
    return { suppliers, products };
  }, []);

  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [detail, setDetail] = useState<Supplier | null>(null);

  const rows = useMemo(() => {
    const query = normalizeCode(search);
    return (data?.suppliers ?? []).filter((supplier) => {
      if (!query) return true;
      return `${supplier.name} ${supplier.country} ${supplier.contactName ?? ''} ${supplier.email ?? ''}`
        .toUpperCase()
        .includes(query);
    });
  }, [data?.suppliers, search]);

  const productCount = (supplierId: string) =>
    (data?.products ?? []).filter((product) =>
      product.suppliers.some((link) => link.supplierId === supplierId),
    ).length;

  const columns: Column<Supplier>[] = [
    {
      key: 'name',
      header: 'Supplier',
      render: (row) => (
        <div className="min-w-[200px]">
          <p className="font-medium text-slate-900">{row.name}</p>
          <p className="mt-0.5 text-[13px] text-slate-500">
            {row.notes ? row.notes.slice(0, 70) : 'No notes'}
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
              <span className="truncate">{row.email}</span>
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
      key: 'country',
      header: 'Country',
      render: (row) => (
        <div className="text-[13px]">
          <p className="flex items-center gap-1 text-slate-700">
            <MapPin className="h-3 w-3 text-slate-500" />
            {row.country}
          </p>
          {row.address ? (
            <p className="mt-0.5 max-w-[220px] truncate text-[13px] text-slate-500" title={row.address}>
              {row.address}
            </p>
          ) : null}
        </div>
      ),
      sortValue: (row) => row.country,
      hideBelow: 'lg',
    },
    {
      key: 'products',
      header: 'Products',
      align: 'right',
      render: (row) => (
        <div>
          <p className="text-[13px] font-medium text-slate-800">{productCount(row.id)}</p>
          <p className="text-[13px] text-slate-500">supplied</p>
        </div>
      ),
      sortValue: (row) => productCount(row.id),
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
          onClick={(event) => {
            event.stopPropagation();
            setEditing(row);
            setFormOpen(true);
          }}
        />
      ),
    },
  ];

  const linkedProducts = detail
    ? (data?.products ?? [])
        .map((product) => ({
          product,
          link: product.suppliers.find((entry) => entry.supplierId === detail.id),
        }))
        .filter((entry) => entry.link)
    : [];

  return (
    <div>
      <PageHeader
        eyebrow="Partners"
        title="Suppliers"
        description="Vendors that supply components. Each supplier relationship carries its own part numbers."
        actions={
          <Button
            variant="primary"
            icon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            Add supplier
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
              placeholder="Search suppliers"
              className="pl-8"
              aria-label="Search suppliers"
            />
          </div>
        </div>

        {loading && !data ? (
          <LoadingState label="Loading suppliers…" />
        ) : (
          <DataTable
            columns={columns}
            rows={rows}
            getRowKey={(row) => row.id}
            onRowClick={(row) => setDetail(row)}
            defaultSort={{ key: 'name', dir: 'asc' }}
            minWidth={860}
            empty={
              <EmptyState
                icon={<Truck className="h-4 w-4" />}
                title={search ? 'No suppliers match this search' : 'No suppliers yet'}
                description={
                  search
                    ? 'Try a different name, country or contact.'
                    : 'Add the vendors you buy components from.'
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
                      Add supplier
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
        kind="supplier"
        partner={editing}
      />

      {detail ? (
        <Modal
          open
          onClose={() => setDetail(null)}
          title={detail.name}
          description={`${detail.country}${detail.contactName ? ` · ${detail.contactName}` : ''}`}
          size="md"
          footer={
            <>
              <Button variant="secondary" onClick={() => setDetail(null)}>
                Close
              </Button>
              <Button
                variant="primary"
                icon={<Pencil className="h-3.5 w-3.5" />}
                onClick={() => {
                  setEditing(detail);
                  setDetail(null);
                  setFormOpen(true);
                }}
              >
                Edit supplier
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 text-[13px] sm:grid-cols-2">
              <div>
                <p className="text-[13px] text-slate-500">Email</p>
                <p className="mt-0.5 text-slate-700">{detail.email ?? '—'}</p>
              </div>
              <div>
                <p className="text-[13px] text-slate-500">Phone</p>
                <p className="mt-0.5 text-slate-700">{detail.phone ?? '—'}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[13px] text-slate-500">Address</p>
                <p className="mt-0.5 text-slate-700">{detail.address ?? '—'}</p>
              </div>
              {detail.notes ? (
                <div className="sm:col-span-2">
                  <p className="text-[13px] text-slate-500">Notes</p>
                  <p className="mt-0.5 whitespace-pre-line text-slate-700">{detail.notes}</p>
                </div>
              ) : null}
            </div>

            <div>
              <p className="mb-2 text-[13px] font-semibold text-slate-500">
                Supplied products & vendor codes
              </p>
              {linkedProducts.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-[13px] text-slate-500">
                  No products linked to this supplier yet.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {linkedProducts.map(({ product, link }) => (
                    <li key={product.id} className="flex items-start justify-between gap-3 px-3 py-2">
                      <div className="min-w-0">
                        <p className="font-mono text-[13px] font-medium text-slate-800">
                          {product.code}
                        </p>
                        <p className="truncate text-[13px] text-slate-600">
                          {product.descriptionEnglish}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-mono text-[13px] text-slate-700">{link?.supplierPartNo}</p>
                        {link?.isPreferred ? <Badge tone="info">Preferred</Badge> : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

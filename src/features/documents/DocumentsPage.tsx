import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, FolderOpen, Search } from 'lucide-react';
import type { DocumentRecord } from '@/types/domain';
import { useAppData } from '@/state/AppDataContext';
import { useAsync } from '@/hooks/useAsync';
import { errorMessage, normalizeCode } from '@/lib/errors';
import { formatDateTime, formatFileSize } from '@/lib/format';
import { PageHeader, Card, LoadingState, InlineError, EmptyState } from '@/components/ui/Layout';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { Badge } from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import { openDocument } from './download';

export function DocumentsPage() {
  const { db, mode } = useAppData();
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => db.listDocuments(), []);
  const [search, setSearch] = useState('');
  const [openingId, setOpeningId] = useState<string | null>(null);

  const rows = useMemo(() => {
    const query = normalizeCode(search);
    return (data ?? []).filter((document) => {
      if (!query) return true;
      return `${document.fileName} ${document.transactionReference} ${document.notes ?? ''}`
        .toUpperCase()
        .includes(query);
    });
  }, [data, search]);

  const open = async (document: DocumentRecord) => {
    setOpeningId(document.id);
    try {
      const url = await db.getDocumentUrl(document.id);
      await openDocument(url, document.fileName);
    } catch (openError) {
      toast.error('Could not open the document', errorMessage(openError));
    } finally {
      setOpeningId(null);
    }
  };

  const columns: Column<DocumentRecord>[] = [
    {
      key: 'file',
      header: 'File',
      render: (row) => (
        <div className="flex min-w-0 items-start gap-2 sm:min-w-[220px]">
          <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="truncate font-medium text-slate-800">{row.fileName}</p>
              {row.isPlaceholder ? <Badge tone="outline">Placeholder</Badge> : null}
            </div>
            {row.notes ? (
              <p className="truncate text-[13px] text-slate-500">{row.notes}</p>
            ) : null}
            <p className="mt-0.5 text-[13px] text-slate-500 lg:hidden">
              {row.transactionReference} · {formatFileSize(row.fileSize)}
            </p>
          </div>
        </div>
      ),
      sortValue: (row) => row.fileName,
    },
    {
      key: 'transaction',
      header: 'Transaction',
      render: (row) => (
        <Link
          to={`/transactions/${row.transactionId}`}
          onClick={(event) => event.stopPropagation()}
          className="font-mono text-[13px] font-medium text-accent-700 hover:underline"
        >
          {row.transactionReference ?? 'Not linked'}
        </Link>
      ),
      sortValue: (row) => row.transactionReference ?? '',
      hideBelow: 'lg',
    },
    {
      key: 'type',
      header: 'Type',
      render: (row) => (
        <span className="text-[13px] text-slate-500">
          {row.fileName.split('.').pop() ?? row.fileType}
        </span>
      ),
      sortValue: (row) => row.fileType,
      hideBelow: 'lg',
    },
    {
      key: 'size',
      header: 'Size',
      align: 'right',
      render: (row) => (
        <span className="text-[13px] text-slate-600">{formatFileSize(row.fileSize)}</span>
      ),
      sortValue: (row) => row.fileSize,
      hideBelow: 'lg',
    },
    {
      key: 'uploaded',
      header: 'Uploaded',
      render: (row) => (
        <span className="whitespace-nowrap text-[13px] text-slate-600">
          {formatDateTime(row.uploadedAt)}
        </span>
      ),
      sortValue: (row) => row.uploadedAt,
      hideBelow: 'lg',
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (row) => (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => open(row)}
          loading={openingId === row.id}
          disabled={row.isPlaceholder}
          title={row.isPlaceholder ? 'Placeholder from the sample data — not a real file' : 'Open document'}
        >
          Open
        </Button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Records"
        title="Documents"
        description="Every file attached to a transaction. Uploads are made from the transaction itself so the link is always explicit."
      />

      <div className="mb-4 rounded-lg bg-slate-50 px-3 py-2.5 text-[13px] leading-5 text-slate-600">
        {mode === 'local' ? (
          <>
            <span className="font-medium text-slate-800">Local workspace:</span> files live in this
            browser only, capped at 1.5 MB each. Placeholder rows are sample attachments with no
            file behind them.
          </>
        ) : (
          <>
            <span className="font-medium text-emerald-700">Supabase storage:</span> documents sit in
            the private <code className="font-mono">documents</code> bucket and are opened with
            short-lived signed URLs. No public links are issued.
          </>
        )}
      </div>

      {error ? (
        <div className="mb-4">
          <InlineError message={error} onRetry={reload} />
        </div>
      ) : null}

      <Card padded={false}>
        <div className="flex flex-col gap-2 border-b border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative sm:max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search documents"
              className="pl-8"
              aria-label="Search documents"
            />
          </div>
          <p className="text-[13px] text-slate-500">
            {rows.length} file{rows.length === 1 ? '' : 's'}
          </p>
        </div>

        {loading && !data ? (
          <LoadingState label="Loading documents…" />
        ) : (
          <DataTable
            columns={columns}
            rows={rows}
            getRowKey={(row) => row.id}
            defaultSort={{ key: 'uploaded', dir: 'desc' }}
            minWidth={840}
            empty={
              <EmptyState
                icon={<FolderOpen className="h-4 w-4" />}
                title={search ? 'No documents match this search' : 'No documents attached yet'}
                description={
                  search
                    ? 'Try a different file name or transaction reference.'
                    : 'Open a transaction and attach an invoice, packing list or supporting file.'
                }
              />
            }
          />
        )}
      </Card>
    </div>
  );
}

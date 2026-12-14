import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Hash, Info, ScanSearch, Search, X } from 'lucide-react';
import type { IdentifierSearchResult, TransactionSummary } from '@/types/domain';
import { useAppData } from '@/state/AppDataContext';
import { useAsync } from '@/hooks/useAsync';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatNumber } from '@/lib/format';
import { PageHeader, Card, LoadingState, InlineError, EmptyState } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { Badge, StatusBadge, TypeBadge } from '@/components/ui/Badge';
import { DataTable, type Column } from '@/components/ui/DataTable';

type SearchMode = 'identifier' | 'reference';

export function SearchPage() {
  const { db } = useAppData();
  const navigate = useNavigate();
  const { data: identifierTypes } = useAsync(() => db.listIdentifierTypes(), []);
  const { data: sampleProducts } = useAsync(() => db.listProducts(), []);

  const [mode, setMode] = useState<SearchMode>('identifier');
  const [input, setInput] = useState('');
  const [submitted, setSubmitted] = useState<{ mode: SearchMode; query: string } | null>(null);
  const [identifierResult, setIdentifierResult] = useState<IdentifierSearchResult | null>(null);
  const [referenceResult, setReferenceResult] = useState<TransactionSummary[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runSearch = async (rawQuery: string, searchMode = mode) => {
    const query = rawQuery.trim();
    if (!query) return;

    setBusy(true);
    setError(null);
    setSubmitted({ mode: searchMode, query });

    try {
      if (searchMode === 'identifier') {
        setReferenceResult(null);
        const result = await db.searchByIdentifier(query);
        setIdentifierResult(result);
      } else {
        setIdentifierResult(null);
        const result = await db.searchByReference(query);
        setReferenceResult(result);
      }
    } catch (searchError) {
      setIdentifierResult(null);
      setReferenceResult(null);
      setError(errorMessage(searchError));
    } finally {
      setBusy(false);
    }
  };

  const clear = () => {
    setInput('');
    setSubmitted(null);
    setIdentifierResult(null);
    setReferenceResult(null);
    setError(null);
  };

  const transactionColumns: Column<TransactionSummary>[] = [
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
    { key: 'type', header: 'Type', render: (row) => <TypeBadge type={row.type} /> },
    {
      key: 'party',
      header: 'Supplier / buyer',
      render: (row) => (
        <span className="block max-w-[180px] truncate" title={row.partyName ?? undefined}>
          {row.partyName ?? '—'}
        </span>
      ),
      sortValue: (row) => row.partyName ?? '',
      hideBelow: 'lg',
    },
    {
      key: 'products',
      header: 'Products & quantities',
      render: (row) => (
        <div className="max-w-[280px] space-y-0.5">
          {row.lines.slice(0, 3).map((line, index) => (
            <p key={`${line.productCode}-${index}`} className="truncate text-[13px] text-slate-600">
              <span className="font-mono text-slate-800">{line.productCode}</span>
              <span className="text-slate-500"> × </span>
              {formatNumber(Math.abs(line.quantity))}
            </p>
          ))}
          {row.lines.length > 3 ? (
            <p className="text-[13px] text-slate-500">+{row.lines.length - 3} more lines</p>
          ) : null}
        </div>
      ),
      hideBelow: 'lg',
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'open',
      header: '',
      align: 'right',
      render: () => <ChevronRight className="ml-auto h-4 w-4 text-slate-300" />,
      hideBelow: 'md',
    },
  ];

  const identifierMatches = identifierResult?.products ?? [];
  const identifierTransactions = identifierResult?.transactions ?? [];
  const exampleValues = (sampleProducts ?? []).slice(0, 3).map((product) => ({
    value: product.identifiers[0]?.value ?? product.code,
    label: product.identifiers[0]?.typeLabel ?? 'Internal code',
  }));

  return (
    <div>
      <PageHeader
        eyebrow="Records"
        title="Transaction search"
        description="Find every historical transaction for a product using any identifier the business knows it by."
      />

      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => {
                setMode('identifier');
                clear();
              }}
              className={
                mode === 'identifier'
                  ? 'rounded-md bg-white px-3 py-1.5 text-[13px] font-medium text-slate-900 '
                  : 'rounded-md px-3 py-1.5 text-[13px] font-medium text-slate-500 hover:text-slate-700'
              }
            >
              Product identifier
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('reference');
                clear();
              }}
              className={
                mode === 'reference'
                  ? 'rounded-md bg-white px-3 py-1.5 text-[13px] font-medium text-slate-900 '
                  : 'rounded-md px-3 py-1.5 text-[13px] font-medium text-slate-500 hover:text-slate-700'
              }
            >
              Transaction reference
            </button>
          </div>
          <p className="text-[13px] text-slate-500">
            {mode === 'identifier'
              ? 'Exact match across all identifier sources, including supplier codes.'
              : 'Matches a reference or a supplier invoice number, with prefix matches as a fallback.'}
          </p>
        </div>

        <form
          className="mt-3 flex flex-col gap-2 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            void runSearch(input);
          }}
        >
          <div className="relative flex-1">
            {mode === 'identifier' ? (
              <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            ) : (
              <ScanSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            )}
            <Input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={
                mode === 'identifier'
                  ? 'Try OE-12345, a barcode, STGP / SSP / IBR code or a supplier code'
                  : 'Try PUR-2026-0001 or an invoice number'
              }
              className="h-10 pl-9 text-[13px]"
              aria-label={
                mode === 'identifier' ? 'Product identifier' : 'Transaction reference'
              }
            />
          </div>
          <div className="flex gap-2">
            <Button
              type="submit"
              variant="primary"
              icon={<Search className="h-3.5 w-3.5" />}
              loading={busy}
              disabled={!input.trim()}
            >
              Search
            </Button>
            {submitted || input ? (
              <Button variant="ghost" onClick={clear} icon={<X className="h-3.5 w-3.5" />}>
                Clear
              </Button>
            ) : null}
          </div>
        </form>

        {mode === 'identifier' ? (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[13px] font-medium text-slate-500">
              Searchable sources
            </span>
            <Badge tone="outline">Internal code</Badge>
            {(identifierTypes ?? []).map((type) => (
              <Badge key={type.key} tone="outline">
                {type.label}
              </Badge>
            ))}
            <Badge tone="outline">Supplier code</Badge>
          </div>
        ) : null}
      </Card>

      {error ? (
        <div className="mb-4">
          <InlineError message={error} />
        </div>
      ) : null}

      {busy ? (
        <Card>
          <LoadingState label="Searching the ledger…" />
        </Card>
      ) : null}

      {!busy && submitted?.mode === 'identifier' && identifierResult ? (
        identifierMatches.length === 0 ? (
          <Card>
            <EmptyState
              icon={<ScanSearch className="h-4 w-4" />}
              title={`No product matches “${submitted.query}”`}
              description="Identifier matching is exact (case-insensitive) in this prototype. Check the value, or search by transaction reference instead."
              action={
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setMode('reference');
                    setInput('');
                    setIdentifierResult(null);
                    setSubmitted(null);
                  }}
                >
                  Search by reference
                </Button>
              }
            />
          </Card>
        ) : (
          <div className="space-y-4">
            <Card padded={false}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
                <div>
                  <h2 className="text-[13px] font-semibold text-slate-900">
                    Matched products
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[13px] font-medium text-slate-600">
                      {identifierMatches.length}
                    </span>
                  </h2>
                  <p className="mt-0.5 text-[13px] text-slate-500">
                    {identifierMatches.length > 1
                      ? 'This identifier resolves to more than one product. Review all matches before acting.'
                      : 'One product record matched this identifier.'}
                  </p>
                </div>
                <p className="font-mono text-[13px] text-slate-500">
                  “{submitted.query}” → {identifierResult.normalized}
                </p>
              </div>

              <ul className="divide-y divide-slate-100">
                {identifierMatches.map((product) => (
                  <li key={product.productId} className="px-4 py-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        {product.photoUrl ? (
                          <img
                            src={product.photoUrl}
                            alt=""
                            loading="lazy"
                            className="h-11 w-11 shrink-0 rounded border border-slate-200 object-cover"
                          />
                        ) : null}
                        <div className="min-w-0">
                          <p className="font-mono text-[13px] font-semibold text-slate-900">
                            {product.code}
                          </p>
                          <p className="text-[13px] text-slate-700">{product.descriptionEnglish}</p>
                          <p className="text-[13px] text-slate-500">
                            {[product.brand, `Unit ${product.unit}`].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          navigate(`/products?q=${encodeURIComponent(product.code)}`)
                        }
                      >
                        Find in catalogue
                      </Button>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {product.matches.map((match, index) => (
                        <span
                          key={`${match.typeKey}-${match.value}-${index}`}
                          className="inline-flex flex-wrap items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[13px]"
                        >
                          <span className="text-slate-500">
                            {match.source === 'supplier_code' ? 'Supplier code' : match.typeLabel}
                          </span>
                          <span className="font-mono text-slate-800">{match.value}</span>
                          {match.supplierName ? (
                            <span className="text-slate-500">· {match.supplierName}</span>
                          ) : null}
                          {match.source === 'product_code' ? (
                            <Badge tone="neutral" className="ml-0.5">
                              Internal
                            </Badge>
                          ) : null}
                        </span>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>

            <Card padded={false}>
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                <div>
                  <h2 className="text-[13px] font-semibold text-slate-900">
                    Transactions containing these products
                  </h2>
                  <p className="mt-0.5 text-[13px] text-slate-500">
                    Newest first · {identifierTransactions.length} record
                    {identifierTransactions.length === 1 ? '' : 's'}
                  </p>
                </div>
              </div>

              {identifierTransactions.length === 0 ? (
                <EmptyState
                  title="No transactions use this product yet"
                  description="The product exists in the catalogue, but no purchase, sale, transfer or adjustment references it."
                />
              ) : (
                <DataTable
                  columns={transactionColumns}
                  rows={identifierTransactions}
                  getRowKey={(row) => row.id}
                  onRowClick={(row) => navigate(`/transactions/${row.id}`)}
                  defaultSort={{ key: 'date', dir: 'desc' }}
                  minWidth={880}
                />
              )}
            </Card>
          </div>
        )
      ) : null}

      {!busy && submitted?.mode === 'reference' && referenceResult ? (
        <Card padded={false}>
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div>
              <h2 className="text-[13px] font-semibold text-slate-900">
                Transaction reference results
              </h2>
              <p className="mt-0.5 text-[13px] text-slate-500">
                {referenceResult.length} match{referenceResult.length === 1 ? '' : 'es'} for “
                {submitted.query}”
              </p>
            </div>
          </div>
          {referenceResult.length === 0 ? (
            <EmptyState
              icon={<Info className="h-4 w-4" />}
              title="No transaction uses that reference"
              description="References look like PUR-2026-0001, SAL-2026-0004, TRF-2026-0002 or ADJ-2026-0001."
            />
          ) : (
            <DataTable
              columns={transactionColumns}
              rows={referenceResult}
              getRowKey={(row) => row.id}
              onRowClick={(row) => navigate(`/transactions/${row.id}`)}
              defaultSort={{ key: 'date', dir: 'desc' }}
              minWidth={880}
            />
          )}
        </Card>
      ) : null}

      {!busy && !submitted ? (
        <Card>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4">
              <p className="text-[13px] font-medium text-slate-800">How identifier search works</p>
              <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-[13px] leading-relaxed text-slate-600">
                <li>The exact value is matched against internal codes, every identifier type and supplier codes.</li>
                <li>All matching product records are shown, with the identifier that matched each one.</li>
                <li>Every transaction containing those products is listed newest first.</li>
              </ol>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <p className="text-[13px] font-medium text-slate-800">Identifiers are not references</p>
              <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
                A product identifier (for example OE-12345) identifies a component. A transaction
                reference (for example PUR-2026-0001) identifies a document. They are deliberately
                searched as separate categories so a numeric code never collides with a document
                number.
              </p>
            </div>
          </div>

          {exampleValues.length > 0 ? (
            <div className="mt-4 border-t border-slate-200 pt-4">
              <p className="text-[13px] font-medium text-slate-800">
                Try a value from this workspace
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {exampleValues.map((example) => (
                  <button
                    key={example.value}
                    type="button"
                    onClick={() => {
                      setMode('identifier');
                      setInput(example.value);
                      void runSearch(example.value, 'identifier');
                    }}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-left text-[13px] text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/25"
                  >
                    <span className="text-slate-500">{example.label.replace(' PART NO.', '')}</span>
                    <span className="truncate font-mono text-slate-900">{example.value}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}

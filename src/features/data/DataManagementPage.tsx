import { useState } from 'react';
import {
  AlertTriangle,
  Database,
  Download,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { DemoDataSummary, DemoRemovalResult } from '@/types/domain';
import { useAppData } from '@/state/AppDataContext';
import { useAsync } from '@/hooks/useAsync';
import { errorMessage } from '@/lib/errors';
import { PageHeader, Card, LoadingState, InlineError, EmptyState } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { formatNumber } from '@/lib/format';

const emptySummary: DemoDataSummary = {
  products: 0,
  suppliers: 0,
  buyers: 0,
  transactions: 0,
  movements: 0,
  documents: 0,
  blockers: [],
  details: { products: [], suppliers: [], buyers: [], transactions: [], documents: [] },
};

const detailGroups: { key: keyof DemoDataSummary['details']; label: string }[] = [
  { key: 'products', label: 'Products' },
  { key: 'suppliers', label: 'Suppliers' },
  { key: 'buyers', label: 'Buyers' },
  { key: 'transactions', label: 'Transactions' },
  { key: 'documents', label: 'Documents' },
];

export function DataManagementPage() {
  const { db } = useAppData();
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => db.getDemoSummary(), []);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [backupReady, setBackupReady] = useState(false);
  const [backupConfirmed, setBackupConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [result, setResult] = useState<DemoRemovalResult | null>(null);

  const summary = data ?? emptySummary;
  const local = db.mode === 'local';
  const nothingToRemove = summary.products === 0 && summary.transactions === 0;
  const blocked = summary.blockers.length > 0;

  const downloadBackup = async () => {
    setActionError(null);
    try {
      const json = await db.exportBackup();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `vertex-erp-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setBackupReady(true);
      toast.success('Backup downloaded', 'Keep this file until the removal has been verified.');
    } catch (backupError) {
      setActionError(errorMessage(backupError));
    }
  };

  const removeDemo = async () => {
    setBusy(true);
    setActionError(null);
    try {
      const removed = await db.removeDemoData();
      setResult(removed);
      setConfirmOpen(false);
      setBackupReady(false);
      setBackupConfirmed(false);
      toast.success(
        'Demo data removed',
        `${removed.products} products, ${removed.transactions} transactions and ${removed.movements} movements removed. Your own records were kept.`,
      );
      reload();
    } catch (removeError) {
      setActionError(errorMessage(removeError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Workspace"
        title="Backup & data"
        description="Keep a copy of this workspace, then remove demonstration records when you no longer need them."
        actions={
          <Button
            variant="secondary"
            icon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={reload}
            loading={loading}
          >
            Refresh
          </Button>
        }
      />

      {error ? (
        <div className="mb-4">
          <InlineError message={error} onRetry={reload} />
        </div>
      ) : null}

      {actionError ? (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-[13px] leading-relaxed text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      ) : null}

      {loading && !data ? (
        <Card>
          <LoadingState label="Checking the workspace for demo records…" />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Card>
            <div className="flex items-start gap-3">
              <Database className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" strokeWidth={1.8} />
              <div>
                <h2 className="text-[13.5px] font-semibold text-slate-900">
                  Demonstration records
                </h2>
                <p className="mt-0.5 text-[13px] leading-relaxed text-slate-500">
                  Only records explicitly marked <code className="font-mono text-[13px]">is_demo</code>{' '}
                  by the seed are removed. Similar-looking records you created are never guessed at
                  or deleted.
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[
                ['Products', summary.products],
                ['Suppliers', summary.suppliers],
                ['Buyers', summary.buyers],
                ['Transactions', summary.transactions],
                ['Movements', summary.movements],
                ['Documents', summary.documents],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-lg border border-slate-200 px-3 py-2">
                  <p className="text-[13px] text-slate-500">
                    {label}
                  </p>
                  <p className="mt-0.5 text-[18px] font-semibold text-slate-900 tabular-nums">
                    {formatNumber(Number(value))}
                  </p>
                </div>
              ))}
            </div>

            {blocked ? (
              <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5">
                <p className="flex items-center gap-1.5 text-[13px] font-semibold text-rose-800">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Removal is blocked
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[13px] leading-relaxed text-rose-700">
                  {summary.blockers.map((blocker, index) => (
                    <li key={index}>{blocker}</li>
                  ))}
                </ul>
                <p className="mt-1.5 text-[13px] text-rose-700">
                  Your records are kept. Correct or remove the listed transactions first, then come
                  back.
                </p>
              </div>
            ) : null}

            {nothingToRemove && !loading ? (
              <div className="mt-4">
                <EmptyState
                  icon={<ShieldCheck className="h-4 w-4" />}
                  title="No demonstration records remain"
                  description="The workspace contains only your own data."
                  className="py-6"
                />
              </div>
            ) : (
              <details className="mt-4 rounded-lg border border-slate-200">
                <summary className="cursor-pointer px-3 py-2 text-[13px] font-medium text-slate-700">
                  Review exactly which records will be removed
                </summary>
                <div className="max-h-[320px] space-y-3 overflow-y-auto border-t border-slate-100 px-3 py-3">
                  {detailGroups.map((group) => {
                    const items = summary.details[group.key];
                    if (items.length === 0) return null;
                    return (
                      <div key={group.key}>
                        <p className="text-[13px] font-semibold text-slate-500">
                          {group.label} ({items.length})
                        </p>
                        <ul className="mt-1 space-y-0.5">
                          {items.map((item) => (
                            <li key={item.id} className="truncate text-[13px] text-slate-600">
                              {item.label}
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              </details>
            )}

            {result ? (
              <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[13px] leading-relaxed text-emerald-800">
                <p className="font-semibold">Last removal</p>
                <p className="mt-0.5">
                  Removed {result.products} products, {result.suppliers} suppliers, {result.buyers}{' '}
                  buyers, {result.transactions} transactions, {result.movements} movements and{' '}
                  {result.documents} documents. Nothing else was touched.
                </p>
              </div>
            ) : null}
          </Card>

          <Card>
            <h2 className="text-[13.5px] font-semibold text-slate-900">Safe removal</h2>
            <ol className="mt-2 space-y-2 text-[13px] leading-relaxed text-slate-600">
              <li>
                <span className="font-medium text-slate-800">1. Back up.</span>{' '}
                {local
                  ? 'Download the JSON backup below. Demo removal cannot proceed until the download succeeds.'
                  : 'Take a Supabase database backup first (Dashboard → Database → Backups, or supabase db dump). Cloud export is intentionally not a client-side shortcut.'}
              </li>
              <li>
                <span className="font-medium text-slate-800">2. Review.</span> Open the record list
                and check the counts and names.
              </li>
              <li>
                <span className="font-medium text-slate-800">3. Confirm.</span> The operation removes
                only demo-marked rows, then reports exactly what was deleted.
              </li>
            </ol>

            <div className="mt-4 space-y-2">
              <Button
                variant="secondary"
                className="w-full"
                icon={<Download className="h-3.5 w-3.5" />}
                onClick={() => void downloadBackup()}
                disabled={!local}
              >
                {local ? 'Download local backup' : 'Use a server-side Supabase backup'}
              </Button>
              {!local ? (
                <p className="text-[13px] leading-relaxed text-slate-500">
                  The app cannot export the cloud database safely. Use the Supabase dashboard/CLI.
                </p>
              ) : null}

              <Button
                variant="danger"
                className="w-full"
                icon={<Trash2 className="h-3.5 w-3.5" />}
                onClick={() => {
                  setResult(null);
                  setConfirmOpen(true);
                }}
                disabled={nothingToRemove || blocked}
              >
                Remove demonstration data
              </Button>
            </div>

            <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-[13px] leading-relaxed text-slate-500">
              Product, supplier, buyer, transaction, movement and demo document rows are removed.
              Tables, migrations, configuration, warehouses, identifier types and every
              non-demo record are preserved.
            </div>
          </Card>
        </div>
      )}

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Remove demonstration data"
        description="This cannot be undone through the app. A backup is required first."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => void removeDemo()}
              loading={busy}
              disabled={
                blocked ||
                (local ? !backupReady : !backupConfirmed) ||
                nothingToRemove
              }
            >
              Remove {summary.products} products and {summary.transactions} transactions
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-[13px] leading-relaxed text-rose-800">
            <p className="font-semibold">Exactly what will be removed</p>
            <p className="mt-1">
              {summary.products} products, {summary.suppliers} suppliers, {summary.buyers} buyers,{' '}
              {summary.transactions} transactions, {summary.movements} movements and{' '}
              {summary.documents} documents. Everything created by you stays.
            </p>
          </div>

          {local ? (
            <div className="rounded-lg border border-slate-200 px-3 py-2.5">
              <p className="text-[13px] font-medium text-slate-800">Backup</p>
              {backupReady ? (
                <p className="mt-1 flex items-center gap-1.5 text-[13px] text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Backup downloaded in this session.
                </p>
              ) : (
                <div className="mt-1 flex items-center justify-between gap-3">
                  <p className="text-[13px] text-slate-500">
                    Download the JSON backup before removing anything.
                  </p>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Download className="h-3.5 w-3.5" />}
                    onClick={() => void downloadBackup()}
                  >
                    Download
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <Checkbox
              label="I confirm a Supabase database backup has been taken."
              checked={backupConfirmed}
              onChange={(event) => setBackupConfirmed(event.target.checked)}
            />
          )}

          <p className="text-[13px] leading-relaxed text-slate-500">
            This does not drop tables or delete warehouses/identifier types. If your own transaction
            uses a demo product, supplier or buyer, removal is blocked rather than breaking that
            history.
          </p>
        </div>
      </Modal>
    </div>
  );
}

import { useRef, useState } from 'react';
import {
  FileImage,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Paperclip,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DocumentRecord, TransactionDetail } from '@/types/domain';
import {
  MAX_DOCUMENT_BYTES,
  MAX_LOCAL_DOCUMENT_BYTES,
  validateDocumentFile,
} from '@/lib/validation';
import { errorMessage } from '@/lib/errors';
import { formatDateTime, formatFileSize } from '@/lib/format';
import { useAppData } from '@/state/AppDataContext';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/Layout';
import { Input } from '@/components/ui/Field';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useToast } from '@/components/ui/Toast';
import { openDocument } from './download';

function TypeIcon({ fileType, fileName }: { fileType: string; fileName: string }) {
  const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (fileType.startsWith('image/') || ['jpg', 'jpeg', 'png'].includes(extension)) {
    return <FileImage className="h-4 w-4 text-sky-600" />;
  }
  if (fileType.includes('spreadsheet') || extension === 'xlsx') {
    return <FileSpreadsheet className="h-4 w-4 text-emerald-600" />;
  }
  return <FileText className="h-4 w-4 text-rose-600" />;
}

export function DocumentsPanel({ transaction }: { transaction: TransactionDetail }) {
  const { db, mode, refresh } = useAppData();
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);

  const [pending, setPending] = useState<File | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<DocumentRecord | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const limit = mode === 'local' ? MAX_LOCAL_DOCUMENT_BYTES : MAX_DOCUMENT_BYTES;

  const pickFile = (file: File | null) => {
    setError(null);
    if (!file) {
      setPending(null);
      return;
    }
    const validation = validateDocumentFile(file, limit);
    if (validation) {
      setError(validation);
      setPending(null);
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    setPending(file);
  };

  const upload = async () => {
    if (!pending) return;
    setBusy(true);
    setError(null);
    try {
      await db.uploadDocument({ transactionId: transaction.id, file: pending, notes: note });
      toast.success('Document attached', pending.name);
      setPending(null);
      setNote('');
      if (inputRef.current) inputRef.current.value = '';
      refresh();
    } catch (uploadError) {
      setError(errorMessage(uploadError));
    } finally {
      setBusy(false);
    }
  };

  const open = async (document: DocumentRecord) => {
    try {
      const url = await db.getDocumentUrl(document.id);
      await openDocument(url, document.fileName);
    } catch (openError) {
      toast.error('Could not open the document', errorMessage(openError));
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await db.deleteDocument(deleting.id);
      toast.success('Document removed', deleting.fileName);
      setDeleting(null);
      refresh();
    } catch (deleteError) {
      toast.error('Could not remove the document', errorMessage(deleteError));
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[13.5px] font-semibold text-slate-900">Documents</h2>
          <p className="mt-0.5 text-[13px] text-slate-500">
            PDF, JPG, PNG, XLSX or DOCX. Files are stored privately and linked to this transaction.
            {mode === 'local'
              ? ' Local demo files are kept in this browser (1.5 MB limit).'
              : ' Access uses short-lived signed links.'}
          </p>
        </div>
        {!pending ? (
          <Button
            variant="secondary"
            icon={<Paperclip className="h-3.5 w-3.5" />}
            onClick={() => inputRef.current?.click()}
          >
            Attach document
          </Button>
        ) : null}
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,.xlsx,.docx,application/pdf,image/jpeg,image/png,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="hidden"
          onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
        />
      </div>

      {pending ? (
        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center gap-2">
            <TypeIcon fileType={pending.type} fileName={pending.name} />
            <p className="min-w-0 flex-1 truncate text-[13px] text-slate-700">{pending.name}</p>
            <span className="text-[13px] text-slate-500">{formatFileSize(pending.size)}</span>
          </div>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <Input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Optional note (e.g. signed supplier invoice)"
              aria-label="Document note"
            />
            <div className="flex gap-2">
              <Button
                variant="primary"
                size="sm"
                icon={<Upload className="h-3.5 w-3.5" />}
                onClick={upload}
                loading={busy}
              >
                Upload
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setPending(null);
                  setNote('');
                  if (inputRef.current) inputRef.current.value = '';
                }}
                disabled={busy}
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-800">
          {error}
        </div>
      ) : null}

      <div className="mt-3">
        {transaction.documents.length === 0 ? (
          <EmptyState
            icon={<FolderOpen className="h-4 w-4" />}
            title="No documents attached"
            description="Attach the commercial invoice, packing list or any supporting file."
            className="rounded-lg border border-dashed border-slate-300 py-8"
          />
        ) : (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {transaction.documents.map((document) => (
              <li key={document.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                <TypeIcon fileType={document.fileType} fileName={document.fileName} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-[13px] font-medium text-slate-800">
                      {document.fileName}
                    </p>
                    {document.isPlaceholder ? <Badge tone="outline">Placeholder</Badge> : null}
                  </div>
                  <p className="text-[13px] text-slate-500">
                    {formatFileSize(document.fileSize)} · {formatDateTime(document.uploadedAt)}
                    {document.notes ? ` · ${document.notes}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => open(document)}
                    disabled={document.isPlaceholder}
                    title={
                      document.isPlaceholder
                        ? 'Sample placeholder — attach a real file to open it'
                        : 'Open or download'
                    }
                  >
                    Open
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${document.fileName}`}
                    icon={<Trash2 className="h-3.5 w-3.5" />}
                    onClick={() => setDeleting(document)}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Remove this document?"
        description={deleting?.fileName}
        confirmLabel="Remove document"
        busy={deleteBusy}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}

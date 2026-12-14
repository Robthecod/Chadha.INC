import { useEffect, useState } from 'react';
import { Download, Paperclip, Trash2, Upload } from 'lucide-react';
import type { DocumentRecord } from '@/types/domain';
import { useAppData } from '@/state/AppDataContext';
import { useToast } from '@/components/ui/Toast';
import { Button } from '@/components/ui/Button';
import { errorMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';

const ACCEPT =
  '.pdf,.jpg,.jpeg,.png,.xlsx,.docx,application/pdf,image/jpeg,image/png,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Files attached to a sales or purchase order, stored with the workspace. */
export function OrderAttachments({
  orderId,
  orderKind,
}: {
  orderId: string;
  orderKind: 'sales_order' | 'purchase_order';
}) {
  const { db, version, refresh } = useAppData();
  const toast = useToast();
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    db.listDocuments()
      .then((rows) => {
        if (active) setDocuments(rows.filter((row) => row.orderId === orderId));
      })
      .catch((caught) => {
        if (active) setError(errorMessage(caught));
      });
    return () => {
      active = false;
    };
  }, [db, orderId, version]);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await db.uploadDocument({ orderId, orderKind, file });
      const rows = await db.listDocuments();
      setDocuments(rows.filter((row) => row.orderId === orderId));
      refresh();
      toast.success('File attached', file.name);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const open = async (document: DocumentRecord) => {
    try {
      const url = await db.getDocumentUrl(document.id);
      window.open(url, '_blank', 'noopener');
    } catch (caught) {
      toast.error('The file could not be opened', errorMessage(caught));
    }
  };

  const remove = async (document: DocumentRecord) => {
    setBusy(true);
    try {
      await db.deleteDocument(document.id);
      setDocuments((current) => current.filter((row) => row.id !== document.id));
      refresh();
      toast.success('Attachment removed', document.fileName);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[13px] font-semibold text-slate-500">Attachments</p>
        <label className="inline-flex">
          <input
            type="file"
            className="hidden"
            accept={ACCEPT}
            disabled={busy}
            onChange={(event) => {
              void upload(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
          <span className="focus-ring inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-[13px] font-medium text-slate-700 hover:bg-slate-50">
            <Upload className="h-3.5 w-3.5" /> Attach file
          </span>
        </label>
      </div>

      {error ? <p className="field-error mb-2">{error}</p> : null}

      {documents.length === 0 ? (
        <p className="text-[13px] text-slate-500">No files attached. PDF, DOCX, XLSX, JPG or PNG.</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {documents.map((document) => (
            <li key={document.id} className="flex items-center gap-2 px-3 py-2">
              <Paperclip className="h-3.5 w-3.5 flex-none text-slate-400" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-slate-800">{document.fileName}</p>
                <p className="text-[12px] text-slate-500">{formatDateTime(document.uploadedAt)}</p>
              </div>
              <Button variant="ghost" size="sm" aria-label="Open attachment" onClick={() => void open(document)}>
                <Download className="h-3.5 w-3.5 text-slate-500" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-label="Remove attachment"
                disabled={busy}
                onClick={() => void remove(document)}
              >
                <Trash2 className="h-3.5 w-3.5 text-slate-500" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

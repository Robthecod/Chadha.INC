import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, FileSpreadsheet, FileText, FileType2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { errorMessage } from '@/lib/errors';
import { usePreferences, type ExportFormat } from '@/state/preferences';

const FORMATS: { value: ExportFormat; label: string; hint: string; icon: typeof FileText }[] = [
  { value: 'pdf', label: 'PDF', hint: 'Fixed layout, ready to send', icon: FileText },
  { value: 'docx', label: 'Word (DOCX)', hint: 'Editable document', icon: FileType2 },
  { value: 'xlsx', label: 'Excel (XLSX)', hint: 'Data with headings', icon: FileSpreadsheet },
];

/** One menu used by every export in the app, so the formats never differ. */
export function ExportMenu({
  onExport,
  label = 'Export',
  disabled = false,
}: {
  onExport: (format: ExportFormat) => Promise<void>;
  label?: string;
  disabled?: boolean;
}) {
  const { preferences } = usePreferences();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const run = async (format: ExportFormat) => {
    setBusy(format);
    try {
      await onExport(format);
      setOpen(false);
    } catch (error) {
      toast.error('The export could not be created', errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const preferred = FORMATS.find((format) => format.value === preferences.exportFormat) ?? FORMATS[0];

  return (
    <div ref={container} className="relative">
      <div className="flex">
        <Button
          variant="primary"
          size="sm"
          disabled={disabled}
          loading={busy !== null}
          icon={<Download className="h-3.5 w-3.5" />}
          onClick={() => void run(preferred.value)}
        >
          {label} {preferred.label}
        </Button>
        <button
          type="button"
          aria-label="Choose export format"
          aria-expanded={open}
          disabled={disabled}
          onClick={() => setOpen((value) => !value)}
          className="focus-ring -ml-px flex h-8 w-7 items-center justify-center rounded-r-md border border-l-0 border-ink-900 bg-ink-900 text-white hover:bg-ink-800 disabled:opacity-50"
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      </div>

      {open ? (
        <div className="absolute right-0 z-50 mt-1 w-60 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
          {FORMATS.map((format) => {
            const Icon = format.icon;
            return (
              <button
                key={format.value}
                type="button"
                disabled={busy !== null}
                onClick={() => void run(format.value)}
                className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-slate-50 disabled:opacity-60"
              >
                <Icon className="mt-0.5 h-3.5 w-3.5 flex-none text-slate-500" />
                <span>
                  <span className="block text-[13px] font-medium text-slate-800">{format.label}</span>
                  <span className="block text-[12px] text-slate-500">{format.hint}</span>
                </span>
                {format.value === preferred.value ? (
                  <span className="ml-auto text-[11px] text-accent-700">Default</span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

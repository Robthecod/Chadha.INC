import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  const { preferences, setPreference } = usePreferences();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [position, setPosition] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  // The menu is fixed to the window, then flipped up or slid sideways so it
  // always stays fully visible, even at the bottom of a dialog.
  useLayoutEffect(() => {
    if (!open) return;

    const place = () => {
      const anchor = trigger.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const height = menu.current?.offsetHeight ?? 168;
      const width = menu.current?.offsetWidth ?? 240;
      const spaceBelow = window.innerHeight - rect.bottom;
      const top =
        spaceBelow < height + 12
          ? Math.max(8, rect.top - height - 6)
          : Math.min(rect.bottom + 6, window.innerHeight - height - 8);
      const left = Math.min(Math.max(8, rect.right - width), window.innerWidth - width - 8);
      setPosition({ top, left });
    };

    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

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
          className="rounded-r-none hover:translate-y-0 active:shadow-none"
          icon={<Download className="h-3.5 w-3.5" />}
          onClick={() => void run(preferred.value)}
        >
          {label} {preferred.label}
        </Button>
        <button
          ref={trigger}
          type="button"
          aria-label="Choose export format"
          aria-expanded={open}
          disabled={disabled}
          onClick={() => setOpen((value) => !value)}
          className="focus-ring -ml-px flex h-9 w-8 items-center justify-center rounded-r-lg border border-l-0 border-accent-600 bg-accent-600 text-white shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:bg-accent-700 hover:shadow-lifted active:translate-y-0 active:shadow-pressed disabled:opacity-50"
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      </div>

      {open ? (
        <div
          ref={menu}
          style={{ position: 'fixed', top: position.top, left: position.left }}
          className="z-50 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-pop"
        >
          <label className="mb-1 flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-[13px] text-slate-700 hover:bg-slate-50">
            <input
              type="checkbox"
              className="h-3.5 w-3.5 rounded border-slate-300"
              checked={preferences.exportPhotos}
              onChange={(event) => setPreference('exportPhotos', event.target.checked)}
            />
            Include product photos
          </label>
          <div className="mb-1 border-t border-slate-100" />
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

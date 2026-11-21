import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Image as ImageIcon, Upload } from 'lucide-react';
import type { IdentifierType, ProductRecord } from '@/types/domain';
import { useAppData } from '@/state/AppDataContext';
import { errorMessage } from '@/lib/errors';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Field';
import { Badge } from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/utils';
import {
  buildImportFields,
  buildImportPreview,
  columnLetter,
  emptyMapping,
  guessMapping,
  type ImportPreview,
  type ImportPreviewRow,
} from './importModel';
import { parseWorkbook, type ParsedSheet } from './parseWorkbook';
import { extractWorkbookImages, type WorkbookImage } from './workbookImages';
import {
  createProductPhotoThumbnail,
  deleteProductPhoto,
  uploadEmbeddedProductPhoto,
} from '../productPhoto';

type Step = 'upload' | 'map' | 'review' | 'done';

const groupLabels: Record<string, string> = {
  identity: 'Identity',
  identifiers: 'Identifiers',
  descriptions: 'Descriptions',
  application: 'Application & photo',
  sourcing: 'Sourcing',
};

function EmbeddedPhotoThumbnail({ image }: { image: WorkbookImage }) {
  const holderRef = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    let observer: IntersectionObserver | null = null;
    setUrl(null);
    setFailed(false);

    const create = async () => {
      try {
        const preview =
          image.mimeType === 'image/tiff'
            ? await createProductPhotoThumbnail(image.blob)
            : image.blob;
        if (cancelled) return;
        objectUrl = URL.createObjectURL(preview);
        setUrl(objectUrl);
      } catch {
        if (!cancelled) setFailed(true);
      }
    };

    // Decode TIFF thumbnails only when the row scrolls into view; the source
    // images can be several megabytes each.
    if (
      image.mimeType === 'image/tiff' &&
      typeof IntersectionObserver !== 'undefined' &&
      holderRef.current
    ) {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            observer?.disconnect();
            observer = null;
            void create();
          }
        },
        { rootMargin: '150px' },
      );
      observer.observe(holderRef.current);
    } else {
      void create();
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [image]);

  return (
    <div
      ref={holderRef}
      className="flex h-10 w-10 items-center justify-center overflow-hidden rounded border border-slate-200 bg-slate-50"
    >
      {url ? (
        <img
          src={url}
          alt={`Embedded ${image.fileName}`}
          className="h-full w-full object-cover"
        />
      ) : failed ? (
        <ImageIcon className="h-3.5 w-3.5 text-slate-300" />
      ) : (
        <span className="text-[13px] text-slate-500">…</span>
      )}
    </div>
  );
}

export function ImportProductsModal({
  open,
  onClose,
  identifierTypes,
  existingProducts,
}: {
  open: boolean;
  onClose: () => void;
  identifierTypes: IdentifierType[];
  existingProducts: ProductRecord[];
}) {
  const { db, refresh } = useAppData();
  const toast = useToast();

  const fields = useMemo(() => buildImportFields(identifierTypes), [identifierTypes]);

  const [step, setStep] = useState<Step>('upload');
  const [fileName, setFileName] = useState('');
  const [sheets, setSheets] = useState<ParsedSheet[]>([]);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [mapping, setMapping] = useState<Record<string, number | null>>(() =>
    emptyMapping(fields),
  );
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [imageWarnings, setImageWarnings] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    imported: number;
    skipped: number;
    photos: number;
    photoFailures: string[];
  } | null>(null);

  const sheet = sheets[sheetIndex];

  const reset = () => {
    setStep('upload');
    setFileName('');
    setSheets([]);
    setSheetIndex(0);
    setMapping(emptyMapping(fields));
    setPreview(null);
    setError(null);
    setImageWarnings([]);
    setResult(null);
    setBusy(false);
  };

  const close = () => {
    reset();
    onClose();
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const parsed = await parseWorkbook(file);
      if (parsed.length === 0) {
        throw new Error('No sheet with a readable header row was found in this workbook.');
      }

      let imagesBySheet = new Map<string, ParsedSheet['images']>();
      let warnings: string[] = [];
      try {
        const extracted = await extractWorkbookImages(file);
        imagesBySheet = extracted.bySheet;
        warnings = extracted.warnings;
      } catch (imageError) {
        warnings = [
          `Embedded images could not be read: ${
            imageError instanceof Error ? imageError.message : String(imageError)
          }`,
        ];
      }

      const withImages = parsed.map((sheet) => ({
        ...sheet,
        images: imagesBySheet.get(sheet.name) ?? [],
      }));

      setFileName(file.name);
      setSheets(withImages);
      setSheetIndex(0);
      setMapping(guessMapping(withImages[0].headers, fields));
      setImageWarnings(warnings);
      setPreview(null);
      setStep('map');
    } catch (parseError) {
      setError(parseError instanceof Error ? parseError.message : String(parseError));
    } finally {
      setBusy(false);
    }
  };

  const switchSheet = (index: number) => {
    const next = sheets[index];
    setSheetIndex(index);
    setMapping(next ? guessMapping(next.headers, fields) : emptyMapping(fields));
    setPreview(null);
  };

  const requiredUnmapped = fields.filter(
    (field) => field.required && (mapping[field.key] === null || mapping[field.key] === undefined),
  );

  const review = () => {
    if (!sheet) return;
    setError(null);
    const built = buildImportPreview(sheet.rows, {
      fields,
      mapping,
      existingProducts,
      images: sheet.images,
    });
    setPreview(built);
    setStep('review');
  };

  const confirmImport = async () => {
    if (!preview) return;
    const ready = preview.rows.filter((row) => row.status === 'ready');
    if (ready.length === 0) {
      setError('There are no valid rows to import.');
      return;
    }

    setBusy(true);
    setError(null);

    const inputs = ready.map((row) => ({ ...row.input }));
    const uploadedPhotos: string[] = [];
    const photoFailures: string[] = [];

    try {
      for (let index = 0; index < ready.length; index += 1) {
        const row = ready[index];
        const photos = row.embeddedPhoto
          ? [row.embeddedPhoto, ...row.additionalPhotos]
          : row.additionalPhotos;
        if (photos.length === 0) continue;

        const uploaded: string[] = [];
        for (const photo of photos) {
          try {
            uploaded.push(await uploadEmbeddedProductPhoto(photo.blob));
          } catch (photoError) {
            photoFailures.push(`Row ${row.sourceRow}: ${errorMessage(photoError)}`);
          }
        }
        if (uploaded.length === 0) continue;

        uploadedPhotos.push(...uploaded);
        const existingUrl =
          row.input.photoUrl && /^https?:\/\//i.test(row.input.photoUrl)
            ? row.input.photoUrl
            : null;
        const images = existingUrl
          ? [
              { url: existingUrl, isMaster: true },
              ...uploaded.map((url) => ({ url, isMaster: false })),
            ]
          : uploaded.map((url, photoIndex) => ({ url, isMaster: photoIndex === 0 }));

        inputs[index] = {
          ...inputs[index],
          photoUrl: images[0].url,
          images,
        };
      }

      let imported: ProductRecord[] = [];
      try {
        imported = await db.importProducts(inputs);
      } catch (importError) {
        await Promise.all(uploadedPhotos.map((url) => deleteProductPhoto(url)));
        throw importError;
      }

      setResult({
        imported: imported.length,
        skipped: preview.blockedCount,
        photos: uploadedPhotos.length,
        photoFailures,
      });
      setStep('done');
      refresh();
      toast.success(
        'Products imported',
        `${imported.length} product${imported.length === 1 ? '' : 's'} added; ${preview.blockedCount} skipped${
          uploadedPhotos.length > 0
            ? `; ${uploadedPhotos.length} photo${uploadedPhotos.length === 1 ? '' : 's'} attached`
            : ''
        }.`,
      );
    } catch (importError) {
      setError(errorMessage(importError));
    } finally {
      setBusy(false);
    }
  };

  const renderRowIssues = (row: ImportPreviewRow) => (
    <div className="space-y-1">
      {row.errors.length > 0 ? (
        <ul className="list-disc space-y-0.5 pl-4 text-[13px] text-rose-700">
          {row.errors.map((message, index) => (
            <li key={index}>{message}</li>
          ))}
        </ul>
      ) : null}
      {row.warnings.length > 0 ? (
        <ul className="list-disc space-y-0.5 pl-4 text-[13px] text-amber-700">
          {row.warnings.map((message, index) => (
            <li key={index}>{message}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );

  return (
    <Modal
      open={open}
      onClose={close}
      title="Import products from Excel"
      description="Upload a workbook, map its columns, review every row, then confirm. Nothing is written until you confirm."
      size="xl"
      footer={
        step === 'upload' ? (
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
        ) : step === 'map' ? (
          <>
            <Button variant="secondary" onClick={() => setStep('upload')} disabled={busy}>
              Back
            </Button>
            <Button
              variant="primary"
              onClick={review}
              disabled={requiredUnmapped.length > 0 || !sheet}
            >
              Review {sheet?.rows.length ?? 0} rows
            </Button>
          </>
        ) : step === 'review' ? (
          <>
            <Button variant="secondary" onClick={() => setStep('map')} disabled={busy}>
              Back to mapping
            </Button>
            <Button
              variant="primary"
              onClick={confirmImport}
              loading={busy}
              disabled={!preview || preview.readyCount === 0}
            >
              Import {preview?.readyCount ?? 0} products
            </Button>
          </>
        ) : (
          <Button variant="primary" onClick={close}>
            Close
          </Button>
        )
      }
    >
      {error ? (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] leading-relaxed text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {step === 'upload' ? (
        <div className="space-y-4">
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center transition-colors hover:border-accent-400 hover:bg-accent-50/40">
            <FileSpreadsheet className="h-8 w-8 text-slate-500" />
            <p className="mt-3 text-[13px] font-medium text-slate-800">
              Choose an .xlsx workbook
            </p>
            <p className="mt-1 text-[13px] text-slate-500">
              The first row with two or more headings is treated as the header row. Column
              positions are not assumed.
            </p>
            <input
              type="file"
              accept=".xlsx"
              className="sr-only"
              onChange={(event) => void handleFile(event.target.files?.[0])}
            />
            <span className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg border border-ink-900 bg-ink-900 px-3.5 text-[13px] font-medium text-white">
              <Upload className="h-3.5 w-3.5" />
              {busy ? 'Reading workbook…' : 'Select file'}
            </span>
          </label>
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] leading-relaxed text-amber-800">
            <p className="font-semibold">What is and is not imported</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              <li>All identifier columns are imported as their own identifier types.</li>
              <li>Existing product codes and identifiers are blocked, never overwritten.</li>
              <li>Units, vendor names and descriptions are preserved exactly as supplied.</li>
              <li>
                Embedded JPG, PNG and TIFF images are matched to their worksheet row. The first
                image becomes the master; further images on that row are kept as additional
                pictures. Ambiguous rows are flagged instead of guessed.
              </li>
              <li>A PHOTO URL in the row takes precedence over an embedded image.</li>
              <li>Older .xls files must be saved as .xlsx first.</li>
            </ul>
          </div>
        </div>
      ) : null}

      {step === 'map' && sheet ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[13px] font-medium text-slate-800">{fileName}</p>
              <p className="text-[13px] text-slate-500">
                Header row {sheet.headerRow} · {sheet.rows.length} data rows · {sheet.headers.length}{' '}
                columns · {sheet.images.length} embedded image
                {sheet.images.length === 1 ? '' : 's'}
              </p>
            </div>
            {sheets.length > 1 ? (
              <label className="text-[13px] text-slate-600">
                <span className="mr-1.5">Sheet</span>
                <Select
                  value={sheetIndex}
                  onChange={(event) => switchSheet(Number(event.target.value))}
                  className="inline-block w-[180px]"
                  aria-label="Worksheet"
                >
                  {sheets.map((option, index) => (
                    <option key={option.name} value={index}>
                      {option.name}
                    </option>
                  ))}
                </Select>
              </label>
            ) : null}
          </div>

          {requiredUnmapped.length > 0 ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-800">
              Map the required fields before reviewing: {requiredUnmapped.map((field) => field.label).join(', ')}.
            </p>
          ) : null}

          {sheet.images.length > 0 ? (
            <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[13px] leading-relaxed text-sky-800">
              {sheet.images.length} embedded image
              {sheet.images.length === 1 ? '' : 's'} found. Images are matched by their anchored row;
              the PHOTO URL column is preferred when it contains a link.
            </p>
          ) : null}

          {imageWarnings.length > 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] leading-relaxed text-amber-800">
              <p className="font-semibold">Embedded image warnings</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {imageWarnings.map((warning, index) => (
                  <li key={index}>{warning}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="rounded-lg border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
              <p className="text-[13px] font-semibold text-slate-500">
                Spreadsheet preview
              </p>
              <span className="text-[13px] text-slate-500">First 5 rows</span>
            </div>
            <div className="max-h-[240px] overflow-auto">
              <table className="min-w-full text-left text-[13px]">
                <thead className="sticky top-0 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="whitespace-nowrap px-2 py-1.5 font-medium">Row</th>
                    {sheet.headers.map((header, index) => (
                      <th key={index} className="whitespace-nowrap px-2 py-1.5 font-medium">
                        {columnLetter(index)} · {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sheet.rows.slice(0, 5).map((row) => (
                    <tr key={row.sourceRow}>
                      <td className="whitespace-nowrap px-2 py-1.5 text-slate-500">
                        {row.sourceRow}
                      </td>
                      {sheet.headers.map((_, index) => (
                        <td
                          key={index}
                          className="max-w-[220px] truncate px-2 py-1.5 text-slate-700"
                          title={row.cells[index] ?? ''}
                        >
                          {row.cells[index] || '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-5">
            {(['identity', 'identifiers', 'descriptions', 'application', 'sourcing'] as const).map(
              (group) => {
                const groupFields = fields.filter((field) => field.group === group);
                if (groupFields.length === 0) return null;
                return (
                  <section key={group}>
                    <h3 className="mb-2 text-[13px] font-semibold text-slate-500">
                      {groupLabels[group]}
                    </h3>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {groupFields.map((field) => (
                        <label key={field.key} className="block">
                          <span className="mb-1 flex items-center gap-1 text-[13px] font-medium text-slate-700">
                            {field.label}
                            {field.required ? <span className="text-rose-500">*</span> : null}
                          </span>
                          <Select
                            value={mapping[field.key] ?? ''}
                            aria-label={`Map ${field.label}`}
                            onChange={(event) =>
                              setMapping((current) => ({
                                ...current,
                                [field.key]:
                                  event.target.value === '' ? null : Number(event.target.value),
                              }))
                            }
                          >
                            <option value="">— Not mapped —</option>
                            {sheet.headers.map((header, index) => (
                              <option key={index} value={index}>
                                {columnLetter(index)} · {header}
                              </option>
                            ))}
                          </Select>
                          {field.hint ? (
                            <span className="mt-1 block text-[13px] leading-snug text-slate-500">
                              {field.hint}
                            </span>
                          ) : null}
                        </label>
                      ))}
                    </div>
                  </section>
                );
              },
            )}
          </div>
        </div>
      ) : null}

      {step === 'review' && preview ? (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
              <p className="text-[13px] text-emerald-700">Ready</p>
              <p className="text-[20px] font-semibold text-emerald-800">{preview.readyCount}</p>
            </div>
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2">
              <p className="text-[13px] text-rose-700">Skipped</p>
              <p className="text-[20px] font-semibold text-rose-800">{preview.blockedCount}</p>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
              <p className="text-[13px] text-amber-700">Warnings</p>
              <p className="text-[20px] font-semibold text-amber-800">{preview.warningCount}</p>
            </div>
          </div>

          <p className="text-[13px] leading-relaxed text-slate-600">
            Ready rows will be inserted together. If any one row conflicts at the database level,
            the whole import is rolled back and nothing is saved. Existing products are never
            overwritten.
            {preview.photoCount > 0
              ? ` ${preview.photoCount} embedded photo${
                  preview.photoCount === 1 ? '' : 's'
                } will be uploaded when you confirm.`
              : ''}
          </p>

          <div className="max-h-[460px] overflow-auto rounded-lg border border-slate-200">
            <table className="min-w-full text-left text-[13px]">
              <thead className="sticky top-0 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-2 py-1.5 font-medium">Row</th>
                  <th className="px-2 py-1.5 font-medium">Code</th>
                  <th className="px-2 py-1.5 font-medium">Description</th>
                  <th className="px-2 py-1.5 font-medium">Unit</th>
                  <th className="px-2 py-1.5 font-medium">Photo</th>
                  <th className="px-2 py-1.5 font-medium">Status</th>
                  <th className="px-2 py-1.5 font-medium">Issues</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 align-top">
                {preview.rows.map((row) => (
                  <tr
                    key={row.sourceRow}
                    className={cn(row.status === 'blocked' && 'bg-rose-50/40')}
                  >
                    <td className="px-2 py-2 text-slate-500">{row.sourceRow}</td>
                    <td className="px-2 py-2 font-mono text-[13px] text-slate-800">
                      {row.input.code || '—'}
                    </td>
                    <td className="max-w-[260px] px-2 py-2 text-slate-700">
                      <span className="line-clamp-2">{row.input.descriptionEnglish || '—'}</span>
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap text-slate-600">
                      {row.input.unit || '—'}
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      {row.embeddedPhoto ? (
                        <EmbeddedPhotoThumbnail image={row.embeddedPhoto} />
                      ) : row.input.photoUrl ? (
                        <span className="text-[13px] text-slate-500">URL</span>
                      ) : (
                        <span className="text-[13px] text-slate-500">—</span>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      {row.status === 'ready' ? (
                        <Badge tone="success">Ready</Badge>
                      ) : (
                        <Badge tone="danger">Skipped</Badge>
                      )}
                    </td>
                    <td className="min-w-[260px] px-2 py-2">{renderRowIssues(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {step === 'done' && result ? (
        <div className="flex flex-col items-center py-6 text-center">
          <CheckCircle2 className="h-10 w-10 text-emerald-600" />
          <p className="mt-3 text-[15px] font-semibold text-slate-900">Import complete</p>
          <p className="mt-1 text-[13px] text-slate-500">
            {result.imported} product{result.imported === 1 ? '' : 's'} imported ·{' '}
            {result.skipped} skipped · {result.photos} photo
            {result.photos === 1 ? '' : 's'} attached
          </p>
          <p className="mt-3 max-w-md text-[13px] leading-relaxed text-slate-500">
            Skipped rows were not changed. Open the products table to fix identifiers or codes and
            import them again.
          </p>
          {result.photoFailures.length > 0 ? (
            <div className="mt-4 w-full rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-left text-[13px] leading-relaxed text-amber-800">
              <p className="font-semibold">
                {result.photoFailures.length} embedded photo
                {result.photoFailures.length === 1 ? '' : 's'} could not be attached
              </p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {result.photoFailures.slice(0, 5).map((failure, index) => (
                  <li key={index}>{failure}</li>
                ))}
              </ul>
              {result.photoFailures.length > 5 ? (
                <p className="mt-1">…and {result.photoFailures.length - 5} more.</p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}

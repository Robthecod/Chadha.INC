/** Saves a generated file without leaving the page. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Give the browser a moment to start the download before revoking.
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function safeFileName(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
}

export interface ExportColumn {
  header: string;
  width?: number;
  align?: 'left' | 'right' | 'center';
}

export type ExportRow = (string | number | null | undefined)[];

export interface ExportSpec {
  title: string;
  /** When true and photos exist, the image is placed in the photo column. */
  includePhotos?: boolean;
  /** Which column shows the photo. */
  photoColumn?: number;
  /** One photo URL per row, in row order. */
  rowPhotos?: (string | null | undefined)[];
  subtitle?: string;
  /** Letterhead lines: company name, address, GSTIN, contact. */
  letterhead?: string[];
  /** Label / value pairs shown above the table. */
  meta?: [string, string][];
  columns: ExportColumn[];
  rows: ExportRow[];
  footer?: string[];
  fileName: string;
}

import type { IdentifierType, ProductInput, ProductRecord } from '@/types/domain';
import type { WorkbookImage } from './workbookImages';
import { productSchema } from '@/lib/validation';
import { normalizeCode } from '@/lib/errors';

export type ImportFieldGroup =
  | 'identity'
  | 'identifiers'
  | 'descriptions'
  | 'application'
  | 'sourcing';

export interface ImportField {
  key: string;
  label: string;
  group: ImportFieldGroup;
  required?: boolean;
  identifierTypeKey?: string;
  hint?: string;
}

/** Fields are generated from the database identifier types, never hardcoded. */
export function buildImportFields(types: IdentifierType[]): ImportField[] {
  const identifiers: ImportField[] = types.map((type) => ({
    key: `identifier:${type.key}`,
    label: type.label,
    group: 'identifiers',
    identifierTypeKey: type.key,
  }));

  return [
    {
      key: 'code',
      label: 'HERO CODE / internal code',
      group: 'identity',
      required: true,
      hint: 'Used as the ERP product code. Required and must be unique.',
    },
    ...identifiers,
    {
      key: 'descriptionEnglish',
      label: 'DESCRIPTION ENGLISH',
      group: 'descriptions',
      required: true,
    },
    { key: 'descriptionSpanish', label: 'DESCRIPTION SPANISH', group: 'descriptions' },
    { key: 'descriptionFrench', label: 'DESCRIPTION FRENCH', group: 'descriptions' },
    { key: 'applicationBrand', label: 'APPLICATION BRAND', group: 'application' },
    { key: 'applicationModel', label: 'APPLICATION MODEL', group: 'application' },
    { key: 'remarks', label: 'REMARKS', group: 'application' },
    {
      key: 'photoUrl',
      label: 'PHOTO URL',
      group: 'application',
      hint: 'A URL is used when present; otherwise the embedded image anchored to this row is imported.',
    },
    { key: 'unit', label: 'UNIT', group: 'sourcing', required: true },
    { key: 'brand', label: 'BRAND', group: 'sourcing' },
    { key: 'vendor', label: 'VENDOR', group: 'sourcing' },
    {
      key: 'lowStockThreshold',
      label: 'LOW STOCK THRESHOLD',
      group: 'sourcing',
      hint: 'Optional. Blank defaults to 0, which disables the low-stock alert.',
    },
  ];
}

export function emptyMapping(fields: ImportField[]): Record<string, number | null> {
  return Object.fromEntries(fields.map((field) => [field.key, null]));
}

const synonyms: Record<string, string[]> = {
  code: ['herocode', 'internalcode', 'productcode', 'code', 'itemcode'],
  descriptionEnglish: [
    'descriptonenglish',
    'descriptionenglish',
    'descenglish',
    'englishdescription',
  ],
  descriptionSpanish: ['descriptionspanish', 'spanishdescription'],
  descriptionFrench: ['descriptionfrench', 'frenchdescription'],
  applicationBrand: ['applicationbrand', 'brandapplication'],
  applicationModel: ['applicationmodel', 'modelapplication'],
  remarks: ['remarks', 'remark', 'notes'],
  photoUrl: ['photo', 'photourl', 'image', 'imageurl', 'picture'],
  unit: ['unit', 'uom', 'unitofmeasure'],
  brand: ['brand'],
  vendor: ['vendor', 'vendorname'],
  lowStockThreshold: ['lowstockthreshold', 'reorderlevel', 'minstock'],
};

const normalizeHeader = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Suggests a mapping from headers. Every suggestion remains editable. */
export function guessMapping(
  headers: string[],
  fields: ImportField[],
): Record<string, number | null> {
  const mapping = emptyMapping(fields);
  const normalized = headers.map(normalizeHeader);
  const used = new Set<number>();

  const candidatesFor = (field: ImportField): string[] => {
    if (field.identifierTypeKey) {
      const type = field.label;
      return [normalizeHeader(type), ...synonyms[field.key] ?? []];
    }
    return synonyms[field.key] ?? [];
  };

  fields.forEach((field) => {
    const candidates = candidatesFor(field);
    let index = normalized.findIndex(
      (header, column) => !used.has(column) && candidates.includes(header),
    );

    if (index < 0) {
      // Fall back to a conservative contains match, e.g. "HERO BARCODE NUMBER"
      // for the BARCODE NUMBER identifier.
      index = normalized.findIndex(
        (header, column) =>
          !used.has(column) &&
          header.length > 0 &&
          candidates.some((candidate) => candidate.length > 3 && header.includes(candidate)),
      );
    }

    if (index >= 0) {
      mapping[field.key] = index;
      used.add(index);
    }
  });

  return mapping;
}

export function columnLetter(index: number): string {
  let value = index + 1;
  let letters = '';
  while (value > 0) {
    const remainder = (value - 1) % 26;
    letters = String.fromCharCode(65 + remainder) + letters;
    value = Math.floor((value - 1) / 26);
  }
  return letters;
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim();
}

export interface ImportPreviewRow {
  sourceRow: number;
  input: ProductInput;
  embeddedPhoto: WorkbookImage | null;
  /** Further images on the same row, kept as additional product pictures. */
  additionalPhotos: WorkbookImage[];
  errors: string[];
  warnings: string[];
  status: 'ready' | 'blocked';
}

export interface ImportPreview {
  rows: ImportPreviewRow[];
  readyCount: number;
  blockedCount: number;
  warningCount: number;
  photoCount: number;
}

export interface ImportSourceRow {
  sourceRow: number;
  cells: string[];
}

export interface ImportOptions {
  fields: ImportField[];
  mapping: Record<string, number | null>;
  existingProducts: ProductRecord[];
  images?: WorkbookImage[];
}

/**
 * Builds validated products from mapped rows. Nothing is written here. Rows
 * with errors are blocked; similar descriptions are warnings only and are
 * never merged automatically.
 */
export function buildImportPreview(
  rows: ImportSourceRow[],
  options: ImportOptions,
): ImportPreview {
  const { fields, mapping, existingProducts } = options;

  const existingCodes = new Map<string, string>();
  const existingIdentifiers = new Map<string, string>();
  const existingDescriptions = new Map<string, string>();

  existingProducts.forEach((product) => {
    existingCodes.set(normalizeCode(product.code), product.code);
    existingDescriptions.set(normalizeCode(product.descriptionEnglish), product.code);
    product.identifiers.forEach((identifier) => {
      existingIdentifiers.set(
        `${identifier.typeKey}:${normalizeCode(identifier.value)}`,
        product.code,
      );
    });
  });

  const seenCodes = new Map<string, number>();
  const seenIdentifiers = new Map<string, { row: number; code: string }>();

  const previewRows: ImportPreviewRow[] = rows.map((row) => {
    const sourceRow = row.sourceRow;
    const cells = row.cells;
    const errors: string[] = [];
    const warnings: string[] = [];

    const read = (key: string): string => {
      const column = mapping[key];
      if (column === null || column === undefined) return '';
      return cellText(cells[column]);
    };

    const code = read('code').toUpperCase();
    const descriptionEnglish = read('descriptionEnglish');
    const unit = read('unit');
    const vendor = read('vendor');
    const identifierRows = fields
      .filter((field) => field.identifierTypeKey)
      .map((field) => ({
        typeKey: field.identifierTypeKey as string,
        value: read(field.key),
      }))
      .filter((identifier) => identifier.value.length > 0);

    const photoColumn = mapping.photoUrl;
    const rowImages = (options.images ?? []).filter((image) => image.sourceRow === sourceRow);
    let embeddedPhoto: WorkbookImage | null = null;
    let additionalPhotos: WorkbookImage[] = [];

    if (rowImages.length > 0) {
      if (photoColumn === null || photoColumn === undefined) {
        if (rowImages.length === 1) {
          embeddedPhoto = rowImages[0];
        } else {
          // The association cannot be determined, so nothing is guessed.
          warnings.push(
            `Row has ${rowImages.length} embedded images but no PHOTO column is mapped. None were attached; map the column or add them on the product after import.`,
          );
        }
      } else {
        const inColumn = rowImages.filter((image) => image.column === photoColumn);
        const elsewhere = rowImages.filter((image) => image.column !== photoColumn);

        if (inColumn.length === 0) {
          warnings.push(
            `Row has ${rowImages.length} embedded image(s), but none sit in the mapped PHOTO column. None were attached; review this row after import.`,
          );
        } else {
          embeddedPhoto = inColumn[0];
          additionalPhotos = [...inColumn.slice(1), ...elsewhere];
          if (additionalPhotos.length > 0) {
            warnings.push(
              `${additionalPhotos.length} extra image${
                additionalPhotos.length === 1 ? '' : 's'
              } kept as additional product pictures.`,
            );
          }
        }
      }
    }

    let photoUrl = read('photoUrl');
    if (photoUrl && !/^https?:\/\//i.test(photoUrl) && !photoUrl.startsWith('data:image/')) {
      if (embeddedPhoto) {
        warnings.push('PHOTO text is not a URL; using the embedded image on this row.');
      } else {
        warnings.push('PHOTO is not a URL and no embedded image is anchored to this row.');
      }
      photoUrl = '';
    }

    const thresholdRaw = read('lowStockThreshold');
    const lowStockThreshold = thresholdRaw === '' ? 0 : Number(thresholdRaw);

    const input: ProductInput = {
      code,
      descriptionEnglish,
      descriptionSpanish: read('descriptionSpanish') || null,
      descriptionFrench: read('descriptionFrench') || null,
      applicationBrand: read('applicationBrand') || null,
      applicationModel: read('applicationModel') || null,
      remarks: read('remarks') || null,
      photoUrl: photoUrl || null,
      unit,
      brand: read('brand') || null,
      vendor: vendor || null,
      lowStockThreshold,
      identifiers: identifierRows,
      suppliers: [],
    };

    if (!code && !descriptionEnglish && identifierRows.length === 0) {
      errors.push('Row is empty.');
    } else {
      const parsed = productSchema.safeParse(input);
      if (!parsed.success) {
        parsed.error.issues.forEach((issue) => {
          const field = issue.path.join('.');
          errors.push(field ? `${field}: ${issue.message}` : issue.message);
        });
      }

      if (code) {
        const normalized = normalizeCode(code);
        const existing = existingCodes.get(normalized);
        if (existing) {
          errors.push(`Product code ${existing} already exists. It will not be overwritten.`);
        }
        const firstRow = seenCodes.get(normalized);
        if (firstRow !== undefined) {
          errors.push(`Product code ${code} is repeated in this file (row ${firstRow}).`);
        } else {
          seenCodes.set(normalized, sourceRow);
        }
      }

      identifierRows.forEach((identifier) => {
        const normalized = normalizeCode(identifier.value);
        if (!normalized) return;
        const key = `${identifier.typeKey}:${normalized}`;
        const existing = existingIdentifiers.get(key);
        if (existing) {
          errors.push(
            `Identifier ${identifier.value} is already assigned to product ${existing}.`,
          );
        }
        const seen = seenIdentifiers.get(key);
        if (seen && seen.code !== code) {
          errors.push(
            `Identifier ${identifier.value} is also used by row ${seen.row} (${seen.code}).`,
          );
        } else if (!seen) {
          seenIdentifiers.set(key, { row: sourceRow, code });
        }
      });

      if (descriptionEnglish) {
        const normalizedDescription = normalizeCode(descriptionEnglish);
        const existingDescription = existingDescriptions.get(normalizedDescription);
        if (existingDescription && existingDescription !== code) {
          warnings.push(
            `Description matches product ${existingDescription}. Review for a possible duplicate; it will still be imported separately.`,
          );
        }
      }

      if (!vendor) {
        warnings.push('VENDOR is empty.');
      }
    }

    return {
      sourceRow,
      input,
      embeddedPhoto,
      additionalPhotos,
      errors,
      warnings,
      status: errors.length > 0 ? 'blocked' : 'ready',
    };
  });

  return {
    rows: previewRows,
    readyCount: previewRows.filter((row) => row.status === 'ready').length,
    blockedCount: previewRows.filter((row) => row.status === 'blocked').length,
    warningCount: previewRows.reduce((sum, row) => sum + row.warnings.length, 0),
    photoCount: previewRows
      .filter((row) => row.status === 'ready')
      .reduce(
        (sum, row) => sum + (row.embeddedPhoto ? 1 : 0) + row.additionalPhotos.length,
        0,
      ),
  };
}

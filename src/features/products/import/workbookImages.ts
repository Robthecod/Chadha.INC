import { strFromU8, unzipSync } from 'fflate';

const RELATIONSHIP_NS =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const IMAGE_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
};

export interface WorkbookImage {
  sheetName: string;
  /** One-based worksheet row where the image is anchored. */
  sourceRow: number;
  /** Zero-based worksheet column where the image is anchored. */
  column: number;
  fileName: string;
  mimeType: string;
  blob: Blob;
}

export interface ExtractedWorkbookImages {
  bySheet: Map<string, WorkbookImage[]>;
  warnings: string[];
  total: number;
}

type ZipEntries = Record<string, Uint8Array>;

function parseXml(entry: Uint8Array | undefined): Document | null {
  if (!entry) return null;
  const document = new DOMParser().parseFromString(strFromU8(entry), 'application/xml');
  return document.getElementsByTagName('parsererror').length > 0 ? null : document;
}

function elements(document: Document, localName: string): Element[] {
  return Array.from(document.getElementsByTagNameNS('*', localName));
}

function attribute(element: Element, localName: string): string {
  const direct =
    element.getAttribute(`r:${localName}`) ??
    element.getAttributeNS(RELATIONSHIP_NS, localName) ??
    element.getAttribute(localName);
  if (direct) return direct;

  const match = Array.from(element.attributes).find((item) => item.localName === localName);
  return match?.value ?? '';
}

function resolvePath(baseFile: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1).replace(/\\/g, '/');

  const baseParts = baseFile.split('/').slice(0, -1);
  const parts = target.replace(/\\/g, '/').split('/');

  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') baseParts.pop();
    else baseParts.push(part);
  }

  return baseParts.join('/');
}

function relationshipsPath(file: string): string {
  const separator = file.lastIndexOf('/');
  const folder = separator >= 0 ? file.slice(0, separator) : '';
  const name = separator >= 0 ? file.slice(separator + 1) : file;
  return `${folder ? `${folder}/` : ''}_rels/${name}.rels`;
}

function readRelationships(
  entries: ZipEntries,
  baseFile: string,
): Map<string, string> {
  const document = parseXml(entries[relationshipsPath(baseFile)]);
  const relationships = new Map<string, string>();
  if (!document) return relationships;

  elements(document, 'Relationship').forEach((relationship) => {
    const id = relationship.getAttribute('Id');
    const target = relationship.getAttribute('Target');
    if (!id || !target) return;
    relationships.set(id, resolvePath(baseFile, target));
  });

  return relationships;
}

function extension(file: string): string {
  return file.slice(file.lastIndexOf('.') + 1).toLowerCase();
}

/**
 * Reads the images embedded in an .xlsx workbook and maps each one to the
 * worksheet row where it is anchored. This intentionally ignores floating
 * images that are not attached to a cell, because they cannot be matched to a
 * product row.
 */
export async function extractWorkbookImages(file: File): Promise<ExtractedWorkbookImages> {
  const warnings: string[] = [];
  const bySheet = new Map<string, WorkbookImage[]>();

  let entries: ZipEntries;
  try {
    entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
  } catch {
    return {
      bySheet,
      warnings: ['The workbook could not be opened for embedded images.'],
      total: 0,
    };
  }

  const workbook = parseXml(entries['xl/workbook.xml']);
  if (!workbook) {
    return {
      bySheet,
      warnings: ['The workbook structure could not be read for embedded images.'],
      total: 0,
    };
  }

  const workbookRelationships = readRelationships(entries, 'xl/workbook.xml');
  let total = 0;

  elements(workbook, 'sheet').forEach((sheetElement) => {
    const sheetName = sheetElement.getAttribute('name') ?? '';
    const sheetPath = workbookRelationships.get(attribute(sheetElement, 'id'));
    if (!sheetName || !sheetPath) return;

    const sheet = parseXml(entries[sheetPath]);
    if (!sheet) return;

    const sheetRelationships = readRelationships(entries, sheetPath);
    const images: WorkbookImage[] = [];

    elements(sheet, 'drawing').forEach((drawingElement) => {
      const drawingPath = sheetRelationships.get(attribute(drawingElement, 'id'));
      if (!drawingPath) return;

      const drawing = parseXml(entries[drawingPath]);
      if (!drawing) return;

      const drawingRelationships = readRelationships(entries, drawingPath);
      const anchors = [...elements(drawing, 'twoCellAnchor'), ...elements(drawing, 'oneCellAnchor')];

      anchors.forEach((anchor) => {
        const from = elements(anchor.ownerDocument, 'from').find((item) =>
          anchor.contains(item),
        );
        const rowElement = from ? elements(anchor.ownerDocument, 'row').find((item) => from.contains(item)) : null;
        const columnElement = from
          ? elements(anchor.ownerDocument, 'col').find((item) => from.contains(item))
          : null;
        const blip = elements(anchor.ownerDocument, 'blip').find((item) => anchor.contains(item));
        if (!rowElement || !blip) return;

        const row = Number.parseInt(rowElement.textContent ?? '', 10);
        if (!Number.isFinite(row) || row < 1) return;

        const mediaPath = drawingRelationships.get(attribute(blip, 'embed'));
        const bytes = mediaPath ? entries[mediaPath] : undefined;
        if (!mediaPath || !bytes) return;

        const fileExtension = extension(mediaPath);
        const mimeType = IMAGE_TYPES[fileExtension];
        const fileName = mediaPath.slice(mediaPath.lastIndexOf('/') + 1);

        if (!mimeType) {
          warnings.push(
            `Embedded image ${fileName} on ${sheetName} row ${row + 1} uses an unsupported format.`,
          );
          return;
        }

        images.push({
          sheetName,
          sourceRow: row + 1,
          column: Number.parseInt(columnElement?.textContent ?? '0', 10) || 0,
          fileName,
          mimeType,
          blob: new Blob([Uint8Array.from(bytes).buffer], { type: mimeType }),
        });
        total += 1;
      });
    });

    if (images.length > 0) {
      bySheet.set(
        sheetName,
        images.sort((left, right) => left.sourceRow - right.sourceRow),
      );
    }
  });

  return { bySheet, warnings, total };
}

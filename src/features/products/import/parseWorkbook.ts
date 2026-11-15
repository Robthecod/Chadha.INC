import readXlsxFile from 'read-excel-file/browser';
import type { ImportSourceRow } from './importModel';
import type { WorkbookImage } from './workbookImages';

export interface ParsedSheet {
  name: string;
  headers: string[];
  headerRow: number;
  rows: ImportSourceRow[];
  totalRows: number;
  images: WorkbookImage[];
}

const cellText = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim();
};

/**
 * Reads an .xlsx workbook in the browser. Older binary .xls files are not
 * supported by this parser and are rejected with an actionable message rather
 * than being silently misread.
 */
export async function parseWorkbook(file: File): Promise<ParsedSheet[]> {
  if (!/\.xlsx$/i.test(file.name)) {
    throw new Error(
      'Only .xlsx workbooks can be read in the browser. Open an .xls file in Excel and save it as .xlsx, then try again.',
    );
  }

  const sheets = await readXlsxFile(file, { trim: true });

  return sheets
    .map(({ sheet, data }) => {
      const indexed = data
        .map((row, index) => ({
          sourceRow: index + 1,
          cells: row.map(cellText),
        }))
        .filter((row) => row.cells.some((cell) => cell.length > 0));

      const header = indexed.find(
        (row) => row.cells.filter((cell) => cell.length > 0).length >= 2,
      );

      if (!header) {
        return {
          name: sheet,
          headers: [],
          headerRow: 1,
          rows: [],
          totalRows: 0,
          images: [],
        };
      }

      const headers = header.cells.map((cell, index) => cell || `Column ${index + 1}`);
      const rows = indexed.filter((row) => row.sourceRow > header.sourceRow);

      return {
        name: sheet,
        headers,
        headerRow: header.sourceRow,
        rows,
        totalRows: indexed.length,
        images: [],
      };
    })
    .filter((sheet) => sheet.headers.length > 0);
}

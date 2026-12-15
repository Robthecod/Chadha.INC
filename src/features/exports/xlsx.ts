import { downloadBlob, type ExportSpec } from './download';
import { loadRowImages } from './images';

/** A real workbook: headings, column widths, numbers kept as numbers. */
export async function exportSpecToXlsx(spec: ExportSpec): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Chadha INC ERP';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(spec.title.slice(0, 30) || 'Export', {
    views: [{ state: 'frozen', ySplit: (spec.letterhead?.length ?? 0) + (spec.meta?.length ?? 0) + 4 }],
  });

  let rowIndex = 1;

  for (const [index, entry] of (spec.letterhead ?? []).entries()) {
    const row = sheet.getRow(rowIndex++);
    row.getCell(1).value = entry;
    row.getCell(1).font = { bold: index === 0, size: index === 0 ? 14 : 10 };
  }

  if (spec.letterhead?.length) rowIndex += 1;

  const titleRow = sheet.getRow(rowIndex++);
  titleRow.getCell(1).value = spec.title;
  titleRow.getCell(1).font = { bold: true, size: 12 };

  if (spec.subtitle) {
    const subtitleRow = sheet.getRow(rowIndex++);
    subtitleRow.getCell(1).value = spec.subtitle;
    subtitleRow.getCell(1).font = { size: 10, color: { argb: 'FF5D625F' } };
  }

  for (const [label, value] of spec.meta ?? []) {
    const row = sheet.getRow(rowIndex++);
    row.getCell(1).value = label;
    row.getCell(1).font = { bold: true, size: 10 };
    row.getCell(2).value = value || '-';
  }

  rowIndex += 1;

  const headerRow = sheet.getRow(rowIndex++);
  spec.columns.forEach((column, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = column.header;
    cell.font = { bold: true, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8ECEA' } };
    cell.alignment = { horizontal: column.align ?? 'left', vertical: 'middle', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFC8CDCA' } },
      bottom: { style: 'thin', color: { argb: 'FFC8CDCA' } },
      left: { style: 'thin', color: { argb: 'FFC8CDCA' } },
      right: { style: 'thin', color: { argb: 'FFC8CDCA' } },
    };
    sheet.getColumn(index + 1).width = column.width ? column.width * 14 : 20;
  });

  const photoRows: { row: number; photo: string | null | undefined }[] = [];

  for (const [rowNumber, row] of spec.rows.entries()) {
    const sheetRow = sheet.getRow(rowIndex++);
    if (spec.includePhotos && spec.photoColumn !== undefined) {
      photoRows.push({ row: rowIndex - 1, photo: spec.rowPhotos?.[rowNumber] });
      sheetRow.height = 46;
    }
    row.forEach((value, index) => {
      const cell = sheetRow.getCell(index + 1);
      cell.value = value ?? '';
      cell.font = { size: 10 };
      cell.alignment = {
        horizontal: spec.columns[index]?.align ?? 'left',
        vertical: 'top',
        wrapText: true,
      };
      cell.border = {
        bottom: { style: 'hair', color: { argb: 'FFDDE1DF' } },
      };
    });
  }

  if (spec.footer?.length) {
    rowIndex += 1;
    for (const entry of spec.footer) {
      sheet.getRow(rowIndex++).getCell(1).value = entry;
    }
  }

  if (photoRows.length > 0 && spec.photoColumn !== undefined) {
    const images = await loadRowImages(photoRows.map((entry) => entry.photo));
    photoRows.forEach((entry, index) => {
      const image = images[index];
      if (!image) return;
      const imageId = workbook.addImage({ base64: image.base64, extension: image.extension });
      // Fit the photo inside a 56 px square and keep its own shape.
      const scale = Math.min(56 / Math.max(1, image.width), 56 / Math.max(1, image.height));
      sheet.addImage(imageId, {
        tl: { col: spec.photoColumn as number, row: entry.row },
        ext: {
          width: Math.max(1, Math.round(image.width * scale)),
          height: Math.max(1, Math.round(image.height * scale)),
        },
        editAs: 'oneCell',
      });
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `${spec.fileName}.xlsx`,
  );
}

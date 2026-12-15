import { downloadBlob, type ExportSpec } from './download';
import { loadRowImages, type ExportImage } from './images';

/** A genuine Word document: editable, with real tables and page setup. */
export async function exportSpecToDocx(spec: ExportSpec): Promise<void> {
  const {
    AlignmentType,
    BorderStyle,
    Document,
    Footer,
    HeadingLevel,
    ImageRun,
    Packer,
    Paragraph,
    Table,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
  } = await import('docx');

  const images =
    spec.includePhotos && spec.photoColumn !== undefined
      ? await loadRowImages(spec.rowPhotos ?? [])
      : [];

  const photoCell = (image: ExportImage) => {
    // Fit the photo inside a 64 px square and keep its own shape.
    const scale = Math.min(64 / Math.max(1, image.width), 64 / Math.max(1, image.height));
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    return new TableCell({
      margins: { top: 60, bottom: 60, left: 80, right: 80 },
      children: [
        new Paragraph({
          children: [
            new ImageRun({
              data: image.base64,
              type: image.extension === 'jpeg' ? 'jpg' : 'png',
              transformation: { width, height },
            }),
          ],
        }),
      ],
    });
  };

  const cell = (text: string, bold = false, shade?: string) =>
    new TableCell({
      shading: shade ? { fill: shade } : undefined,
      margins: { top: 60, bottom: 60, left: 80, right: 80 },
      children: [
        new Paragraph({
          children: [new TextRun({ text, bold, size: 18 })],
        }),
      ],
    });

  const letterhead = (spec.letterhead ?? []).map(
    (entry, index) =>
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({
            text: entry,
            bold: index === 0,
            size: index === 0 ? 30 : 18,
          }),
        ],
      }),
  );

  const metaTable =
    spec.meta && spec.meta.length > 0
      ? [
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: spec.meta.map(
              ([label, value]) =>
                new TableRow({
                  children: [cell(label, true, 'F1F3F2'), cell(value || '-')],
                }),
            ),
          }),
          new Paragraph({ text: '' }),
        ]
      : [];

  const headerRow = new TableRow({
    tableHeader: true,
    children: spec.columns.map((column) => cell(column.header, true, 'E8ECEA')),
  });

  const bodyRows = spec.rows.map((row, rowIndex) => {
    const image = images[rowIndex] ?? null;
    return new TableRow({
      children: row.map((value, index) => {
        if (image && index === spec.photoColumn) return photoCell(image);
        return cell(value === null || value === undefined ? '' : String(value));
      }),
    });
  });

  const table = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 2, color: 'C8CDCA' },
      bottom: { style: BorderStyle.SINGLE, size: 2, color: 'C8CDCA' },
      left: { style: BorderStyle.SINGLE, size: 2, color: 'C8CDCA' },
      right: { style: BorderStyle.SINGLE, size: 2, color: 'C8CDCA' },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: 'DDE1DF' },
      insideVertical: { style: BorderStyle.SINGLE, size: 2, color: 'DDE1DF' },
    },
    rows: [headerRow, ...bodyRows],
  });

  const footer = (spec.footer ?? []).map(
    (entry) =>
      new Paragraph({
        children: [new TextRun({ text: entry, size: 16, color: '5D625F' })],
      }),
  );

  const doc = new Document({
    creator: 'Chadha INC ERP',
    title: spec.title,
    sections: [
      {
        properties: {
          page: { margin: { top: 720, bottom: 720, left: 720, right: 720 } },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `${spec.title} · ${new Date().toLocaleDateString()}`,
                    size: 16,
                    color: '5D625F',
                  }),
                ],
              }),
            ],
          }),
        },
        children: [
          ...letterhead,
          new Paragraph({ text: '', spacing: { after: 120 } }),
          new Paragraph({ text: spec.title, heading: HeadingLevel.HEADING_2 }),
          ...(spec.subtitle ? [new Paragraph({ children: [new TextRun({ text: spec.subtitle, size: 18 })] })] : []),
          new Paragraph({ text: '' }),
          ...metaTable,
          table,
          ...(footer.length ? [new Paragraph({ text: '' }), ...footer] : []),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, `${spec.fileName}.docx`);
}

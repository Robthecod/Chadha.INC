import { downloadBlob, type ExportSpec } from './download';
import { loadRowImages, type ExportImage } from './images';

/** A real A4 PDF built with text and lines, so it looks the same everywhere. */
export async function exportSpecToPdf(spec: ExportSpec): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  let y = margin;

  const line = (text: string, size: number, style: 'normal' | 'bold' = 'normal') => {
    doc.setFont('helvetica', style);
    doc.setFontSize(size);
    const wrapped = doc.splitTextToSize(text, pageWidth - margin * 2) as string[];
    for (const part of wrapped) {
      if (y > pageHeight - margin) {
        doc.addPage();
        y = margin;
      }
      doc.text(part, margin, y);
      y += size * 0.45;
    }
  };

  if (spec.letterhead?.length) {
    line(spec.letterhead[0], 15, 'bold');
    spec.letterhead.slice(1).forEach((entry) => line(entry, 9));
    y += 2;
    doc.setDrawColor(27, 108, 128);
    doc.setLineWidth(0.6);
    doc.line(margin, y, pageWidth - margin, y);
    y += 5;
  }

  line(spec.title, 13, 'bold');
  if (spec.subtitle) line(spec.subtitle, 9);
  y += 1;

  for (const [label, value] of spec.meta ?? []) {
    line(`${label}: ${value || '-'}`, 9);
  }
  y += 2;

  const available = pageWidth - margin * 2;
  const weights = spec.columns.map((column) => column.width ?? 1);
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const widths = weights.map((weight) => (available * weight) / totalWeight);

  const photoSize = 16;

  const drawRow = (
    cells: string[],
    bold: boolean,
    fill: boolean,
    image?: ExportImage | null,
    photoIndex?: number,
  ) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(8);
    const wrapped = cells.map((cell, index) => doc.splitTextToSize(cell, widths[index] - 3) as string[]);
    const textHeight = Math.max(...wrapped.map((parts) => parts.length)) * 3.6 + 2.5;
    const height = image ? Math.max(textHeight, photoSize + 3) : textHeight;

    if (y + height > pageHeight - margin) {
      doc.addPage();
      y = margin;
    }

    if (fill) {
      doc.setFillColor(246, 247, 246);
      doc.rect(margin, y, available, height, 'F');
    }

    doc.setDrawColor(200, 205, 202);
    doc.setLineWidth(0.2);
    let x = margin;
    wrapped.forEach((parts, index) => {
      doc.rect(x, y, widths[index], height);
      if (!(image && index === photoIndex)) {
        parts.forEach((part, rowIndex) => {
          doc.text(part, x + 1.5, y + 4 + rowIndex * 3.6);
        });
      }
      x += widths[index];
    });

    if (image && photoIndex !== undefined) {
      const cellX = margin + widths.slice(0, photoIndex).reduce((sum, width) => sum + width, 0);
      const boxWidth = Math.max(4, widths[photoIndex] - 2);
      const scale = Math.min(boxWidth / image.width, photoSize / image.height);
      const drawWidth = Math.max(1, image.width * scale);
      const drawHeight = Math.max(1, image.height * scale);
      doc.addImage(
        image.dataUrl,
        image.extension === 'png' ? 'PNG' : 'JPEG',
        cellX + (widths[photoIndex] - drawWidth) / 2,
        y + (height - drawHeight) / 2,
        drawWidth,
        drawHeight,
      );
    }

    y += height;
  };

  const photoIndex = spec.photoColumn;
  const showPhotos = Boolean(spec.includePhotos && photoIndex !== undefined);
  const images = showPhotos ? await loadRowImages(spec.rowPhotos ?? []) : [];

  drawRow(spec.columns.map((column) => column.header), true, true);
  spec.rows.forEach((row, rowIndex) => {
    const cells = row.map((cell) => (cell === null || cell === undefined ? '' : String(cell)));
    const image = images[rowIndex] ?? null;
    if (image && photoIndex !== undefined) cells[photoIndex] = '';
    drawRow(cells, false, false, image, photoIndex);
  });

  if (spec.footer?.length) {
    y += 4;
    spec.footer.forEach((entry) => line(entry, 9));
  }

  downloadBlob(doc.output('blob'), `${spec.fileName}.pdf`);
}

/**
 * Draws each catalogue card on its own, in two columns, so a card and its
 * photo are never sliced across a page edge.
 */
export async function exportCardsToPdf(cards: HTMLElement[], fileName: string): Promise<void> {
  if (cards.length === 0) return;
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas'),
    import('jspdf'),
  ]);

  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 10;
  const gap = 6;
  const columns = 2;
  const colWidth = (pageWidth - margin * 2 - gap * (columns - 1)) / columns;

  let x = margin;
  let y = margin;
  let col = 0;
  let rowHeight = 0;

  for (const card of cards) {
    const canvas = await html2canvas(card, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
    });
    const ratio = canvas.height / canvas.width;
    let width = colWidth;
    let height = colWidth * ratio;
    if (height > pageHeight - margin * 2) {
      height = pageHeight - margin * 2;
      width = height / ratio;
    }

    if (y + height > pageHeight - margin && y > margin) {
      doc.addPage();
      y = margin;
      x = margin;
      col = 0;
      rowHeight = 0;
    }

    const image = canvas.toDataURL('image/jpeg', 0.92);
    doc.addImage(image, 'JPEG', x, y, width, height);
    rowHeight = Math.max(rowHeight, height);

    col += 1;
    if (col >= columns) {
      col = 0;
      x = margin;
      y += rowHeight + gap;
      rowHeight = 0;
    } else {
      x = margin + colWidth + gap;
    }
  }

  downloadBlob(doc.output('blob'), `${fileName}.pdf`);
}

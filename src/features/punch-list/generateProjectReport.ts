import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { ProjectReportData } from './projectReportData';

const WIDTH = 612, HEIGHT = 792, MARGIN = 48, BOTTOM = 62;
const CONTENT_WIDTH = WIDTH - MARGIN * 2;
const INK = rgb(.13, .15, .16), MUTED = rgb(.34, .37, .38), GOLD = rgb(.65, .49, .18);

export type GeneratedProjectReport = {
  bytes: Uint8Array;
  filename: string;
  generatedAt: Date;
  itemCount: number;
  pageCount: number;
  warnings: string[];
};

// Local calendar date, matching the user's browser rather than converting to UTC.
export function reportDate(date: Date): string {
  if (!Number.isFinite(date.getTime())) throw new Error('Choose a valid report date.');
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function printable(text: string, font: PDFFont): string {
  const cleaned = text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
  try { font.encodeText(cleaned.replace(/\n/g, '')); }
  catch { throw new Error('The report contains characters the PDF font cannot display. Use Latin characters or remove emoji, then try again.'); }
  return cleaned;
}

// Standard-font widthOfTextAtSize applies kerning, while drawText does not emit
// those adjustments. Sum glyph advances to measure the actual rendered width.
function textWidth(value: string, font: PDFFont, size: number): number {
  return Array.from(value).reduce((total, character) => total + font.widthOfTextAtSize(character, size), 0);
}

// Measure in PDF points, including single words longer than the content width.
function wrap(text: string, font: PDFFont, size: number): string[] {
  const lines: string[] = [];
  for (const paragraph of printable(text, font).split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      if (line && textWidth(`${line} ${word}`, font, size) <= CONTENT_WIDTH) {
        line += ` ${word}`;
        continue;
      }
      if (line) { lines.push(line); line = ''; }
      for (const character of word) {
        if (textWidth(line + character, font, size) > CONTENT_WIDTH) {
          lines.push(line); line = '';
        }
        line += character;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Generate from a complete, already project-scoped snapshot. No state, API,
 * search/filter, or stamp dependencies; a backend result can use this same input. */
export async function generateProjectReport(
  data: ProjectReportData,
  generatedAt = new Date(),
): Promise<GeneratedProjectReport> {
  const date = reportDate(generatedAt);
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Punch List Report - ${data.project.name}`);
  pdf.setSubject(`Project ${data.project.id}`);
  pdf.setCreationDate(generatedAt);
  pdf.setModificationDate(generatedAt);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page!: PDFPage;
  let y = 0;
  const warnings: string[] = [];
  const newPage = () => {
    page = pdf.addPage([WIDTH, HEIGHT]);
    page.drawText('PUNCH LIST / PROJECT REPORT', { x: MARGIN, y: HEIGHT - 36, size: 9, font: bold, color: MUTED });
    page.drawLine({ start: { x: MARGIN, y: HEIGHT - 44 }, end: { x: WIDTH - MARGIN, y: HEIGHT - 44 }, thickness: 2, color: GOLD });
    y = HEIGHT - 68;
  };
  const ensure = (height: number) => { if (y - height < BOTTOM) newPage(); };
  const text = (value: string, size = 11, font = regular, color = INK) => {
    const leading = size * 1.4;
    for (const line of wrap(value, font, size)) {
      ensure(leading);
      page.drawText(line, { x: MARGIN, y: y - size, size, font, color });
      y -= leading;
    }
  };
  newPage();
  text('Punch List Report', 23, bold);
  y -= 8;
  text(`Project: ${data.project.name}`, 14, bold);
  text(`Project ID: ${data.project.id}`, 9, regular, MUTED);
  text(`Generated: ${date}`, 10, regular, MUTED);
  text(`Total items: ${data.items.length}`, 10, regular, MUTED);
  y -= 14;

  if (!data.items.length) text('No punch-list items have been added to this project.');
  for (const [index, item] of data.items.entries()) {
    ensure(90);
    page.drawLine({ start: { x: MARGIN, y }, end: { x: WIDTH - MARGIN, y }, thickness: .5, color: rgb(.8, .81, .79) });
    y -= 12;
    text(`Item ${index + 1}: ${item.title}`, 14, bold);
    text(`Item ID: ${item.id}`, 9, regular, MUTED);
    y -= 4;
    text(`Status: ${item.status}`);
    text(`Room / location: ${item.roomLocation || 'Not specified'}`);
    text(`Category: ${item.category || 'Not specified'}`);
    for (const reference of item.drawingReferences ?? []) text(`Drawing: ${reference.filename} · Page ${reference.page}`);
    text(`Assigned contractor: ${item.assignee?.name ?? 'Unassigned'}`);
    if (item.approval) {
      text(`Completion approval: ${item.approval.simulated ? 'SIMULATED DEMO APPROVAL' : 'Approved'}`, 10, bold);
      text(`Approved by: ${item.approval.approvedBy.name}`, 10);
      text(`Approved at: ${item.approval.approvedAt}`, 10);
    }
    y -= 6;
    text('Description', 11, bold);
    text(item.description || 'Not specified');
    y -= 8;
    if (item.comments?.length) {
      ensure(32);
      text(`Comments (${item.comments.length})`, 11, bold);
      for (const comment of item.comments) {
        ensure(42);
        text(`${comment.author.name} | ${comment.createdAt}${comment.simulated ? ' | Demo comment' : ''}`, 9, regular, MUTED);
        if (comment.parentId) {
          const parent=item.comments.find(entry=>entry.id===comment.parentId);
          if (parent) text(`In reply to ${parent.author.name}`,9,regular,MUTED);
        }
        text(comment.text);
        y -= 6;
      }
    }
    ensure(32);
    text(`Photos (${item.attachments.length})`, 11, bold);
    if (!item.attachments.length) text('No photos attached.', 10, regular, MUTED);
    for (const attachment of item.attachments) {
      ensure(42);
      const filename = attachment.file?.name ?? attachment.filename ?? 'Photo';
      text(filename, 10, regular, MUTED);
      // Only image failures are recoverable. Text/layout failures must surface to
      // the caller, rather than silently dropping any item content.
      let image;
      try {
        const file = attachment.file ?? await attachment.load?.();
        if (!file) throw new Error('Photo unavailable.');
        const bytes = await file.arrayBuffer();
        if (file.type === 'image/png') image = await pdf.embedPng(bytes);
        else if (file.type === 'image/jpeg') image = await pdf.embedJpg(bytes);
        else throw new Error('Unsupported image type');
      } catch {
        warnings.push(`Item ${index + 1}: could not include photo "${filename}".`);
        text('Photo unavailable. The attachment could not be read.', 10, regular, MUTED);
      }
      if (image) {
        const dimensions = image.scaleToFit(CONTENT_WIDTH, 220);
        ensure(dimensions.height + 12);
        page.drawImage(image, { x: MARGIN, y: y - dimensions.height, ...dimensions });
        y -= dimensions.height + 12;
      }
    }
    y -= 18;
  }
  const pages = pdf.getPages();
  for (const [index, current] of pages.entries()) {
    current.drawLine({ start: { x: MARGIN, y: 44 }, end: { x: WIDTH - MARGIN, y: 44 }, thickness: .5, color: rgb(.8, .81, .79) });
    current.drawText(`Generated ${date}`, { x: MARGIN, y: 28, size: 9, font: regular, color: MUTED });
    const label = `Page ${index + 1} of ${pages.length}`;
    current.drawText(label, { x: WIDTH - MARGIN - textWidth(label, regular, 9), y: 28, size: 9, font: regular, color: MUTED });
  }
  const name = data.project.name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'project';
  return {
    bytes: await pdf.save(), filename: `${name}-punch-list-${date}.pdf`,
    generatedAt: new Date(generatedAt), itemCount: data.items.length, pageCount: pages.length, warnings,
  };
}

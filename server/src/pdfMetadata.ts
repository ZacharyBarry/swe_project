import { PDFDocument } from 'pdf-lib';
import { HttpError } from './httpError.js';

export async function readPageCount(bytes: Uint8Array): Promise<number> {
  try {
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
    const count = pdf.getPageCount();
    if (count < 1) throw new Error('No pages');
    return count;
  } catch {
    throw new HttpError(400, 'Choose a readable, unlocked PDF with at least one page.');
  }
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPageCount } from './pdfMetadata.js';
import { testPdf } from '../tests/testPdf.js';
test('real multipage PDFs are counted and PDF-like garbage is rejected',async()=>{
  assert.equal(await readPageCount(await testPdf()),2);
  await assert.rejects(()=>readPageCount(Buffer.from('%PDF-1.7\nnot a real PDF')),/readable, unlocked PDF/);
  await assert.rejects(()=>readPageCount(Buffer.alloc(0)),/readable, unlocked PDF/);
});

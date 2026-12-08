import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFDict, PDFName } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { generateProjectReport } from './generateProjectReport';
import { selectProjectItems } from './projectReportData';
import { createPunchItem, type PunchItem } from './punchItems';
import { filterPunchItems } from './filterPunchItems';

const project = { id: 'project-a', name: 'Campus renovation' };
const generatedAt = new Date(2026, 10, 30, 12, 30);
const item = (id = 'item-a'): PunchItem => createPunchItem(id, {
  title: `Door ${id}`, description: 'Adjust the door closer.',
  roomLocation: 'Room 210', category: 'Doors',
});

async function readReport(bytes: Uint8Array) {
  const task = getDocument({ data: bytes.slice(), useSystemFonts: true });
  const document = await task.promise;
  try {
    const pages = [];
    for (let n = 1; n <= document.numPages; n++) {
      const page = await document.getPage(n);
      const content = await page.getTextContent();
      pages.push(content.items.filter(value => 'str' in value));
    }
    return { text: pages.flat().map(value => value.str).join('\n'), pages };
  } finally { await task.destroy(); }
}

test('zero-item report is a downloadable PDF with project, date, and empty-state message', async () => {
  const result = await generateProjectReport({ project, items: [] }, generatedAt);
  const parsed = await PDFDocument.load(result.bytes);
  const { text } = await readReport(result.bytes);
  assert.equal(parsed.getPageCount(), 1);
  assert.equal(result.itemCount, 0);
  assert.equal(result.filename, 'Campus-renovation-punch-list-2026-11-30.pdf');
  assert.match(text, /Project: Campus renovation/);
  assert.match(text, /Generated: 2026-11-30/);
  assert.match(text, /No punch-list items have been added/);
  assert.match(text, /Page 1 of 1/);
});

test('single item includes every existing text field and does not mutate source data', async () => {
  const source = item(); source.status = 'Ready for Review';
  const snapshot = structuredClone(source);
  const result = await generateProjectReport({ project, items: [source] }, generatedAt);
  const { text } = await readReport(result.bytes);
  for (const expected of ['Door item-a', 'Adjust the door closer.', 'Ready for Review', 'Room 210', 'Doors', 'Item ID: item-a', 'Photos (0)']) {
    assert.ok(text.includes(expected), expected);
  }
  assert.deepEqual(source, snapshot);
});

test('report selection includes filtered-out unstamped items and excludes every other project', async () => {
  const first = item();
  const hidden = { ...item('hidden'), title: 'Paint the wall', status: 'In Progress' as const };
  const foreign = { ...item('foreign'), title: 'SECRET OTHER PROJECT' };
  const groups = { 'project-a': [first, hidden], 'project-b': [foreign] };
  const completeItems = selectProjectItems(project.id, groups);
  assert.deepEqual(filterPunchItems(completeItems, 'Open', 'Door'), [first]);
  const { text } = await readReport((await generateProjectReport({ project, items: completeItems }, generatedAt)).bytes);
  assert.match(text, /Door item-a/);
  assert.match(text, /Paint the wall/);
  assert.doesNotMatch(text, /SECRET OTHER PROJECT|Item ID: foreign/);
  assert.deepEqual(selectProjectItems('missing', groups), []);
  assert.deepEqual(selectProjectItems('toString', groups), []);
  const other = await readReport((await generateProjectReport({ project: { id: 'project-b', name: 'Other' }, items: selectProjectItems('project-b', groups) }, generatedAt)).bytes);
  assert.match(other.text, /SECRET OTHER PROJECT/);
  assert.doesNotMatch(other.text, /Door item-a|Paint the wall/);
});

test('long descriptions, unbroken words, and multiple items paginate inside the content bounds', async () => {
  const long = { ...item(), description: `Start of description\n${'Detailed repair instructions. '.repeat(500)}\n${'W'.repeat(1000)}\nEnd of description` };
  const result = await generateProjectReport({ project: { ...project, name: 'A long project name '.repeat(8) }, items: [long, ...Array.from({ length: 18 }, (_, n) => item(`extra-${n}`))] }, generatedAt);
  const { pages, text } = await readReport(result.bytes);
  assert.ok(pages.length > 5);
  assert.equal(result.pageCount, pages.length);
  assert.match(text, /Start of description/);
  assert.match(text, /End of description/);
  assert.match(text, /Item 19: Door extra-17/);
  for (const [index, lines] of pages.entries()) {
    assert.ok(lines.some(line => line.str === `Page ${index + 1} of ${pages.length}`));
    let previousBodyY = Infinity;
    for (const line of lines.filter(line => line.str.trim())) {
      const x = line.transform[4], y = line.transform[5];
      assert.ok(x >= 47.9 && x + line.width <= 564.1, `horizontal bounds: ${line.str}`);
      if (y > 44 && y < 740) {
        assert.ok(y >= 62 && y + line.height <= 730, `vertical bounds: ${line.str}`);
        assert.ok(previousBodyY - y >= line.height, `overlapping text: ${line.str}`);
        previousBodyY = y;
      }
    }
  }
});

test('valid photo is embedded, unreadable photo is identified, and subsequent items are retained', async () => {
  const source = item();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
  // One-pixel white JPEG fixture; image decoders are not needed in the browser.
  const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKpgA//Z', 'base64');
  source.attachments = [
    { id: 'photo', file: new File([png], 'door.png', { type: 'image/png' }) },
    { id: 'jpeg', file: new File([jpeg], 'hinge.jpg', { type: 'image/jpeg' }) },
    { id: 'broken', file: new File(['bad image'], 'broken.jpg', { type: 'image/jpeg' }) },
  ];
  const result = await generateProjectReport({ project, items: [source, item('after-photo')] }, generatedAt);
  const pdf = await PDFDocument.load(result.bytes);
  const imageCount = pdf.getPages().reduce((count, page) => {
    const objects = page.node.Resources()?.lookup(PDFName.of('XObject'), PDFDict);
    return count + (objects?.entries().length ?? 0);
  }, 0);
  assert.equal(imageCount, 2);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /broken.jpg/);
  const { text } = await readReport(result.bytes);
  assert.match(text, /door.png/);
  assert.match(text, /hinge.jpg/);
  assert.match(text, /broken.jpg/);
  assert.match(text, /Photo unavailable/);
  assert.match(text, /Item ID: after-photo/);
});

test('blank optional fields get readable defaults and filenames cannot contain path characters', async () => {
  const source = { ...item(), roomLocation: '', category: '' };
  const result = await generateProjectReport({ project: { ...project, name: '../Building: A/B' }, items: [source] }, generatedAt);
  const { text } = await readReport(result.bytes);
  assert.match(text, /Room \/ location: Not specified/);
  assert.match(text, /Category: Not specified/);
  assert.equal(result.filename, 'Building-A-B-punch-list-2026-11-30.pdf');
});

test('invalid dates and unsupported font characters produce actionable errors instead of missing content', async () => {
  await assert.rejects(() => generateProjectReport({ project, items: [] }, new Date('invalid')), /valid report date/);
  await assert.rejects(() => generateProjectReport({ project, items: [{ ...item(), description: 'Repair 🔧' }] }), /PDF font cannot display/);
});

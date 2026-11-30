import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createLocalDrawingStore } from './localDemoDrawings';
import { COORDINATE_SPACE, RequestError, type Draft } from './stampApi';
import { pointFromClient, pointToDisplay } from './stampCoordinates';
import { testPdf } from '../../../server/tests/testPdf';

const PROJECT_A = 'local-demo-project-a', PROJECT_B = 'local-demo-project-b';
const signal = () => new AbortController().signal;
const draft = (id = crypto.randomUUID()): Draft => ({ id, stamp_type_id: 'local-demo-issue', x_coordinate: .25, y_coordinate: .75 });
const file = async () => new File([await testPdf()], 'plan.pdf', { type: 'application/pdf' });
const status = (code: number) => (error: unknown) => error instanceof RequestError && error.status === code;

test('local PDFs can be kept and reopened through navigation, isolated by project and drawing ID', async () => {
  const store = createLocalDrawingStore(), a = store.forProject(PROJECT_A), b = store.forProject(PROJECT_B);
  const original = await file();
  const first = await a.save(original), second = await a.save(original);
  const other = await b.save(await file());
  assert.match(first.id, /^local-demo-sheet-/);
  assert.notEqual(first.id, second.id, 'same filename is a new independent drawing');
  assert.equal(await store.forProject(PROJECT_A).open(first.id), original);
  assert.deepEqual(await a.list(), [second, first]);
  assert.deepEqual(await b.list(), [other]);
  await assert.rejects(() => b.open(first.id), status(404));
  await assert.rejects(() => a.open(other.id), status(404));
  assert.deepEqual(await createLocalDrawingStore().forProject(PROJECT_A).list(), [], 'fresh session has no PDFs');
  assert.throws(() => store.forProject('real-project-id'), /local demo project/);
});

test('existing stamp client operations create, reload, edit, and delete temporary stamps without network access', async () => {
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => { requests++; throw new Error('Demo must not call the backend'); };
  try {
    const store = createLocalDrawingStore(), project = store.forProject(PROJECT_A);
    const sheet = await project.save(await file());
    assert.deepEqual(await project.stamps.loadTypes(signal()), [{ id: 'local-demo-issue', name: 'Issue', icon: 'issue' }]);
    const created = await project.stamps.saveStamp(sheet.id, 1, draft());
    assert.equal(created.coordinate_space, COORDINATE_SPACE);
    assert.equal(created.version, 1);
    // A new adapter is what returning to Drawings after another screen uses.
    const reopened = store.forProject(PROJECT_A);
    const [loaded] = await reopened.stamps.loadStamps(sheet.id, 1, signal());
    assert.deepEqual(loaded, created);
    const moved = await reopened.stamps.saveStamp(sheet.id, 1, { ...loaded, original: loaded, x_coordinate: .8, y_coordinate: .1 });
    assert.equal(moved.version, 2);
    assert.deepEqual((await reopened.stamps.loadStamps(sheet.id, 1, signal())).map(s => [s.x_coordinate, s.y_coordinate]), [[.8, .1]]);
    await reopened.stamps.removeStamp(sheet.id, moved);
    assert.deepEqual(await reopened.stamps.loadStamps(sheet.id, 1, signal()), []);
    assert.equal(requests, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('stamps remain isolated across projects, drawings and PDF pages', async () => {
  const store = createLocalDrawingStore(), a = store.forProject(PROJECT_A), b = store.forProject(PROJECT_B);
  const first = await a.save(await file()), second = await a.save(await file());
  const other = await b.save(await file());
  const one = await a.stamps.saveStamp(first.id, 1, draft());
  const two = await a.stamps.saveStamp(first.id, 2, draft());
  assert.deepEqual(await a.stamps.loadStamps(first.id, 1, signal()), [one]);
  assert.deepEqual(await a.stamps.loadStamps(first.id, 2, signal()), [two]);
  assert.deepEqual(await a.stamps.loadStamps(second.id, 1, signal()), []);
  assert.deepEqual(await b.stamps.loadStamps(other.id, 1, signal()), []);
  await assert.rejects(() => b.stamps.loadStamps(first.id, 1, signal()), status(404));
  await assert.rejects(() => b.stamps.saveStamp(first.id, 1, { ...one, original: one }), status(404));
  await assert.rejects(() => b.stamps.removeStamp(first.id, one), status(404));
  await assert.rejects(() => a.stamps.saveStamp(second.id, 1, { ...one, original: one }), status(409));
  await assert.rejects(() => a.stamps.removeStamp(second.id, one), status(409));
  assert.deepEqual(await a.stamps.loadStamps(first.id, 1, signal()), [one]);
});

test('temporary positions use the existing real PDF coordinate transforms across zoom, pan and page switches', async () => {
  const project = createLocalDrawingStore().forProject(PROJECT_A), pdfFile = await file();
  const sheet = await project.save(pdfFile);
  const task = getDocument({ data: new Uint8Array(await pdfFile.arrayBuffer()), useSystemFonts: true });
  try {
    const pdf = await task.promise;
    for (const number of [1, 2]) {
      const stamp = await project.stamps.saveStamp(sheet.id, number, draft());
      const page = await pdf.getPage(number); // Page 2 has both rotation and cropping.
      for (const zoom of [.5, 1, 2, 3]) {
        const viewport = page.getViewport({ scale: zoom });
        const displayed = pointToDisplay(stamp, viewport);
        const rect = { left: -140, top: -230, width: 700 * zoom, height: 700 * zoom * viewport.height / viewport.width };
        const restored = pointFromClient(rect.left + displayed.left / 100 * rect.width, rect.top + displayed.top / 100 * rect.height, rect, viewport)!;
        assert.ok(Math.abs(restored.x_coordinate - stamp.x_coordinate) < 1e-8);
        assert.ok(Math.abs(restored.y_coordinate - stamp.y_coordinate) < 1e-8);
      }
      await project.stamps.loadStamps(sheet.id, number === 1 ? 2 : 1, signal());
      assert.deepEqual(await project.stamps.loadStamps(sheet.id, number, signal()), [stamp]);
    }
  } finally { await task.destroy(); }
});

test('temporary stamp retries are idempotent and stale edits/deletes cannot overwrite a newer version', async () => {
  const project = createLocalDrawingStore().forProject(PROJECT_A), sheet = await project.save(await file());
  const input = draft();
  const created = await project.stamps.saveStamp(sheet.id, 1, input);
  assert.deepEqual(await project.stamps.saveStamp(sheet.id, 1, input), created);
  assert.equal((await project.stamps.loadStamps(sheet.id, 1, signal())).length, 1);
  await assert.rejects(() => project.stamps.saveStamp(sheet.id, 1, { ...input, x_coordinate: .9 }), status(409));
  await project.stamps.saveStamp(sheet.id, 1, { ...created, original: created, x_coordinate: .4 });
  await assert.rejects(() => project.stamps.saveStamp(sheet.id, 1, { ...created, original: created }), status(409));
  await assert.rejects(() => project.stamps.removeStamp(sheet.id, created), status(409));
});

test('invalid PDFs, pages, positions and stamp types are rejected without changing stored data', async () => {
  const project = createLocalDrawingStore().forProject(PROJECT_A);
  for (const badFile of [
    new File([], 'empty.pdf'), new File(['not a PDF'], 'bad.pdf'),
    new File(['text'], 'file.txt'), new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'large.pdf'),
  ]) await assert.rejects(() => project.save(badFile));
  assert.deepEqual(await project.list(), []);
  const sheet = await project.save(await file());
  for (const page of [0, 3, 1.5]) {
    await assert.rejects(() => project.stamps.saveStamp(sheet.id, page, draft()), status(400));
    await assert.rejects(() => project.stamps.loadStamps(sheet.id, page, signal()), status(400));
  }
  for (const value of [-.1, 1.1, NaN, Infinity]) await assert.rejects(() => project.stamps.saveStamp(sheet.id, 1, { ...draft(), x_coordinate: value }), status(400));
  await assert.rejects(() => project.stamps.saveStamp(sheet.id, 1, { ...draft(), stamp_type_id: 'unknown' }), status(400));
  assert.deepEqual(await project.stamps.loadStamps(sheet.id, 1, signal()), []);
});

test('returned sheet/stamp/type objects cannot mutate the store and aborted loads are honored', async () => {
  const project = createLocalDrawingStore().forProject(PROJECT_A), sheet = await project.save(await file());
  const originalId = sheet.id;
  sheet.id = 'changed';
  (await project.list())[0].filename = 'changed';
  assert.equal((await project.list())[0].id, originalId);
  assert.equal((await project.list())[0].filename, 'plan.pdf');
  const created = await project.stamps.saveStamp(originalId, 1, draft());
  created.x_coordinate = .99;
  const [loaded] = await project.stamps.loadStamps(originalId, 1, signal());
  assert.equal(loaded.x_coordinate, .25);
  loaded.y_coordinate = .99;
  assert.equal((await project.stamps.loadStamps(originalId, 1, signal()))[0].y_coordinate, .75);
  (await project.stamps.loadTypes(signal()))[0].name = 'changed';
  assert.equal((await project.stamps.loadTypes(signal()))[0].name, 'Issue');
  const controller = new AbortController(); controller.abort();
  await assert.rejects(() => project.stamps.loadStamps(originalId, 1, controller.signal), { name: 'AbortError' });
  await assert.rejects(() => project.stamps.loadTypes(controller.signal), { name: 'AbortError' });
});

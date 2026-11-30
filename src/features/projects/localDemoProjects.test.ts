import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalProjectStore, isLocalDemoEnabled, localDemoMode, type LocalProject } from './localDemoProjects';
import { projectRequest } from './ProjectsPage';
import { createPunchItem } from '../punch-list/punchItems';
import { selectProjectItems } from '../punch-list/projectReportData';
import { generateProjectReport } from '../punch-list/generateProjectReport';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

test('demo requires development, exact explicit opt-in, and a loopback hostname', () => {
  for (const host of ['localhost', '127.0.0.1', '[::1]', '::1']) {
    assert.equal(isLocalDemoEnabled(true, 'true', host), true);
    assert.equal(isLocalDemoEnabled(false, 'true', host), false);
    for (const flag of [undefined, '', 'false', 'TRUE', '1', true]) {
      assert.equal(isLocalDemoEnabled(true, flag, host), false);
    }
  }
  for (const host of ['', 'example.com', '192.168.1.10', 'localhost.example.com', '127.0.0.1.example.com']) {
    assert.equal(isLocalDemoEnabled(true, 'true', host), false);
  }
  assert.equal(localDemoMode, false, 'Node tests have no Vite development/browser environment');
});

test('temporary projects can be created, selected again, renamed and deleted without API requests', async () => {
  const original = globalThis.fetch;
  let apiCalls = 0;
  globalThis.fetch = async () => { apiCalls++; throw new Error('No network expected'); };
  try {
    const store = createLocalProjectStore();
    assert.deepEqual(await store.request(), []);
    const first = await store.request('', 'POST', '  Demo A  ') as LocalProject;
    const second = await store.request('', 'POST', 'Demo B') as LocalProject;
    assert.match(first.id, /^local-demo-/);
    assert.notEqual(first.id, second.id);
    assert.equal(first.name, 'Demo A');
    const reopened = (await store.request() as LocalProject[]).find(project => project.id === first.id);
    assert.deepEqual(reopened, first);
    assert.equal((await store.request('/' + first.id, 'PATCH', 'Renamed') as LocalProject).name, 'Renamed');
    assert.equal(await store.request('/' + first.id, 'DELETE'), null);
    assert.deepEqual(await store.request(), [second]);
    assert.equal(apiCalls, 0);
  } finally { globalThis.fetch = original; }
});

test('local stores are isolated and returned project objects cannot mutate stored records', async () => {
  const store = createLocalProjectStore();
  const created = await store.request('', 'POST', 'Original') as LocalProject;
  const id = created.id;
  created.name = 'Changed outside store';
  created.id = 'real-project-id';
  const rows = await store.request() as LocalProject[];
  assert.deepEqual(rows, [{ id, name: 'Original' }]);
  rows[0].name = 'Changed list';
  rows.pop();
  assert.deepEqual(await store.request(), [{ id, name: 'Original' }]);
  assert.deepEqual(await createLocalProjectStore().request(), [], 'new page lifetime starts empty');
});

test('local project validation rejects invalid names, unknown projects, and unsupported operations', async () => {
  const store = createLocalProjectStore();
  for (const name of ['', ' ', 'x'.repeat(101)]) {
    await assert.rejects(() => store.request('', 'POST', name), /project name/);
  }
  await assert.rejects(() => store.request('/real-project-id', 'PATCH', 'Name'), /not found/);
  await assert.rejects(() => store.request('/real-project-id', 'DELETE'), /not found/);
  await assert.rejects(() => store.request('', 'PUT', 'Name'), /Unsupported/);
  assert.deepEqual(await store.request(), []);
});

test('normal project API behavior is preserved and Supabase errors never trigger an automatic demo fallback', async () => {
  const original = globalThis.fetch;
  const calls: Array<{ url: string; method?: string; body?: unknown }> = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), method: options?.method, body: options?.body });
    return new Response(JSON.stringify([{ id: 'real-id', name: 'Real project' }]));
  };
  try {
    assert.deepEqual(await projectRequest(), [{ id: 'real-id', name: 'Real project' }]);
    await projectRequest('/real-id', 'PATCH', 'New name');
    assert.deepEqual(calls, [
      { url: '/api/projects', method: 'GET', body: undefined },
      { url: '/api/projects/real-id', method: 'PATCH', body: JSON.stringify({ name: 'New name' }) },
    ]);
    globalThis.fetch = async () => new Response(JSON.stringify({ error: 'Supabase is not configured.' }), { status: 503 });
    await assert.rejects(() => projectRequest(), /Supabase is not configured/);
    globalThis.fetch = async () => new Response(null, { status: 204 });
    assert.equal(await projectRequest('/real-id', 'DELETE'), null);
  } finally { globalThis.fetch = original; }
});

test('opened local projects use existing punch-list state and generate isolated PDF reports without Supabase', async () => {
  const store = createLocalProjectStore();
  const projectA = await store.request('', 'POST', 'Demo report A') as LocalProject;
  const projectB = await store.request('', 'POST', 'Demo report B') as LocalProject;
  const groups = {
    [projectA.id]: [createPunchItem('a', { title: 'LOCAL ITEM A', description: 'Repair door.', roomLocation: '', category: '' })],
    [projectB.id]: [createPunchItem('b', { title: 'OTHER PROJECT ITEM', description: 'Repair window.', roomLocation: '', category: '' })],
  };
  const opened = (await store.request() as LocalProject[]).find(project => project.id === projectA.id)!;
  const report = await generateProjectReport({ project: opened, items: selectProjectItems(opened.id, groups) });
  const task = getDocument({ data: report.bytes.slice(), useSystemFonts: true });
  try {
    const pdf = await task.promise;
    const content = await (await pdf.getPage(1)).getTextContent();
    const text = content.items.map(value => 'str' in value ? value.str : '').join(' ');
    assert.match(text, /Demo report A/);
    assert.match(text, /LOCAL ITEM A/);
    assert.doesNotMatch(text, /OTHER PROJECT ITEM|Demo report B/);
  } finally { await task.destroy(); }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createLocalProjectStore, type LocalProject } from '../projects/localDemoProjects';
import { createLocalDrawingStore } from '../drawings/localDemoDrawings';
import { testPdf } from '../../../server/tests/testPdf';
import { createPunchItem, type PunchItem } from './punchItems';
import { addPunchComment, assignPunchItem, changePunchItemStatus, demoApprover, demoCommentAuthors, demoContractors, simulateCompletionApproval } from './punchWorkflow';
import { selectProjectItems } from './projectReportData';
import { generateProjectReport } from './generateProjectReport';
import { filterPunchItems } from './filterPunchItems';
import { PunchItemDetails } from './PunchItemDetails';

test('complete demo workflow preserves links and item metadata through project scopes and exports only the chosen project', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('The demo workflow must not require the backend'); };
  try {
    const projects = createLocalProjectStore(), drawings = createLocalDrawingStore();
    const a = await projects.request('', 'POST', 'Workflow project A') as LocalProject;
    const b = await projects.request('', 'POST', 'PRIVATE OTHER PROJECT') as LocalProject;
    const fields = { title: 'Linked door repair', description: 'Fix closer.', roomLocation: '210', category: 'Doors' };
    const groups: Record<string, PunchItem[]> = {
      [a.id]: [createPunchItem('item-a', fields), createPunchItem('standalone', { ...fields, title: 'Unstamped paint item' })],
      [b.id]: [createPunchItem('foreign', { ...fields, title: 'PRIVATE FOREIGN ITEM' })],
    };
    let items = selectProjectItems(a.id, groups);
    const projectDrawings = drawings.forProject(a.id);
    const sheet = await projectDrawings.save(new File([await testPdf()], 'plan.pdf'));
    const stamp = await projectDrawings.stamps.saveStamp(sheet.id, 1, { id: crypto.randomUUID(), stamp_type_id: 'local-demo-issue', x_coordinate: .25, y_coordinate: .75 });
    projectDrawings.linkItem(sheet.id, stamp.id, items[0].id, { projectId: a.id, items });
    const contractors = demoContractors(a.id), authors = demoCommentAuthors(a.id), approver = demoApprover(a.id)!;
    items = assignPunchItem(items, 'item-a', contractors[0].id, contractors);
    const when = new Date('2026-11-30T18:30:00Z');
    items = addPunchComment(items, 'item-a', 'Closer adjusted and tested.', authors[0].id, authors, when);
    items = changePunchItemStatus(items, 'item-a', 'Ready for Review');
    items = simulateCompletionApproval(items, 'item-a', approver, when);
    groups[a.id] = items;
    // Visiting another project never changes the first project's state.
    assert.equal(selectProjectItems(b.id, groups)[0].comments, undefined);
    assert.deepEqual(await drawings.forProject(b.id).list(), []);
    const reopened = drawings.forProject(a.id);
    const linkedId = reopened.linkedItem(sheet.id, stamp.id);
    const selected = selectProjectItems(a.id, groups).find(item => item.id === linkedId)!;
    assert.equal(selected.assignee?.id, contractors[0].id);
    assert.equal(selected.comments?.[0].text, 'Closer adjusted and tested.');
    assert.equal(selected.status, 'Completed');
    assert.equal(selected.approval?.simulated, true);
    assert.equal(filterPunchItems(items, 'Completed', '').length, 1);
    assert.equal(filterPunchItems(items, 'Open', '').length, 1);
    const report = await generateProjectReport({ project: a, items: selectProjectItems(a.id, groups) }, when);
    const task = getDocument({ data: report.bytes.slice(), useSystemFonts: true });
    try {
      const pdf = await task.promise;
      const pages: string[] = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const content = await (await pdf.getPage(n)).getTextContent();
        pages.push(content.items.map(value => 'str' in value ? value.str : '').join(' '));
      }
      const text = pages.join(' ');
      for (const expected of ['Workflow project A', 'Linked door repair', 'Unstamped paint item', contractors[0].name, 'Closer adjusted and tested.', 'Completed', 'SIMULATED DEMO APPROVAL', approver.name, when.toISOString()]) {
        assert.ok(text.includes(expected), expected);
      }
      assert.doesNotMatch(text, /PRIVATE FOREIGN ITEM|PRIVATE OTHER PROJECT/);
    } finally { await task.destroy(); }
  } finally { globalThis.fetch = originalFetch; }
});

test('item details expose clearly labeled demo controls and guard approval before review', () => {
  const item = createPunchItem('item', { title: 'Door', description: 'Repair', roomLocation: '', category: '' });
  const projectId = 'local-demo-ui';
  const workflow = {
    contractors: demoContractors(projectId), activeAuthor: demoCommentAuthors(projectId)[0], approver: demoApprover(projectId)!,
    canAssign: true, canComment: () => true, canApprove: () => true,
    onAssign: () => {}, onComment: () => {}, onApprove: () => {},
  };
  const callbacks = { onEditItem: () => {}, onAttachImage: () => {}, onRemoveImage: () => {}, onStatusChange: () => {} };
  const normal = renderToStaticMarkup(createElement(PunchItemDetails, { item, ...callbacks }));
  assert.doesNotMatch(normal, /Comment as \(demo\)|Approve completion \(demo\)/);
  const open = renderToStaticMarkup(createElement(PunchItemDetails, { item, workflow, ...callbacks }));
  assert.match(open, /Contractor assignment \(demo\)/);
  assert.match(open, /Comment author:/);
  assert.doesNotMatch(open, /Comment as \(demo\)/);
  assert.match(open, /not secure role-based authorization/);
  assert.match(open, /disabled="">Approve completion \(demo\)/);
  const readyItem = changePunchItemStatus([item], item.id, 'Ready for Review')[0];
  const ready = renderToStaticMarkup(createElement(PunchItemDetails, { item: readyItem, workflow, ...callbacks }));
  assert.doesNotMatch(ready, /disabled="">Approve completion \(demo\)/);
});

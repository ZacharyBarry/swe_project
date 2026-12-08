import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLocalDrawingStore } from './localDemoDrawings';
import { StampItemLink } from './StampItemLink';
import { testPdf } from '../../../server/tests/testPdf';
import type { ProjectItemScope } from './stampItemLinks';

const scope: ProjectItemScope = { projectId: 'local-demo-a', items: [{ id: 'a', title: 'Door' }, { id: 'b', title: 'Paint' }] };
async function fixture() {
  const store = createLocalDrawingStore(), project = store.forProject(scope.projectId);
  const sheet = await project.save(new File([await testPdf()], 'drawing.pdf'));
  const stamp = await project.stamps.saveStamp(sheet.id, 1, { id: crypto.randomUUID(), stamp_type_id: 'local-demo-issue', x_coordinate: .2, y_coordinate: .4 });
  return { store, project, sheet, stamp };
}

test('stamp links survive reopening and stamp moves, can be changed or removed without deleting content', async () => {
  const { store, project, sheet, stamp } = await fixture();
  assert.equal(project.linkedItem(sheet.id, stamp.id), null);
  project.linkItem(sheet.id, stamp.id, 'a', scope);
  const reopened = store.forProject(scope.projectId);
  assert.equal(reopened.linkedItem(sheet.id, stamp.id), 'a');
  await reopened.stamps.saveStamp(sheet.id, 1, { ...stamp, original: stamp, x_coordinate: .8 });
  assert.equal(reopened.linkedItem(sheet.id, stamp.id), 'a');
  reopened.linkItem(sheet.id, stamp.id, 'b', scope);
  assert.equal(reopened.linkedItem(sheet.id, stamp.id), 'b');
  reopened.linkItem(sheet.id, stamp.id, null, scope);
  assert.equal(reopened.linkedItem(sheet.id, stamp.id), null);
  assert.equal((await reopened.stamps.loadStamps(sheet.id, 1, new AbortController().signal)).length, 1);
  assert.equal(scope.items.length, 2);
});

test('many stamps may link to one item; deleting a stamp removes only its link', async () => {
  const { project, sheet, stamp } = await fixture();
  const second = await project.stamps.saveStamp(sheet.id, 2, { ...stamp, id: crypto.randomUUID() });
  project.linkItem(sheet.id, stamp.id, 'a', scope);
  project.linkItem(sheet.id, second.id, 'a', scope);
  await project.stamps.removeStamp(sheet.id, stamp);
  assert.equal(project.linkedItem(sheet.id, stamp.id), null);
  assert.equal(project.linkedItem(sheet.id, second.id), 'a');
  assert.throws(() => project.linkItem(sheet.id, stamp.id, 'b', scope), /no longer exists/);
});

test('link writes reject foreign project scopes, foreign drawings, and unavailable item IDs', async () => {
  const { store, project, sheet, stamp } = await fixture();
  const other = store.forProject('local-demo-other');
  assert.throws(() => project.linkItem(sheet.id, stamp.id, 'foreign', scope), /from this project/);
  assert.throws(() => project.linkItem(sheet.id, stamp.id, 'foreign', { projectId: 'local-demo-other', items: [{ id: 'foreign', title: 'Other' }] }), /from this project/);
  assert.throws(() => other.linkItem(sheet.id, stamp.id, 'a', scope), /not found in this project/);
  assert.equal(project.linkedItem(sheet.id, stamp.id), null);
});

test('missing linked items render a recoverable message and can be unlinked', async () => {
  const { project, sheet, stamp } = await fixture();
  project.linkItem(sheet.id, stamp.id, 'a', scope);
  const emptyScope = { ...scope, items: [] };
  const html = renderToStaticMarkup(createElement(StampItemLink, { stampId: stamp.id, disabled: false, links: {
    items: [], getLink: id => project.linkedItem(sheet.id, id),
    setLink: (id, itemId) => project.linkItem(sheet.id, id, itemId, emptyScope), onViewItem: () => {},
  } }));
  assert.match(html, /linked item is unavailable/);
  assert.match(html, /Remove link/);
  assert.doesNotMatch(html, /View Linked Item/);
  project.linkItem(sheet.id, stamp.id, null, emptyScope);
  assert.equal(project.linkedItem(sheet.id, stamp.id), null);
});

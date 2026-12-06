import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoSession, DEMO_PASSWORD } from './demoAuth';
import { canDemoAction, demoActor, requireDemoPermission, type DemoAction } from './demoPermissions';
import { createPunchItem } from '../punch-list/punchItems';

const project = 'local-demo-test';
const item = { ...createPunchItem('a', { title: 'Door', description: 'Repair', roomLocation: '', category: '' }), assignee: { id: `${project}:doors`, name: 'Sample Doors Contractor (demo)' } };
const managerActions: DemoAction[] = ['write-stamp', 'create-item', 'edit-item', 'assign-item', 'export-report'];

test('SRS demo matrix permits only owner sheet/project management and owner/architect item management and reports', () => {
  const session = createDemoSession(true);
  for (const [email, role] of [['owner@demo.test', 'owner'], ['architect@demo.test', 'architect'], ['doors@demo.test', 'contractor']]) {
    const user = session.login(email, DEMO_PASSWORD);
    assert.equal(canDemoAction(user, 'view-project', project), true);
    for (const action of ['manage-project', 'upload-drawing'] as const) assert.equal(canDemoAction(user, action, project), role === 'owner');
    for (const action of managerActions) assert.equal(canDemoAction(user, action, project), role !== 'contractor');
    assert.equal(canDemoAction(user, 'view-project', 'real-project'), false);
  }
});

test('contractor documentation depends on this project assignment and cannot reopen completed work', () => {
  const session = createDemoSession(true), doors = session.login('doors@demo.test', DEMO_PASSWORD);
  assert.equal(canDemoAction(doors, 'document-item', project, item), true);
  assert.equal(canDemoAction(doors, 'document-item', 'local-demo-other', item), false);
  assert.equal(canDemoAction(doors, 'document-item', project, { ...item, assignee: null }), false);
  assert.equal(canDemoAction(doors, 'document-item', project, { ...item, status: 'Completed' }), false);
  const electrical = session.login('electrical@demo.test', DEMO_PASSWORD);
  assert.equal(canDemoAction(electrical, 'document-item', project, item), false);
  assert.equal(demoActor(doors, project).id, item.assignee.id);
});

test('only a signed-in owner can approve a Ready for Review item', () => {
  const session = createDemoSession(true);
  const ready = { ...item, status: 'Ready for Review' as const };
  for (const email of ['owner@demo.test', 'architect@demo.test', 'doors@demo.test']) {
    const user = session.login(email, DEMO_PASSWORD);
    assert.equal(canDemoAction(user, 'approve-item', project, ready), user.role === 'owner');
    assert.equal(canDemoAction(user, 'approve-item', project, item), false);
  }
  for (const action of [...managerActions, 'view-project', 'manage-project', 'upload-drawing', 'document-item', 'approve-item'] as DemoAction[]) {
    assert.equal(canDemoAction(null, action, project, ready), false);
    assert.throws(() => requireDemoPermission(null, action, project, ready), /permission denied/);
  }
});

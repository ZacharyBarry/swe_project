import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoSession, DEMO_ACCOUNTS, DEMO_PASSWORD } from './demoAuth';
import { createDemoDirectory, projectContractors, reconcileDemoAssignments } from './demoDirectory';
import { createPunchItem } from '../punch-list/punchItems';

test('demo directory persists profile edits and removes deleted accounts from sign-in', () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
  const [owner, , doors] = DEMO_ACCOUNTS;
  const directory = createDemoDirectory(DEMO_ACCOUNTS, storage);
  assert.throws(() => directory.rename(doors, owner.id, 'New name'), /Only the demo owner/);
  assert.throws(() => directory.remove(owner, owner.id), /must remain available/);
  directory.rename(owner, owner.id, '  Project Admin  ');
  directory.setAvatar(owner, 'data:image/webp;base64,cHJldmlldw==');
  directory.remove(owner, doors.id);
  const restored = createDemoDirectory(DEMO_ACCOUNTS, storage);
  const session = createDemoSession(true, restored.list);
  assert.throws(() => session.login(doors.email, DEMO_PASSWORD), /Invalid demo email/);
  const profile = session.login(owner.email, DEMO_PASSWORD);
  assert.equal(profile.name, 'Project Admin');
  assert.equal(profile.avatar, 'data:image/webp;base64,cHJldmlldw==');
});

test('renaming or deleting a contractor reconciles assignments without deleting work', () => {
  const projectId = 'local-demo-example';
  const [owner, , doors] = DEMO_ACCOUNTS;
  const directory = createDemoDirectory(DEMO_ACCOUNTS);
  const assigned = {
    ...createPunchItem('one', {title: 'Adjust door', description: 'Check closer', category: '', roomLocation: ''}),
    assignee: projectContractors(projectId, directory.list())[0],
  };
  directory.rename(owner, doors.id, 'Doors team');
  assert.deepEqual(reconcileDemoAssignments([assigned], projectId, directory.list())[0].assignee, {
    id: projectId + ':doors', name: 'Doors team',
  });
  directory.remove(owner, doors.id);
  assert.deepEqual(reconcileDemoAssignments([assigned], projectId, directory.list()), [{...assigned, assignee: null}]);
});

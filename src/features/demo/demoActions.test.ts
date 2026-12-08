import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoSession, DEMO_PASSWORD } from './demoAuth';
import { createDemoItemActions, createDemoProjectRequest, guardDemoDrawings } from './demoActions';
import { demoActor, requireDemoPermission } from './demoPermissions';
import { createLocalProjectStore } from '../projects/localDemoProjects';
import { createLocalDrawingStore } from '../drawings/localDemoDrawings';
import { demoContractors } from '../punch-list/punchWorkflow';
import { createPunchItem, type PunchItem } from '../punch-list/punchItems';
import { generateProjectReport } from '../punch-list/generateProjectReport';
import { testPdf } from '../../../server/tests/testPdf';

const fields = { title: 'Door', description: 'Repair hinge', roomLocation: '210', category: 'Doors' };
const signIn = (session: ReturnType<typeof createDemoSession>, name: string) => session.login(`${name}@demo.test`, DEMO_PASSWORD);

test('demo project handler checks owner mutations and permits logged-in shared project access', async () => {
  const session = createDemoSession(true), raw = createLocalProjectStore(), request = createDemoProjectRequest(raw, session);
  await assert.rejects(() => request(), /Log in/);
  signIn(session, 'owner');
  const project = await request('', 'POST', 'Shared') as { id: string; name: string };
  for (const name of ['architect', 'doors']) {
    signIn(session, name);
    assert.equal((await request() as unknown[]).length, 1);
    for (const [path, method] of [['', 'POST'], ['/' + project.id, 'PATCH'], ['/' + project.id, 'DELETE']]) {
      await assert.rejects(() => request(path, method, 'Denied'), /permission denied/);
    }
  }
  session.logout();
  assert.equal((await raw.request() as unknown[]).length, 1, 'logout does not erase projects');
  signIn(session, 'owner'); await request('/' + project.id, 'DELETE');
  assert.deepEqual(await request(), []);
});

test('full role workflow survives logout, enforces assignment, derives comment identity and limits final approval', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('No backend calls expected'); };
  try {
    const session = createDemoSession(true), projectId = 'local-demo-actions';
    let items: PunchItem[] = [];
    const actions = createDemoItemActions(session, projectId, () => items, next => { items = next; });
    assert.throws(() => actions.add(fields), /Log in/);
    signIn(session, 'owner'); actions.add(fields); actions.add({ ...fields, title: 'Other item' });
    const id = items[0].id, other = items[1].id, contractors = demoContractors(projectId);
    signIn(session, 'architect'); actions.assign(id, contractors[0].id);
    actions.edit(id, { ...fields, title: 'Assigned door' });
    const snapshot = items;
    session.logout();
    assert.throws(() => actions.comment(id, 'Logged out'), /Log in/);
    assert.equal(items, snapshot);
    signIn(session, 'electrical');
    for (const call of [() => actions.comment(id, 'Wrong contractor'), () => actions.status(id, 'Ready for Review'), () => actions.attach(id, new File(['x'], 'test.png', { type: 'image/png' }))]) assert.throws(call, /permission denied/);
    signIn(session, 'doors');
    for (const call of [() => actions.add(fields), () => actions.edit(id, fields), () => actions.assign(id, contractors[1].id), () => actions.comment(other, 'Unassigned'), () => actions.approve(id)]) assert.throws(call, /permission denied/);
    Reflect.apply(actions.comment, null, [id, 'Repaired.', 'spoofed-author']);
    assert.equal(items[0].comments?.[0].author.id, demoActor(session.requireUser(), projectId).id);
    const png = new File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')], 'door.png', { type: 'image/png' });
    actions.attach(id, png); actions.status(id, 'Ready for Review');
    assert.throws(() => actions.status(id, 'Completed'), /final approval/);
    signIn(session, 'architect'); assert.throws(() => actions.approve(id), /permission denied/);
    signIn(session, 'owner'); assert.throws(() => actions.approve(other), /permission denied/);
    actions.approve(id);
    assert.equal(items[0].status, 'Completed');
    assert.equal(items[0].approval?.approvedBy.name, session.requireUser().name);
    assert.equal(items[0].approval?.simulated, true);
    requireDemoPermission(session.requireUser(), 'export-report', projectId);
    const report = await generateProjectReport({ project: { id: projectId, name: 'Role test' }, items });
    assert.equal(report.itemCount, 2);
    assert.equal(report.warnings.length, 0);
    session.logout(); signIn(session, 'doors');
    assert.equal(items[0].attachments.length, 1);
    assert.equal(items[0].comments?.length, 1);
    assert.throws(() => actions.status(id, 'Open'), /permission denied/);
    assert.throws(() => actions.removePhoto(id, items[0].attachments[0].id), /permission denied/);
    assert.throws(() => requireDemoPermission(session.requireUser(), 'export-report', projectId), /permission denied/);
    signIn(session, 'owner'); actions.status(id, 'In Progress');
    assert.equal(items[0].approval, null);
    actions.assign(id, null);
    signIn(session, 'doors'); assert.throws(() => actions.comment(id, 'Unassigned now'), /permission denied/);
    assert.throws(() => actions.comment('foreign-project-item', 'Missing'), /no longer exists/);
  } finally { globalThis.fetch = originalFetch; }
});

test('drawing/stamp handlers enforce role restrictions while retaining files, links and coordinates across account switches', async () => {
  const session = createDemoSession(true), projectId = 'local-demo-drawings';
  const raw = createLocalDrawingStore().forProject(projectId), access = guardDemoDrawings(raw, session, projectId);
  const file = new File([await testPdf()], 'plan.pdf');
  await assert.rejects(() => access.list(), /Log in/);
  signIn(session, 'owner'); const sheet = await access.save(file);
  signIn(session, 'architect');
  await assert.rejects(() => access.save(file), /permission denied/);
  const stamp = await access.stamps.saveStamp(sheet.id, 1, { id: crypto.randomUUID(), stamp_type_id: 'local-demo-issue', x_coordinate: .2, y_coordinate: .7 });
  const scope = { projectId, items: [createPunchItem('item', fields)] };
  access.linkItem(sheet.id, stamp.id, 'item', scope);
  session.logout();
  await assert.rejects(() => access.open(sheet.id), /Log in/);
  signIn(session, 'doors');
  assert.equal(await access.open(sheet.id), file);
  assert.equal(access.linkedItem(sheet.id, stamp.id), 'item');
  assert.deepEqual(await access.stamps.loadStamps(sheet.id, 1, new AbortController().signal), [stamp]);
  await assert.rejects(() => access.save(file), /permission denied/);
  await assert.rejects(() => access.stamps.saveStamp(sheet.id, 1, { ...stamp, original: stamp, x_coordinate: .8 }), /permission denied/);
  await assert.rejects(() => access.stamps.removeStamp(sheet.id, stamp), /permission denied/);
  assert.throws(() => access.linkItem(sheet.id, stamp.id, null, scope), /permission denied/);
  signIn(session, 'architect');
  const moved = await access.stamps.saveStamp(sheet.id, 1, { ...stamp, original: stamp, x_coordinate: .8 });
  assert.equal(access.linkedItem(sheet.id, stamp.id), 'item');
  await access.stamps.removeStamp(sheet.id, moved);
  assert.deepEqual(await access.stamps.loadStamps(sheet.id, 1, new AbortController().signal), []);
});

test('a PDF finishing validation after logout cannot commit into the demo store', async () => {
  const session = createDemoSession(true), raw = createLocalDrawingStore().forProject('local-demo-race');
  const access = guardDemoDrawings(raw, session, 'local-demo-race');
  const bytes = Uint8Array.from(await testPdf()).buffer;
  const file = new File([bytes], 'pending.pdf');
  let finish!: (value: ArrayBuffer) => void;
  let started!: () => void;
  const entered = new Promise<void>(resolve => { started = resolve; });
  file.arrayBuffer = () => { started(); return new Promise(resolve => { finish = resolve; }); };
  signIn(session, 'owner');
  const pending = access.save(file);
  await entered;
  session.logout(); signIn(session, 'architect'); finish(bytes);
  await assert.rejects(() => pending, /account changed/);
  assert.deepEqual(await raw.list(), []);
});

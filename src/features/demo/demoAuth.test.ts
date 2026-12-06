import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoSession, DEMO_ACCOUNTS, DEMO_PASSWORD } from './demoAuth';

test('all public demo accounts log in with the documented password and have stable role/contractor identities', () => {
  const session = createDemoSession(true);
  assert.equal(session.getUser(), null);
  for (const account of DEMO_ACCOUNTS) {
    const user = session.login(` ${account.email.toUpperCase()} `, DEMO_PASSWORD);
    assert.deepEqual(user, account);
    assert.equal(user, session.getUser());
    assert.ok(Object.isFrozen(user));
    if (user.role === 'contractor') assert.ok(user.contractorKey);
  }
});

test('invalid demo credentials are rejected and cannot replace an existing session', () => {
  const session = createDemoSession(true);
  for (const [email, password] of [['', ''], ['missing@demo.test', DEMO_PASSWORD], ['owner@demo.test', 'wrong'], ['owner@demo.test', '']]) {
    assert.throws(() => session.login(email, password), /Invalid demo email or password/);
    assert.equal(session.getUser(), null);
  }
  const owner = session.login('owner@demo.test', DEMO_PASSWORD);
  assert.throws(() => session.login('doors@demo.test', 'wrong'), /Invalid/);
  assert.equal(session.getUser(), owner);
});

test('logout revokes the local identity, notifies subscribers, and allows account switching', () => {
  const session = createDemoSession(true);
  let notifications = 0;
  const unsubscribe = session.subscribe(() => notifications++);
  session.login('owner@demo.test', DEMO_PASSWORD);
  const version = session.getRevision();
  session.logout();
  assert.equal(session.getUser(), null);
  assert.ok(session.getRevision() > version);
  assert.throws(() => session.requireUser(), /Log in/);
  session.login('doors@demo.test', DEMO_PASSWORD);
  assert.equal(session.requireUser().role, 'contractor');
  assert.equal(notifications, 3);
  unsubscribe(); session.logout();
  assert.equal(notifications, 3);
  assert.equal(createDemoSession(true).getUser(), null, 'a fresh browser session starts logged out');
});

test('the disabled demo session cannot authenticate even with valid test credentials', () => {
  const session = createDemoSession(false);
  assert.throws(() => session.login('owner@demo.test', DEMO_PASSWORD), /only in local demo mode/);
  assert.throws(() => session.requireUser(), /Log in/);
  assert.equal(session.getUser(), null);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPunchComment, assignPunchItem, changePunchItemStatus, demoApprover, demoCommentAuthors, demoContractors, MAX_COMMENT_LENGTH, simulateCompletionApproval } from './punchWorkflow';
import { createPunchItem, updatePunchItemFields } from './punchItems';

const fields = { title: 'Door', description: 'Repair hinge', roomLocation: '210', category: 'Doors' };

test('assignment can be added, changed or removed without losing item identity, fields or attachments', () => {
  const directory = demoContractors('local-demo-a');
  const source = [createPunchItem('a', fields), createPunchItem('b', fields)];
  source[0].attachments.push({ id: 'photo', file: new File(['x'], 'photo.png', { type: 'image/png' }) });
  const assigned = assignPunchItem(source, 'a', directory[0].id, directory);
  assert.equal(assigned[0].assignee?.name, directory[0].name);
  assert.equal(source[0].assignee, undefined);
  assert.equal(assigned[1], source[1]);
  assert.equal(assigned[0].attachments, source[0].attachments);
  const changed = assignPunchItem(assigned, 'a', directory[1].id, directory);
  const edited = updatePunchItemFields(changed, 'a', { ...fields, title: 'Updated door' });
  assert.equal(edited[0].assignee?.id, directory[1].id);
  assert.equal(assignPunchItem(edited, 'a', null, directory)[0].assignee, null);
});

test('contractor directories are clearly samples and cannot be used across project scopes', () => {
  const a = demoContractors('local-demo-a'), b = demoContractors('local-demo-b');
  assert.ok(a.every(contractor => contractor.name.includes('(demo)')));
  assert.deepEqual(demoContractors('real-project'), []);
  assert.throws(() => assignPunchItem([createPunchItem('a', fields)], 'a', b[0].id, a), /from this project/);
  assert.throws(() => assignPunchItem([], 'missing', a[0].id, a), /no longer exists/);
});

test('comments retain text, author and ISO timestamp on the correct item without replacing existing metadata', () => {
  const source = assignPunchItem([createPunchItem('a', fields), createPunchItem('b', fields)], 'a', demoContractors('local-demo-a')[0].id, demoContractors('local-demo-a'));
  const authors = demoCommentAuthors('local-demo-a'), when = new Date('2026-11-30T18:00:00Z');
  const first = addPunchComment(source, 'a', '  Door repaired.  ', authors[0].id, authors, when, 'c1');
  const second = addPunchComment(first, 'a', 'Ready to inspect.', authors[1].id, authors, when, 'c2');
  assert.equal(second[0].comments?.length, 2);
  assert.deepEqual(second[0].comments?.[0], { id: 'c1', text: 'Door repaired.', author: authors[0], createdAt: when.toISOString(), simulated: true });
  assert.equal(second[0].assignee?.id, source[0].assignee?.id);
  assert.equal(second[1], source[1]);
  assert.equal(source[0].comments, undefined);
  assert.equal(first[0].comments?.length, 1);
});

test('comments reject blank/oversized text, missing items and foreign-project authors', () => {
  const source = [createPunchItem('a', fields)], authors = demoCommentAuthors('local-demo-a');
  for (const text of [' ', 'x'.repeat(MAX_COMMENT_LENGTH + 1)]) assert.throws(() => addPunchComment(source, 'a', text, authors[0].id, authors), /Enter a comment/);
  assert.throws(() => addPunchComment(source, 'a', 'Test', demoCommentAuthors('local-demo-b')[0].id, authors), /from this project/);
  assert.throws(() => addPunchComment([], 'a', 'Test', authors[0].id, authors), /no longer exists/);
  assert.throws(() => addPunchComment(source, 'a', 'Test', authors[0].id, authors, new Date('bad')), /timestamp/);
  assert.equal(source[0].comments, undefined);
});

test('simulated approval requires Ready for Review, records approver/time and preserves other item data', () => {
  const approver = demoApprover('local-demo-a')!, when = new Date('2026-11-30T18:30:00Z');
  const original = [createPunchItem('a', fields), createPunchItem('b', fields)];
  assert.throws(() => simulateCompletionApproval(original, 'a', approver), /Ready for Review/);
  const inProgress = changePunchItemStatus(original, 'a', 'In Progress');
  assert.throws(() => simulateCompletionApproval(inProgress, 'a', approver), /Ready for Review/);
  assert.throws(() => changePunchItemStatus(original, 'a', 'Completed'), /final approval/);
  const ready = changePunchItemStatus(inProgress, 'a', 'Ready for Review');
  const approved = simulateCompletionApproval(ready, 'a', approver, when);
  assert.equal(approved[0].status, 'Completed');
  assert.deepEqual(approved[0].approval, { approvedBy: approver, approvedAt: when.toISOString(), simulated: true });
  assert.equal(approved[0].attachments, ready[0].attachments);
  assert.equal(approved[1], original[1]);
  assert.equal(ready[0].status, 'Ready for Review');
  assert.throws(() => simulateCompletionApproval(approved, 'a', approver), /Ready for Review/);
  assert.throws(() => simulateCompletionApproval([], 'a', approver), /no longer exists/);
  assert.equal(demoApprover('real-project'), null);
});

test('reopening or editing a completed item clears simulated approval; unchanged edits preserve it', () => {
  const ready = changePunchItemStatus([createPunchItem('a', fields)], 'a', 'Ready for Review');
  const approved = simulateCompletionApproval(ready, 'a', demoApprover('local-demo-a')!);
  assert.equal(updatePunchItemFields(approved, 'a', fields)[0].status, 'Completed');
  const edited = updatePunchItemFields(approved, 'a', { ...fields, description: 'Needs more work' });
  assert.equal(edited[0].status, 'Ready for Review');
  assert.equal(edited[0].approval, null);
  const reopened = changePunchItemStatus(approved, 'a', 'In Progress');
  assert.equal(reopened[0].approval, null);
  assert.equal(reopened[0].status, 'In Progress');
});

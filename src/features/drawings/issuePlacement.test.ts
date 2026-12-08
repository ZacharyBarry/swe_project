import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COORDINATE_SPACE, type Stamp } from './stampApi';
import { savePlacedIssue, type PendingIssue } from './issuePlacement';

function input(): PendingIssue {
  return {
    draft: {id:'stamp', stamp_type_id:'issue', x_coordinate:.3, y_coordinate:.5},
    itemId: 'item',
    fields: {title:' Door ', description:' Repair ', category:'', roomLocation:''},
  };
}

const saved: Stamp = {...input().draft, sheet_id:'sheet', page_number:1, coordinate_space:COORDINATE_SPACE, version:1, created_at:'', updated_at:''};

test('concurrent submits write one stamp and commit one normalized item', async () => {
  let writes = 0;
  let commits = 0;
  const pending = input();
  const save = async () => { writes++; return saved; };
  const commit: Parameters<typeof savePlacedIssue>[4] = (stamp, id, fields) => {
    commits++;
    assert.equal(stamp.id, 'stamp');
    assert.equal(id, 'item');
    assert.equal(fields.title, 'Door');
  };
  await Promise.all([savePlacedIssue(pending, 'sheet', 1, save, commit), savePlacedIssue(pending, 'sheet', 1, save, commit)]);
  assert.deepEqual([writes, commits], [1, 1]);
});

test('retry reuses draft after a lost response and skips stamp write after a confirmed save', async () => {
  const pending = input();
  const attempts: string[] = [];
  const save: Parameters<typeof savePlacedIssue>[3] = async (_sheet, _page, draft) => {
    attempts.push(draft.id);
    if (attempts.length === 1) throw new Error('Lost response');
    return saved;
  };
  const firstCommit = () => { throw new Error('Workspace changed'); };
  await assert.rejects(savePlacedIssue(pending, 'sheet', 1, save, firstCommit), /Lost response/);
  await assert.rejects(savePlacedIssue(pending, 'sheet', 1, save, firstCommit), /Workspace changed/);
  let itemId;
  await savePlacedIssue(pending, 'sheet', 1, save, (_stamp, id) => { itemId = id; });
  assert.equal(itemId, 'item');
  assert.deepEqual(attempts, ['stamp', 'stamp']);
});

test('invalid issue fields never reach the stamp client', async () => {
  const pending = input();
  pending.fields.title = ' ';
  await assert.rejects(savePlacedIssue(pending, 'sheet', 1, async () => assert.fail('Created a stamp'), () => assert.fail('Committed an item')), /title and description/);
});

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApi } from '../src/api.js';
import { checkWrite } from '../src/assistant.js';

let api, db, owner, other;
const call = (method, path, body, query = '') => api(method, path, new URLSearchParams(query), body);
const ok = async (...a) => (await call(...a)).body;
const rejects = (p, re) => assert.rejects(p, (e) => { assert.match(e.message, re); return true; });

before(async () => {
  db = await openDb({ memory: true });
  api = createApi(db);
  owner = await ok('POST', '/api/team', { name: 'Owner (demo)', email: 'o@example.com' });
  other = await ok('POST', '/api/team', { name: 'Other (demo)', email: 'x@example.com' });
});

test('a blank board starts with three groups; items validate their fields', async () => {
  const b = await ok('POST', '/api/boards', { name: 'Anchor five (demo)', created_by: owner.id });
  assert.deepEqual(b.groups.map((g) => g.name), ['This week', 'Next', 'Done']);
  const item = await ok('POST', `/api/boards/${b.id}/items`, { name: 'Call APG (demo)', owner_id: owner.id, due_date: '2026-12-10', priority: 'high' });
  assert.equal(item.status, 'not_started');
  assert.equal(item.group_id, b.groups[0].id, 'defaults to the first group');
  await rejects(call('POST', `/api/boards/${b.id}/items`, { name: 'X', status: 'maybe' }), /status must be one of/);
  await rejects(call('POST', `/api/boards/${b.id}/items`, { name: 'X', start_date: '2026-12-11', due_date: '2026-12-10' }), /Start date is after/);
  const other = await ok('POST', '/api/boards', { name: 'Other board (demo)' });
  await rejects(call('POST', `/api/boards/${b.id}/items`, { name: 'X', group_id: other.groups[0].id }), /not on this board/);
});

test('status change stamps done, logs an update, and shows in my work until done', async () => {
  const b = await ok('POST', '/api/boards', { name: 'Status board (demo)' });
  const item = await ok('POST', `/api/boards/${b.id}/items`, { name: 'Draft request (demo)', owner_id: other.id });
  let mine = await ok('GET', '/api/my-work', null, `team_member_id=${other.id}`);
  assert.ok(mine.some((i) => i.id === item.id && i.board_name === 'Status board (demo)'));
  const done = await ok('PATCH', `/api/board-items/${item.id}`, { status: 'done', updated_by: other.id });
  assert.ok(done.done_at);
  const detail = await ok('GET', `/api/board-items/${item.id}`);
  assert.match(detail.updates_list[0].body, /Not started to Done/);
  mine = await ok('GET', '/api/my-work', null, `team_member_id=${other.id}`);
  assert.ok(!mine.some((i) => i.id === item.id));
  const reopened = await ok('PATCH', `/api/board-items/${item.id}`, { status: 'stuck' });
  assert.equal(reopened.done_at, null);
});

test('the survey plan template builds from the playbook, inventing no owners or dates', async () => {
  const b = await ok('POST', '/api/boards', { name: 'Survey request (demo)', template: 'survey_plan' });
  assert.equal(b.items.length, 8);
  assert.equal(b.items[0].name, 'Find the anchor five');
  assert.ok(b.items.every((i) => i.owner_id === null && i.due_date === null && i.status === 'not_started'));
});

test('groups: cannot delete one with items or the last one', async () => {
  const b = await ok('POST', '/api/boards', { name: 'Groups (demo)' });
  await ok('POST', `/api/boards/${b.id}/items`, { name: 'Item (demo)', group_id: b.groups[0].id });
  await rejects(call('DELETE', `/api/board-groups/${b.groups[0].id}`), /Move or delete/);
  await call('DELETE', `/api/board-groups/${b.groups[1].id}`);
  const g = await ok('PATCH', `/api/board-groups/${b.groups[2].id}`, { name: 'Finished', colour: 'green' });
  assert.equal(g.name, 'Finished');
  await rejects(call('PATCH', `/api/board-groups/${g.id}`, { colour: 'pink' }), /colour must be one of/);
});

test('archiving a board is admin only and hides it', async () => {
  const b = await ok('POST', '/api/boards', { name: 'To archive (demo)' });
  await call('DELETE', `/api/boards/${b.id}`);
  const list = await ok('GET', '/api/boards');
  assert.ok(!list.boards.some((x) => x.id === b.id));
  await rejects(call('GET', `/api/boards/${b.id}`), /not found/);
});

test('the assistant may add and update items but not delete them or archive a board', () => {
  checkWrite('POST', '/api/boards/1/items', {});
  checkWrite('PATCH', '/api/board-items/1', {});
  assert.throws(() => checkWrite('DELETE', '/api/board-items/1', {}), /cannot/);
  assert.throws(() => checkWrite('DELETE', '/api/boards/1', {}), /cannot/);
});

test('items linked to a stakeholder show on that stakeholder, across boards', async () => {
  const s = await ok('POST', '/api/stakeholders', { name: 'Fund (demo)', segment: 'investor_institutional' });
  const b1 = await ok('POST', '/api/boards', { name: 'Linked one (demo)' });
  const b2 = await ok('POST', '/api/boards', { name: 'Linked two (demo)' });
  await ok('POST', `/api/boards/${b1.id}/items`, { name: 'Brief the fund (demo)', stakeholder_id: s.id, due_date: '2026-12-15' });
  await ok('POST', `/api/boards/${b2.id}/items`, { name: 'Chase signature (demo)', stakeholder_id: s.id });
  await ok('POST', `/api/boards/${b2.id}/items`, { name: 'Unlinked (demo)' });
  const linked = await ok('GET', '/api/board-items', null, `stakeholder_id=${s.id}`);
  assert.deepEqual(linked.map((i) => i.board_name).sort(), ['Linked one (demo)', 'Linked two (demo)']);
  await rejects(call('POST', `/api/boards/${b1.id}/items`, { name: 'X', stakeholder_id: 99999 }), /Unknown stakeholder/);
});

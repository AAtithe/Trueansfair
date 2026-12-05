import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApi } from '../src/api.js';
import { checkWrite } from '../src/assistant.js';

let api, db, owner, other;
const call = (method, path, body, query = '', user = null) => api(method, path, new URLSearchParams(query), body, user);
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
  const reopened = await ok('PATCH', `/api/board-items/${item.id}`, { status: 'stuck', reason: 'Waiting on legal sign-off (demo)' });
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

test('items link to a follow-up, an outreach message and a milestone, and each record lists its items', async () => {
  const s = await ok('POST', '/api/stakeholders', { name: 'Insurer (demo)', segment: 'insurer' });
  const task = await ok('POST', '/api/tasks', { title: 'Chase the insurer (demo)', stakeholder_id: s.id, created_by: owner.id });
  const msg = await ok('POST', '/api/outreach', { recipient: 'Chief executive (demo)', channel: 'email', subject: 'The survey request (demo)', body: 'Text (demo)', stakeholder_id: s.id });
  const ms = (await db.query("INSERT INTO milestones (title, sequence) VALUES ('Anchor five signed (demo)', 1) RETURNING id"))[0];
  const b = await ok('POST', '/api/boards', { name: 'Links (demo)' });
  const item = await ok('POST', `/api/boards/${b.id}/items`, { name: 'Insurer signs (demo)', stakeholder_id: s.id, task_id: task.id, outreach_id: msg.id, milestone_id: ms.id });
  assert.equal(item.task_title, 'Chase the insurer (demo)');
  assert.equal(item.outreach_subject, 'The survey request (demo)');
  assert.equal(item.milestone_title, 'Anchor five signed (demo)');
  for (const q of [`task_id=${task.id}`, `outreach_id=${msg.id}`, `milestone_id=${ms.id}`]) {
    assert.deepEqual((await ok('GET', '/api/board-items', null, q)).map((i) => i.id), [item.id], q);
  }
  await rejects(call('GET', '/api/board-items', null, `task_id=${task.id}&milestone_id=${ms.id}`), /Give one of/);
  await rejects(call('POST', `/api/boards/${b.id}/items`, { name: 'X', task_id: 99999 }), /Unknown follow-up/);
  await rejects(call('POST', `/api/boards/${b.id}/items`, { name: 'X', outreach_id: 99999 }), /Unknown outreach message/);
  const tasks = await ok('GET', '/api/tasks');
  assert.equal(tasks.find((t) => t.id === task.id).board_name, 'Links (demo)');
  const m = (await ok('GET', '/api/milestones')).find((x) => x.id === ms.id);
  assert.equal(m.project_items, 1);
  assert.equal(m.project_items_done, 0);
});

test('done moves between an item and its follow-up; a milestone never closes from a board', async () => {
  const task = await ok('POST', '/api/tasks', { title: 'Send the brief (demo)', created_by: owner.id });
  const ms = (await db.query("INSERT INTO milestones (title, sequence) VALUES ('Evidence milestone (demo)', 2) RETURNING id"))[0];
  const b = await ok('POST', '/api/boards', { name: 'Done link (demo)' });
  const item = await ok('POST', `/api/boards/${b.id}/items`, { name: 'Brief (demo)', task_id: task.id, milestone_id: ms.id });
  await ok('PATCH', `/api/board-items/${item.id}`, { status: 'done' });
  assert.equal((await db.query('SELECT done FROM tasks WHERE id = ?', [task.id]))[0].done, 1, 'item done closes the follow-up');
  assert.equal((await db.query('SELECT status FROM milestones WHERE id = ?', [ms.id]))[0].status, 'not_started', 'milestones close only with evidence');
  await ok('PATCH', `/api/board-items/${item.id}`, { status: 'working_on_it' });
  assert.equal((await db.query('SELECT done FROM tasks WHERE id = ?', [task.id]))[0].done, 0, 'reopening the item reopens the follow-up');
  await ok('PATCH', `/api/tasks/${task.id}`, { done: true });
  const after = await ok('GET', `/api/board-items/${item.id}`);
  assert.equal(after.status, 'done', 'closing the follow-up closes the item');
  assert.match(after.updates_list[0].body, /follow-up closed/);
});

test('stuck needs a named blocker, which goes in the log', async () => {
  const b = await ok('POST', '/api/boards', { name: 'Blockers (demo)' });
  await rejects(call('POST', `/api/boards/${b.id}/items`, { name: 'X', status: 'stuck' }), /needs a reason/);
  const item = await ok('POST', `/api/boards/${b.id}/items`, { name: 'Get the trustee minute (demo)' });
  await rejects(call('PATCH', `/api/board-items/${item.id}`, { status: 'stuck' }), /needs a reason/);
  await rejects(call('PATCH', `/api/board-items/${item.id}`, { status: 'stuck', reason: '   ' }), /needs a reason/);
  await ok('PATCH', `/api/board-items/${item.id}`, { status: 'stuck', reason: 'Trustee meeting moved to January (demo)' });
  const d = await ok('GET', `/api/board-items/${item.id}`);
  assert.match(d.updates_list[0].body, /Not started to Stuck\. Blocker: Trustee meeting moved to January \(demo\)/);
  // Already stuck: other edits need no new reason.
  await ok('PATCH', `/api/board-items/${item.id}`, { priority: 'high' });
});

test('the log records owner, due date, priority, group and name changes', async () => {
  const b = await ok('POST', '/api/boards', { name: 'Audit trail (demo)' });
  const item = await ok('POST', `/api/boards/${b.id}/items`, { name: 'Brief (demo)', owner_id: owner.id, due_date: '2026-12-10' });
  await ok('PATCH', `/api/board-items/${item.id}`, { name: 'Brief the fund (demo)', owner_id: other.id, due_date: '2026-12-17', priority: 'critical', group_id: b.groups[1].id });
  const body = (await ok('GET', `/api/board-items/${item.id}`)).updates_list[0].body;
  for (const re of [/Owner: Owner \(demo\) to Other \(demo\)/, /Due: 10 Dec 2026 to 17 Dec 2026/, /Priority: none to Critical/, /Moved: This week to Next/, /Renamed from "Brief \(demo\)"/]) assert.match(body, re);
  await ok('PATCH', `/api/board-items/${item.id}`, { notes: 'Notes only (demo)' });
  assert.equal((await ok('GET', `/api/board-items/${item.id}`)).updates_list.length, 1, 'a notes edit logs nothing');
});

test('an item with a history is deleted only by an admin', async () => {
  const b = await ok('POST', '/api/boards', { name: 'Deletes (demo)' });
  const plain = { ...other, is_admin: 0 }, admin = { ...owner, is_admin: 1 };
  const fresh = await ok('POST', `/api/boards/${b.id}/items`, { name: 'Typo (demo)' });
  await call('DELETE', `/api/board-items/${fresh.id}`, null, '', plain);
  const kept = await ok('POST', `/api/boards/${b.id}/items`, { name: 'Has history (demo)' });
  await ok('POST', `/api/board-items/${kept.id}/updates`, { body: 'Spoke to the fund (demo)', team_member_id: owner.id });
  await rejects(call('DELETE', `/api/board-items/${kept.id}`, null, '', plain), /only an admin/);
  await call('DELETE', `/api/board-items/${kept.id}`, null, '', admin);
  await rejects(call('GET', `/api/board-items/${kept.id}`), /not found/);
});

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApi } from '../src/api.js';
import { toMonday, fromMonday } from '../src/monday.js';
import { checkWrite } from '../src/assistant.js';
import { fakeMonday } from './fake-monday.js';

let api, db, owner, other, M;
const call = (method, path, body, query = '') => api(method, path, new URLSearchParams(query), body);
const ok = async (...a) => (await call(...a)).body;
const rejects = (p, re) => assert.rejects(p, (e) => { assert.match(e.message, re); return true; });

before(async () => {
  db = await openDb({ memory: true });
  M = fakeMonday();
  api = createApi(db, { fetch: M.fetch });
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

test('monday.com link checks the token and never returns it', async () => {
  await rejects(call('POST', '/api/monday/token', { token: 'bad', team_member_id: owner.id }), /refused the token/);
  const r = await ok('POST', '/api/monday/token', { token: 'good', team_member_id: owner.id });
  assert.equal(r.account_name, 'WS');
  const s = await ok('GET', '/api/monday', null, `team_member_id=${owner.id}`);
  assert.equal(s.link.monday_user_name, 'Owner on monday');
  assert.ok(!JSON.stringify(s).includes('good'), 'token never returned');
  const b = await ok('POST', '/api/boards', { name: 'No link (demo)' });
  await rejects(call('POST', `/api/boards/${b.id}/monday`, { team_member_id: other.id }), /Link your monday.com/);
});

test('mirror to monday.com, then sync both ways', async () => {
  const b = await ok('POST', '/api/boards', { name: 'Mirrored (demo)' });
  const a = await ok('POST', `/api/boards/${b.id}/items`, { name: 'Brief UN DESA (demo)', owner_id: owner.id, status: 'working_on_it', due_date: '2026-12-12', priority: 'high' });
  const c = await ok('POST', `/api/boards/${b.id}/items`, { name: 'Second item (demo)', group_id: b.groups[1].id });

  // First sync creates columns, groups and items there.
  let r = await ok('POST', `/api/boards/${b.id}/monday`, { team_member_id: owner.id });
  assert.equal(r.created_there, 2);
  const mid = r.board.monday_board_id;
  const mb = M.S.boards.get(mid);
  assert.deepEqual(['Status', 'Owner', 'Priority', 'Start', 'Due', 'Notes'].every((t) => mb.columns.some((col) => col.title === t)), true);
  assert.ok(['This week', 'Next', 'Done'].every((t) => mb.groups.some((g) => g.title === t)));
  assert.ok(!mb.groups.some((g) => g.title === 'Group Title'), 'the empty starter group is removed');
  assert.ok(!r.board.groups.some((g) => g.name === 'Group Title'), 'and not copied in');
  const remoteA = [...mb.items.values()].find((i) => i.name === 'Brief UN DESA (demo)');
  assert.equal(remoteA.cols[M.S.col(mid, 'Status')].text, 'Working on it');
  assert.equal(JSON.parse(remoteA.cols[M.S.col(mid, 'Owner')].value).personsAndTeams[0].id, 501, 'owner matched on email');
  assert.equal(JSON.parse(remoteA.cols[M.S.col(mid, 'Due')].value).date, '2026-12-12');

  // A sync with nothing changed sends and receives nothing.
  r = await ok('POST', `/api/boards/${b.id}/monday/sync`, { team_member_id: owner.id });
  assert.equal(r.pushed + r.pulled + r.created_here + r.created_there, 0, r.summary);

  // Changed on monday.com: comes here, with an update in the log.
  M.S.edit(mid, remoteA.id, { [M.S.col(mid, 'Status')]: { label: 'Done' }, [M.S.col(mid, 'Due')]: { date: '2026-12-20' } });
  const added = M.S.add(mid, 'Added on monday (demo)');
  r = await ok('POST', `/api/boards/${b.id}/monday/sync`, { team_member_id: owner.id });
  assert.equal(r.pulled, 1);
  assert.equal(r.created_here, 1);
  const localA = r.board.items.find((i) => i.id === a.id);
  assert.equal(localA.status, 'done');
  assert.equal(localA.due_date, '2026-12-20');
  assert.ok(localA.done_at);
  assert.equal(localA.owner_id, owner.id, 'owner kept');
  assert.match((await ok('GET', `/api/board-items/${a.id}`)).updates_list[0].body, /on monday.com/);
  assert.ok(r.board.items.some((i) => i.name === 'Added on monday (demo)'));

  // Changed here: goes there, including a move between groups and a group rename.
  await ok('PATCH', `/api/board-items/${c.id}`, { name: 'Second item renamed (demo)', group_id: b.groups[2].id, notes: 'From the CRM' });
  await ok('PATCH', `/api/board-groups/${b.groups[0].id}`, { name: 'This fortnight' });
  r = await ok('POST', `/api/boards/${b.id}/monday/sync`, { team_member_id: owner.id });
  assert.equal(r.pushed, 1);
  const remoteC = [...mb.items.values()].find((i) => i.name === 'Second item renamed (demo)');
  assert.equal(remoteC.group, mb.groups.find((g) => g.title === 'Done').id);
  assert.equal(JSON.parse(remoteC.cols[M.S.col(mid, 'Notes')].value).text, 'From the CRM');
  assert.ok(mb.groups.some((g) => g.title === 'This fortnight'));

  // Deleted here: archived there. Deleted there and untouched here: removed here.
  await call('DELETE', `/api/board-items/${c.id}`);
  M.S.remove(mid, added);
  r = await ok('POST', `/api/boards/${b.id}/monday/sync`, { team_member_id: owner.id });
  assert.equal(r.archived_there, 1);
  assert.equal(r.removed_here, 1);
  assert.equal(remoteC.state, 'archived');
  assert.ok(!r.board.items.some((i) => i.name === 'Added on monday (demo)'));

  // Unmirror leaves both sides in place.
  await call('DELETE', `/api/boards/${b.id}/monday`);
  const after = await ok('GET', `/api/boards/${b.id}`);
  assert.equal(after.monday_board_id, null);
  assert.ok(after.items.every((i) => i.monday_item_id === null));
  assert.ok(!('monday_columns' in after));
});

test('changed on both sides: the later change wins', async () => {
  const b = await ok('POST', '/api/boards', { name: 'Conflict (demo)' });
  const a = await ok('POST', `/api/boards/${b.id}/items`, { name: 'Contested (demo)' });
  const r = await ok('POST', `/api/boards/${b.id}/monday`, { team_member_id: owner.id });
  const mid = r.board.monday_board_id;
  const remoteId = r.board.items[0].monday_item_id;
  // Local edit is stamped now (real clock, 2026 or later); the stand-in's monday clock is in the past.
  M.S.edit(mid, remoteId, { name: 'Renamed on monday (demo)' });
  await ok('PATCH', `/api/board-items/${a.id}`, { name: 'Renamed here (demo)' });
  const s = await ok('POST', `/api/boards/${b.id}/monday/sync`, { team_member_id: owner.id });
  assert.equal(s.pushed, 1);
  assert.equal(M.S.boards.get(mid).items.get(remoteId).name, 'Renamed here (demo)');
});

test('attach an existing monday.com board by link; one board mirrors once', async () => {
  const id = (await M.fetch('x', { headers: { Authorization: 'good' }, body: JSON.stringify({ query: 'mutation { create_board }', variables: { n: 'Existing' } }) }).then((r) => r.json())).data.create_board.id;
  M.S.add(id, 'Already there (demo)');
  const b = await ok('POST', '/api/boards', { name: 'Attach (demo)' });
  const r = await ok('POST', `/api/boards/${b.id}/monday`, { team_member_id: owner.id, monday_board_id: `https://ws.monday.com/boards/${id}` });
  assert.ok(r.board.items.some((i) => i.name === 'Already there (demo)'));
  assert.ok(r.board.groups.some((g) => g.name === 'Group Title'), 'monday.com groups come across');
  const b2 = await ok('POST', '/api/boards', { name: 'Attach again (demo)' });
  await rejects(call('POST', `/api/boards/${b2.id}/monday`, { team_member_id: owner.id, monday_board_id: id }), /already mirrored/);
});

test('translation keeps unknown owners and clears blanks', () => {
  const cols = { status: 's', owner: 'p', priority: 'pr', start: 'st', due: 'd', notes: 'n' };
  const v = toMonday({ name: 'X', status: 'not_started', priority: null, owner_id: 9, start_date: null, due_date: '2026-12-01', notes: null }, cols, new Map());
  assert.deepEqual(v.s, {});
  assert.ok(!('p' in v), 'an owner with no monday.com account is not cleared there');
  const back = fromMonday({ name: 'X', column_values: [{ id: 'p', value: JSON.stringify({ personsAndTeams: [{ id: 77, kind: 'person' }] }) }] }, cols, new Map());
  assert.ok(!('owner_id' in back), 'a monday.com person not on the team leaves the owner alone');
});

test('archiving a board is admin only and hides it', async () => {
  const b = await ok('POST', '/api/boards', { name: 'To archive (demo)' });
  await call('DELETE', `/api/boards/${b.id}`);
  const list = await ok('GET', '/api/boards');
  assert.ok(!list.boards.some((x) => x.id === b.id));
  await rejects(call('GET', `/api/boards/${b.id}`), /not found/);
});

test('the assistant may add and update items but not delete, sync or mirror', () => {
  checkWrite('POST', '/api/boards/1/items', {});
  checkWrite('PATCH', '/api/board-items/1', {});
  assert.throws(() => checkWrite('POST', '/api/boards/1/monday/sync', {}), /cannot/);
  assert.throws(() => checkWrite('POST', '/api/boards/1/monday', {}), /cannot/);
});

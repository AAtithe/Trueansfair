// Projects: Monday-style work boards held in the CRM (boards, coloured groups, items with status, owner,
// priority, dates, links to stakeholders, follow-ups, outreach messages and milestones, and an update thread
// on each item that doubles as the activity log). No outside service.
import { HttpError, toText, toDate, toInt, oneOf, toTs } from './api.js';
import { NOW } from './db.js';
import { BOARD_STATUS, BOARD_PRIORITY, GROUP_COLOURS, WORKSTREAMS } from './domain.js';

const fail = (msg, status = 422) => { throw new HttpError(status, msg); };

// Board templates. Each builds only from text already in the campaign record: no owners, dates or
// statuses are invented.
// The CRM records an item can link to: [field, table, label].
export const LINKS = [['stakeholder_id', 'stakeholders', 'stakeholder'], ['task_id', 'tasks', 'follow-up'], ['outreach_id', 'outreach_messages', 'outreach message'], ['milestone_id', 'milestones', 'milestone']];

export const TEMPLATES = {
  blank: { label: 'Blank board', groups: [['This week', 'blue'], ['Next', 'purple'], ['Done', 'green']] },
  survey_plan: { label: 'Survey request campaign plan (from the playbook)' },
};

export function registerBoards({ route, db, one, all, run, insert, tx, me, member, actor, adminOnly, playbookPlan = [] }) {

  const getBoard = async (id) => {
    const b = await one('SELECT * FROM boards WHERE id = ? AND archived = 0', id);
    if (!b) fail('Board not found', 404);
    return b;
  };
  const getItem = async (id) => {
    const i = await one('SELECT * FROM board_items WHERE id = ?', id);
    if (!i) fail('Item not found', 404);
    return i;
  };
  const groupOf = async (boardId, groupId) => {
    const g = await one('SELECT * FROM board_groups WHERE id = ? AND board_id = ?', toInt(groupId, 'group_id', { nullable: false }), boardId);
    if (!g) fail('That group is not on this board');
    return g;
  };
  const touchBoard = (id) => run(`UPDATE boards SET updated_at = ${NOW} WHERE id = ?`, id);

  // An item with its links to the rest of the CRM: stakeholder, follow-up, outreach message, milestone.
  const itemSql = `SELECT i.*, m.name AS owner_name, s.name AS stakeholder_name,
      t.title AS task_title, t.done AS task_done, o.subject AS outreach_subject, o.recipient AS outreach_recipient, o.status AS outreach_status,
      ms.title AS milestone_title, ms.status AS milestone_status,
      (SELECT COUNT(*) FROM board_updates u WHERE u.item_id = i.id) AS updates
    FROM board_items i LEFT JOIN team_members m ON m.id = i.owner_id LEFT JOIN stakeholders s ON s.id = i.stakeholder_id
      LEFT JOIN tasks t ON t.id = i.task_id LEFT JOIN outreach_messages o ON o.id = i.outreach_id LEFT JOIN milestones ms ON ms.id = i.milestone_id`;
  const withBoard = (sql) => sql.replace('FROM board_items i', ', b.name AS board_name, g.name AS group_name, g.colour AS group_colour FROM board_items i JOIN boards b ON b.id = i.board_id JOIN board_groups g ON g.id = i.group_id');

  
  async function boardDetail(id) {
    const b = await getBoard(id);
    const groups = await all('SELECT id, name, colour, position FROM board_groups WHERE board_id = ? ORDER BY position, id', id);
    const items = await all(`${itemSql} WHERE i.board_id = ? ORDER BY i.position, i.id`, id);
    return { ...b, groups, items };
  }

  // ---------- item field validation ----------
  async function itemFields(b, existing = {}) {
    const pick = (k) => (b[k] === undefined ? existing[k] ?? null : b[k]);
    const out = {
      name: toText(pick('name'), 'name', { required: true, max: 300 }),
      status: oneOf(pick('status') ?? 'not_started', Object.keys(BOARD_STATUS), 'status'),
      priority: pick('priority') ? oneOf(pick('priority'), Object.keys(BOARD_PRIORITY), 'priority') : null,
      owner_id: b.owner_id === undefined ? existing.owner_id ?? null : (await member(b.owner_id, 'owner_id'))?.id ?? null,
      start_date: toDate(pick('start_date'), 'start_date'),
      due_date: toDate(pick('due_date'), 'due_date'),
      notes: toText(pick('notes'), 'notes', { max: 8000 }),
    };
    for (const [field, table, label] of LINKS) {
      const v = pick(field);
      out[field] = null;
      if (!v) continue;
      const r = await one(`SELECT id FROM ${table} WHERE id = ?`, toInt(v, field));
      if (!r) fail(`Unknown ${label}`);
      out[field] = r.id;
    }
    if (out.start_date && out.due_date && out.start_date > out.due_date) fail('Start date is after the due date');
    return out;
  }

  const closeTask = async (taskId) => {
    if (taskId) await run('UPDATE tasks SET done = 1, done_at = ? WHERE id = ? AND done = 0', toTs(), taskId);
  };
  // Stuck without a named blocker tells nobody what to fix. The reason is required and goes in the log.
  const stuckReason = (body) => toText(body.reason, 'reason', { max: 2000 })
    ?? fail('Say what is blocking it: a stuck item needs a reason (reason)');

  const labelOf = async (table, col, id) => (id ? (await one(`SELECT ${col} AS n FROM ${table} WHERE id = ?`, id))?.n ?? `#${id}` : null);
  async function describeChanges(before, after, blocker) {
    const out = [];
    if (after.status !== before.status) out.push(`Status: ${BOARD_STATUS[before.status]} to ${BOARD_STATUS[after.status]}${blocker ? `. Blocker: ${blocker}` : ''}`);
    if (after.owner_id !== before.owner_id) out.push(`Owner: ${(await labelOf('team_members', 'name', before.owner_id)) ?? 'unassigned'} to ${(await labelOf('team_members', 'name', after.owner_id)) ?? 'unassigned'}`);
    const ukDate = (d) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'none');
    if (after.due_date !== before.due_date) out.push(`Due: ${ukDate(before.due_date)} to ${ukDate(after.due_date)}`);
    if (after.priority !== before.priority) out.push(`Priority: ${BOARD_PRIORITY[before.priority] ?? 'none'} to ${BOARD_PRIORITY[after.priority] ?? 'none'}`);
    if (after.group_id !== before.group_id) out.push(`Moved: ${await labelOf('board_groups', 'name', before.group_id)} to ${await labelOf('board_groups', 'name', after.group_id)}`);
    if (after.name !== before.name) out.push(`Renamed from "${before.name}"`);
    return out;
  }

  const logUpdate = (itemId, memberId, body) => run('INSERT INTO board_updates (item_id, team_member_id, body) VALUES (?,?,?)', itemId, memberId ?? null, body);

  // ---------- boards ----------
  route('GET', '/api/boards', async () => {
    const boards = await all(`SELECT b.id, b.name, b.description, b.workstream, b.owner_id, m.name AS owner_name, b.updated_at, b.created_at,
        (SELECT COUNT(*) FROM board_items i WHERE i.board_id = b.id) AS items,
        (SELECT COUNT(*) FROM board_items i WHERE i.board_id = b.id AND i.status = 'done') AS done,
        (SELECT COUNT(*) FROM board_items i WHERE i.board_id = b.id AND i.status = 'working_on_it') AS working,
        (SELECT COUNT(*) FROM board_items i WHERE i.board_id = b.id AND i.status = 'stuck') AS stuck,
        (SELECT COUNT(*) FROM board_items i WHERE i.board_id = b.id AND i.status <> 'done' AND i.due_date < to_char(now() at time zone 'utc', 'YYYY-MM-DD')) AS overdue
      FROM boards b LEFT JOIN team_members m ON m.id = b.owner_id WHERE b.archived = 0 ORDER BY b.updated_at DESC, b.id DESC`);
    return { boards, templates: Object.fromEntries(Object.entries(TEMPLATES).map(([k, t]) => [k, t.label])) };
  });

  // Everything assigned to one member across all boards: Monday's "My work".
  route('GET', '/api/my-work', async ({ query }) => {
    const m = me() ?? (query.get('team_member_id') ? await member(query.get('team_member_id')) : null);
    if (!m) return [];
    return all(`${withBoard(itemSql)}
      WHERE i.owner_id = ? AND b.archived = 0 AND i.status <> 'done'
      ORDER BY i.due_date IS NULL, i.due_date, i.id LIMIT 300`, m.id);
  });

  route('POST', '/api/boards', async ({ body }) => {
    const template = oneOf(body.template, Object.keys(TEMPLATES), 'template', 'blank');
    const name = toText(body.name, 'name', { required: true, max: 120 });
    const ws = body.workstream ? oneOf(body.workstream, Object.keys(WORKSTREAMS), 'workstream') : null;
    const owner = (await member(body.owner_id, 'owner_id'))?.id ?? null;
    const by = (await actor(body.created_by, 'created_by'))?.id ?? null;
    return tx(async () => {
      const id = await insert('INSERT INTO boards (name, description, workstream, owner_id, created_by) VALUES (?,?,?,?,?)',
        name, toText(body.description, 'description', { max: 2000 }), ws, owner, by);
      if (template === 'survey_plan') {
        if (!playbookPlan.length) fail('The playbook has no campaign plan to build from');
        const g = await insert('INSERT INTO board_groups (board_id, name, colour, position) VALUES (?,?,?,0)', id, 'Campaign plan', 'blue');
        await insert('INSERT INTO board_groups (board_id, name, colour, position) VALUES (?,?,?,1)', id, 'Done', 'green');
        let pos = 0;
        for (const step of playbookPlan) {
          await run('INSERT INTO board_items (board_id, group_id, name, notes, position, created_by) VALUES (?,?,?,?,?,?)', id, g, step.h, step.t, pos++, by);
        }
      } else {
        let pos = 0;
        for (const [n, c] of TEMPLATES.blank.groups) await run('INSERT INTO board_groups (board_id, name, colour, position) VALUES (?,?,?,?)', id, n, c, pos++);
      }
      return { status: 201, body: await boardDetail(id) };
    });
  });

  route('GET', '/api/boards/:id', ({ params }) => boardDetail(params.id));

  route('PATCH', '/api/boards/:id', async ({ params, body }) => {
    const b = await getBoard(params.id);
    await run(`UPDATE boards SET name = ?, description = ?, workstream = ?, owner_id = ?, updated_at = ${NOW} WHERE id = ?`,
      body.name === undefined ? b.name : toText(body.name, 'name', { required: true, max: 120 }),
      body.description === undefined ? b.description : toText(body.description, 'description', { max: 2000 }),
      body.workstream === undefined ? b.workstream : body.workstream ? oneOf(body.workstream, Object.keys(WORKSTREAMS), 'workstream') : null,
      body.owner_id === undefined ? b.owner_id : (await member(body.owner_id, 'owner_id'))?.id ?? null, b.id);
    return boardDetail(b.id);
  });

  // Archive, not delete: its items and updates are the record. Admin only.
  route('DELETE', '/api/boards/:id', async ({ params }) => {
    adminOnly();
    const b = await getBoard(params.id);
    await run(`UPDATE boards SET archived = 1, updated_at = ${NOW} WHERE id = ?`, b.id);
    return { status: 204 };
  });

  // ---------- groups ----------
  route('POST', '/api/boards/:id/groups', async ({ params, body }) => {
    const b = await getBoard(params.id);
    const pos = (await one('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM board_groups WHERE board_id = ?', b.id)).p;
    const id = await insert('INSERT INTO board_groups (board_id, name, colour, position) VALUES (?,?,?,?)', b.id,
      toText(body.name, 'name', { required: true, max: 120 }), oneOf(body.colour, GROUP_COLOURS, 'colour', GROUP_COLOURS[pos % GROUP_COLOURS.length]), pos);
    await touchBoard(b.id);
    return { status: 201, body: await one('SELECT * FROM board_groups WHERE id = ?', id) };
  });

  route('PATCH', '/api/board-groups/:id', async ({ params, body }) => {
    const g = await one('SELECT * FROM board_groups WHERE id = ?', params.id);
    if (!g) fail('Group not found', 404);
    await run('UPDATE board_groups SET name = ?, colour = ?, position = ? WHERE id = ?',
      body.name === undefined ? g.name : toText(body.name, 'name', { required: true, max: 120 }),
      body.colour === undefined ? g.colour : oneOf(body.colour, GROUP_COLOURS, 'colour'),
      body.position === undefined ? g.position : toInt(body.position, 'position', { min: 0, nullable: false }), g.id);
    await touchBoard(g.board_id);
    return one('SELECT * FROM board_groups WHERE id = ?', g.id);
  });

  route('DELETE', '/api/board-groups/:id', async ({ params }) => {
    const g = await one('SELECT * FROM board_groups WHERE id = ?', params.id);
    if (!g) fail('Group not found', 404);
    if ((await one('SELECT COUNT(*) AS n FROM board_items WHERE group_id = ?', g.id)).n) fail('Move or delete the items in this group first');
    if ((await one('SELECT COUNT(*) AS n FROM board_groups WHERE board_id = ?', g.board_id)).n <= 1) fail('A board needs at least one group');
    await run('DELETE FROM board_groups WHERE id = ?', g.id);
    await touchBoard(g.board_id);
    return { status: 204 };
  });

  // ---------- items ----------
  route('POST', '/api/boards/:id/items', async ({ params, body }) => {
    const b = await getBoard(params.id);
    const g = body.group_id ? await groupOf(b.id, body.group_id)
      : await one('SELECT * FROM board_groups WHERE board_id = ? ORDER BY position, id LIMIT 1', b.id);
    const v = await itemFields(body);
    const blocker = v.status === 'stuck' ? stuckReason(body) : null;
    const by = (await actor(body.created_by, 'created_by'))?.id ?? null;
    const pos = (await one('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM board_items WHERE group_id = ?', g.id)).p;
    const id = await insert(`INSERT INTO board_items (board_id, group_id, name, status, priority, owner_id, start_date, due_date, stakeholder_id, task_id, outreach_id, milestone_id, notes, position, created_by, done_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, b.id, g.id, v.name, v.status, v.priority, v.owner_id, v.start_date, v.due_date, v.stakeholder_id, v.task_id, v.outreach_id, v.milestone_id, v.notes, pos, by,
    v.status === 'done' ? toTs() : null);
    if (v.status === 'done') await closeTask(v.task_id);
    if (blocker) await logUpdate(id, by, `Stuck. Blocker: ${blocker}`);
    await touchBoard(b.id);
    return { status: 201, body: await one(`${itemSql} WHERE i.id = ?`, id) };
  });

  route('GET', '/api/board-items/:id', async ({ params }) => {
    const i = await one(`${itemSql} WHERE i.id = ?`, params.id);
    if (!i) fail('Item not found', 404);
    const updates = await all(`SELECT u.*, m.name AS member_name FROM board_updates u LEFT JOIN team_members m ON m.id = u.team_member_id
      WHERE u.item_id = ? ORDER BY u.created_at DESC, u.id DESC`, i.id);
    const board = await one('SELECT id, name FROM boards WHERE id = ?', i.board_id);
    return { ...i, board, updates_list: updates };
  });

  route('PATCH', '/api/board-items/:id', async ({ params, body }) => {
    const i = await getItem(params.id);
    const v = await itemFields(body, i);
    const blocker = v.status === 'stuck' && i.status !== 'stuck' ? stuckReason(body) : null;
    const g = body.group_id === undefined ? { id: i.group_id } : await groupOf(i.board_id, body.group_id);
    const pos = body.position === undefined ? i.position : toInt(body.position, 'position', { min: 0, nullable: false });
    const by = me() ?? (body.updated_by ? await member(body.updated_by, 'updated_by') : null);
    await tx(async () => {
      await run(`UPDATE board_items SET name = ?, status = ?, priority = ?, owner_id = ?, start_date = ?, due_date = ?, stakeholder_id = ?, task_id = ?, outreach_id = ?,
          milestone_id = ?, notes = ?, group_id = ?, position = ?, done_at = ?, updated_at = ? WHERE id = ?`,
      v.name, v.status, v.priority, v.owner_id, v.start_date, v.due_date, v.stakeholder_id, v.task_id, v.outreach_id, v.milestone_id, v.notes, g.id, pos,
      v.status === 'done' ? i.done_at ?? toTs() : null, toTs(), i.id);
      // The activity log: every change to who, what state, when and where, so the board is its own audit trail.
      const changes = await describeChanges(i, { ...v, group_id: g.id }, blocker);
      if (changes.length) await logUpdate(i.id, by?.id, changes.join('\n'));
      // The linked follow-up moves with the item: done closes it, reopening reopens it.
      if (v.status !== i.status && v.status === 'done') await closeTask(v.task_id);
      if (v.status !== i.status && i.status === 'done' && v.task_id) await run('UPDATE tasks SET done = 0, done_at = NULL WHERE id = ?', v.task_id);
      await touchBoard(i.board_id);
    });
    return one(`${itemSql} WHERE i.id = ?`, i.id);
  });

  route('DELETE', '/api/board-items/:id', async ({ params }) => {
    const i = await getItem(params.id);
    // Once an item has a history it is part of the record: only an admin deletes it. Everyone else marks it done.
    if ((await one('SELECT COUNT(*) AS n FROM board_updates WHERE item_id = ?', i.id)).n && me() && !me().is_admin) {
      fail('This item has a history of updates, so only an admin can delete it. Mark it done instead.', 403);
    }
    await tx(async () => {
      await run('DELETE FROM board_items WHERE id = ?', i.id);
      await touchBoard(i.board_id);
    });
    return { status: 204 };
  });

  route('POST', '/api/board-items/:id/updates', async ({ body, params }) => {
    const i = await getItem(params.id);
    const by = await actor(body.team_member_id, 'team_member_id');
    const id = await insert('INSERT INTO board_updates (item_id, team_member_id, body) VALUES (?,?,?)', i.id, by?.id ?? null, toText(body.body, 'body', { required: true, max: 8000 }));
    return { status: 201, body: await one('SELECT * FROM board_updates WHERE id = ?', id) };
  });

  // Items linked to one CRM record, for that record's screen: ?stakeholder_id=, ?task_id=, ?outreach_id= or ?milestone_id=.
  route('GET', '/api/board-items', async ({ query }) => {
    const given = LINKS.filter(([f]) => query.get(f));
    if (given.length !== 1) fail(`Give one of: ${LINKS.map(([f]) => f).join(', ')}`);
    const [field] = given[0];
    return all(`${withBoard(itemSql)}
      WHERE i.${field} = ? AND b.archived = 0 ORDER BY i.status = 'done', i.due_date IS NULL, i.due_date, i.id`, toInt(query.get(field), field, { nullable: false }));
  });
}

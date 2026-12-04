// Projects: Monday-style work boards (boards, coloured groups, items with status, owner, priority and
// dates, and an update thread on each item), plus the two-way mirror to monday.com.
import { HttpError, toText, toDate, toInt, oneOf, toTs, parseTs } from './api.js';
import { NOW } from './db.js';
import { BOARD_STATUS, BOARD_PRIORITY, GROUP_COLOURS, WORKSTREAMS } from './domain.js';
import { mondayClient, COLUMNS, toMonday, fromMonday } from './monday.js';

const fail = (msg, status = 422) => { throw new HttpError(status, msg); };
const PUSH_PER_REQUEST = 40; // monday.com writes per sync request; the screen repeats until done
const LOCK_MINUTES = 2;

// Board templates. Each builds only from text already in the campaign record: no owners, dates or
// statuses are invented.
export const TEMPLATES = {
  blank: { label: 'Blank board', groups: [['This week', 'blue'], ['Next', 'purple'], ['Done', 'green']] },
  survey_plan: { label: 'Survey request campaign plan (from the playbook)' },
};

export function registerBoards({ route, db, one, all, run, insert, tx, me, member, actor, adminOnly, fetch: f = globalThis.fetch, playbookPlan = [] }) {
  const who = async (query, body) => me() ?? (await member(body?.team_member_id ?? query?.get?.('team_member_id'), 'team_member_id'))
    ?? fail('Choose who you are working as first', 400);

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

  const itemSql = `SELECT i.*, m.name AS owner_name, s.name AS stakeholder_name,
      (SELECT COUNT(*) FROM board_updates u WHERE u.item_id = i.id) AS updates
    FROM board_items i LEFT JOIN team_members m ON m.id = i.owner_id LEFT JOIN stakeholders s ON s.id = i.stakeholder_id`;

  const publicBoard = ({ monday_columns, monday_lock_until, ...b }) => b;

  async function boardDetail(id) {
    const b = await getBoard(id);
    const groups = await all('SELECT id, name, colour, position, monday_group_id FROM board_groups WHERE board_id = ? ORDER BY position, id', id);
    const items = await all(`${itemSql} WHERE i.board_id = ? ORDER BY i.position, i.id`, id);
    return { ...publicBoard(b), groups, items };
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
      stakeholder_id: null,
      notes: toText(pick('notes'), 'notes', { max: 8000 }),
    };
    const sid = pick('stakeholder_id');
    if (sid) {
      const s = await one('SELECT id FROM stakeholders WHERE id = ?', toInt(sid, 'stakeholder_id'));
      if (!s) fail('Unknown stakeholder');
      out.stakeholder_id = s.id;
    }
    if (out.start_date && out.due_date && out.start_date > out.due_date) fail('Start date is after the due date');
    return out;
  }

  const logUpdate = (itemId, memberId, body) => run('INSERT INTO board_updates (item_id, team_member_id, body) VALUES (?,?,?)', itemId, memberId ?? null, body);

  // ---------- boards ----------
  route('GET', '/api/boards', async () => {
    const boards = await all(`SELECT b.id, b.name, b.description, b.workstream, b.owner_id, m.name AS owner_name, b.monday_board_id,
        b.monday_synced_at, b.updated_at, b.created_at,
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
    return all(`${itemSql.replace('FROM board_items i', ', b.name AS board_name, g.name AS group_name, g.colour AS group_colour FROM board_items i JOIN boards b ON b.id = i.board_id JOIN board_groups g ON g.id = i.group_id')}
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

  // Archive, not delete: items may be referenced in updates and on monday.com. Admin only.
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
    const by = (await actor(body.created_by, 'created_by'))?.id ?? null;
    const pos = (await one('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM board_items WHERE group_id = ?', g.id)).p;
    const id = await insert(`INSERT INTO board_items (board_id, group_id, name, status, priority, owner_id, start_date, due_date, stakeholder_id, notes, position, created_by, done_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, b.id, g.id, v.name, v.status, v.priority, v.owner_id, v.start_date, v.due_date, v.stakeholder_id, v.notes, pos, by,
    v.status === 'done' ? toTs() : null);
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
    const g = body.group_id === undefined ? { id: i.group_id } : await groupOf(i.board_id, body.group_id);
    const pos = body.position === undefined ? i.position : toInt(body.position, 'position', { min: 0, nullable: false });
    const by = me() ?? (body.updated_by ? await member(body.updated_by, 'updated_by') : null);
    await tx(async () => {
      await run(`UPDATE board_items SET name = ?, status = ?, priority = ?, owner_id = ?, start_date = ?, due_date = ?, stakeholder_id = ?, notes = ?,
          group_id = ?, position = ?, done_at = ?, updated_at = ?, rev = rev + 1 WHERE id = ?`,
      v.name, v.status, v.priority, v.owner_id, v.start_date, v.due_date, v.stakeholder_id, v.notes, g.id, pos,
      v.status === 'done' ? i.done_at ?? toTs() : null, toTs(), i.id);
      // Monday's activity log, for the change that matters most.
      if (v.status !== i.status) await logUpdate(i.id, by?.id, `Status: ${BOARD_STATUS[i.status]} to ${BOARD_STATUS[v.status]}`);
      await touchBoard(i.board_id);
    });
    return one(`${itemSql} WHERE i.id = ?`, i.id);
  });

  route('DELETE', '/api/board-items/:id', async ({ params }) => {
    const i = await getItem(params.id);
    await tx(async () => {
      if (i.monday_item_id) await run('INSERT INTO monday_tombstones (monday_item_id, board_id) VALUES (?,?) ON CONFLICT DO NOTHING', i.monday_item_id, i.board_id);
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

  // ---------- monday.com link ----------
  route('GET', '/api/monday', async ({ query }) => {
    const m = me() ?? (query.get('team_member_id') ? await member(query.get('team_member_id')) : null);
    const link = m ? await one('SELECT monday_user_name, account_name, linked_at FROM monday_links WHERE team_member_id = ?', m.id) : null;
    const links = await all('SELECT t.name, l.monday_user_name, l.account_name, l.linked_at FROM monday_links l JOIN team_members t ON t.id = l.team_member_id ORDER BY t.name');
    return { link: link ?? null, links };
  });

  route('POST', '/api/monday/token', async ({ query, body }) => {
    const m = await who(query, body);
    const token = toText(body.token, 'token', { required: true, max: 2000 });
    const u = await mondayClient({ token, fetch: f }).me();
    await run(`INSERT INTO monday_links (team_member_id, access_token, monday_user_id, monday_user_name, account_name) VALUES (?,?,?,?,?)
      ON CONFLICT (team_member_id) DO UPDATE SET access_token = EXCLUDED.access_token, monday_user_id = EXCLUDED.monday_user_id,
        monday_user_name = EXCLUDED.monday_user_name, account_name = EXCLUDED.account_name, linked_at = ${NOW}`,
    m.id, token, String(u.id), u.name ?? null, u.account?.name ?? null);
    return { linked: true, monday_user_name: u.name ?? null, account_name: u.account?.name ?? null };
  });

  route('DELETE', '/api/monday/link', async ({ query, body }) => {
    const m = await who(query, body);
    await run('DELETE FROM monday_links WHERE team_member_id = ?', m.id);
    return { status: 204 };
  });

  async function clientFor(m) {
    const link = await one('SELECT access_token FROM monday_links WHERE team_member_id = ?', m.id);
    if (!link) fail('Link your monday.com account on the Projects screen first', 409);
    return mondayClient({ token: link.access_token, fetch: f });
  }

  // ---------- the mirror ----------
  const boardIdFrom = (v) => {
    const s = String(v ?? '').trim();
    const m = s.match(/\/boards\/(\d+)/) ?? s.match(/^(\d+)$/);
    if (!m) fail('Not a monday.com board id or link');
    return m[1];
  };

  // Mirror a board: create a new monday.com board, or attach an existing one by id or link.
  route('POST', '/api/boards/:id/monday', async ({ params, query, body }) => {
    const b = await getBoard(params.id);
    if (b.monday_board_id) fail('This board is already mirrored to monday.com');
    const m = await who(query, body);
    const client = await clientFor(m);
    const mondayId = body.monday_board_id ? (await client.board(boardIdFrom(body.monday_board_id))).id
      : await client.createBoard(b.name, oneOf(body.kind, ['public', 'private', 'share'], 'kind', 'public'));
    // A board created here arrives with monday.com's empty starter group; it is removed, not copied in.
    const starter = body.monday_board_id ? [] : (await client.board(mondayId)).groups.map((g) => g.id);
    if (await one('SELECT id FROM boards WHERE monday_board_id = ? AND archived = 0', String(mondayId))) fail('That monday.com board is already mirrored by another board');
    await run(`UPDATE boards SET monday_board_id = ?, monday_columns = NULL, monday_linked_by = ?, monday_sync_status = 'Mirrored, first sync pending', updated_at = ${NOW} WHERE id = ?`, String(mondayId), m.id, b.id);
    return sync(await getBoard(b.id), client, { starter });
  });

  // Stop mirroring. Nothing is deleted on either side.
  route('DELETE', '/api/boards/:id/monday', async ({ params }) => {
    const b = await getBoard(params.id);
    await tx(async () => {
      await run('UPDATE boards SET monday_board_id = NULL, monday_columns = NULL, monday_linked_by = NULL, monday_synced_at = NULL, monday_sync_status = NULL, monday_lock_until = NULL WHERE id = ?', b.id);
      await run('UPDATE board_groups SET monday_group_id = NULL, monday_title = NULL WHERE board_id = ?', b.id);
      await run('UPDATE board_items SET monday_item_id = NULL, monday_pushed_rev = NULL, monday_seen_at = NULL WHERE board_id = ?', b.id);
      await run('DELETE FROM monday_tombstones WHERE board_id = ?', b.id);
    });
    return { status: 204 };
  });

  route('POST', '/api/boards/:id/monday/sync', async ({ params, query, body }) => {
    const b = await getBoard(params.id);
    if (!b.monday_board_id) fail('This board is not mirrored to monday.com', 409);
    return sync(b, await clientFor(await who(query, body)));
  });

  // Two-way sync. Rules (docs/context/03-decisions.md, 4 December 2026, Projects):
  //  - changed on one side only: that side wins;
  //  - changed on both: the later change wins;
  //  - removed on monday.com: removed here, unless changed here since the last sync (then re-sent);
  //  - deleted here: archived on monday.com.
  async function sync(board, client, { starter = [] } = {}) {
    const lock = await one(`UPDATE boards SET monday_lock_until = to_char((now() at time zone 'utc') + interval '${LOCK_MINUTES} minutes', 'YYYY-MM-DD HH24:MI:SS')
      WHERE id = ? AND (monday_lock_until IS NULL OR monday_lock_until < ${NOW}) RETURNING id`, board.id);
    if (!lock) fail('A sync of this board is already running. Try again in a moment.', 409);
    const counts = { pushed: 0, pulled: 0, created_there: 0, created_here: 0, removed_here: 0, archived_there: 0 };
    let remaining = 0;
    try {
      const mb = await client.board(board.monday_board_id);
      // Columns: reuse ones with the right title and type, create the rest.
      const cols = JSON.parse(board.monday_columns || '{}');
      const live = new Set(mb.columns.map((c) => c.id));
      for (const [k, spec] of Object.entries(COLUMNS)) {
        if (cols[k] && live.has(cols[k])) continue;
        const found = mb.columns.find((c) => c.title.toLowerCase() === spec.title.toLowerCase() && c.type === spec.type);
        cols[k] = found ? found.id : await client.createColumn(board.monday_board_id, spec.title, spec.type);
      }
      await run('UPDATE boards SET monday_columns = ? WHERE id = ?', JSON.stringify(cols), board.id);

      // People: matched on email address.
      const team = await all('SELECT id, lower(email) AS email FROM team_members WHERE email IS NOT NULL');
      const users = await client.users();
      const byEmail = new Map(users.filter((u) => u.email).map((u) => [u.email.toLowerCase(), String(u.id)]));
      const mondayUserByMember = new Map(team.filter((t) => byEmail.has(t.email)).map((t) => [t.id, byEmail.get(t.email)]));
      const memberByMondayUser = new Map([...mondayUserByMember].map(([k, v]) => [v, k]));

      // Groups both ways. A rename wins on the side that changed since the last sync.
      if (starter.length) {
        const used = new Set((await client.items(board.monday_board_id)).map((mi) => mi.group?.id));
        for (const gid of starter.filter((g) => !used.has(g))) {
          await client.deleteGroup(board.monday_board_id, gid).catch(() => {}); // monday.com refuses to delete a board's last group
          mb.groups = mb.groups.filter((g) => g.id !== gid);
        }
      }
      const remoteGroups = new Map(mb.groups.map((g) => [g.id, g]));
      const groups = await all('SELECT * FROM board_groups WHERE board_id = ? ORDER BY position, id', board.id);
      for (const g of groups) {
        const rg = g.monday_group_id && remoteGroups.get(g.monday_group_id);
        if (!rg) {
          const gid = await client.createGroup(board.monday_board_id, g.name);
          await run('UPDATE board_groups SET monday_group_id = ?, monday_title = ? WHERE id = ?', gid, g.name, g.id);
          g.monday_group_id = gid;
        } else if (rg.title !== g.monday_title) {
          await run('UPDATE board_groups SET name = ?, monday_title = ? WHERE id = ?', rg.title, rg.title, g.id);
        } else if (g.name !== g.monday_title) {
          await client.renameGroup(board.monday_board_id, g.monday_group_id, g.name);
          await run('UPDATE board_groups SET monday_title = ? WHERE id = ?', g.name, g.id);
        }
        remoteGroups.delete(g.monday_group_id);
      }
      let gpos = groups.length;
      for (const rg of remoteGroups.values()) {
        await run('INSERT INTO board_groups (board_id, name, colour, position, monday_group_id, monday_title) VALUES (?,?,?,?,?,?)',
          board.id, rg.title, GROUP_COLOURS[gpos % GROUP_COLOURS.length], gpos++, rg.id, rg.title);
      }
      const localGroupByMonday = new Map((await all('SELECT id, monday_group_id FROM board_groups WHERE board_id = ?', board.id)).map((g) => [g.monday_group_id, g.id]));
      const mondayGroupByLocal = new Map([...localGroupByMonday].map(([k, v]) => [v, k]));

      // Deleted here: archive there.
      for (const t of await all('SELECT monday_item_id FROM monday_tombstones WHERE board_id = ?', board.id)) {
        await client.archiveItem(t.monday_item_id).catch(() => {}); // already gone there is fine
        await run('DELETE FROM monday_tombstones WHERE monday_item_id = ?', t.monday_item_id);
        counts.archived_there++;
      }

      const remote = new Map((await client.items(board.monday_board_id)).filter((mi) => !mi.state || mi.state === 'active').map((mi) => [String(mi.id), mi]));
      const items = await all('SELECT * FROM board_items WHERE board_id = ? ORDER BY id', board.id);
      let writes = 0;
      const canWrite = () => (writes < PUSH_PER_REQUEST ? (writes++, true) : (remaining++, false));

      const applyRemote = async (item, mi) => {
        const v = fromMonday(mi, cols, memberByMondayUser);
        const merged = { ...item, ...v };
        const gid = localGroupByMonday.get(mi.group?.id) ?? item.group_id;
        const stamp = toTs();
        await run(`UPDATE board_items SET name = ?, status = ?, priority = ?, owner_id = ?, start_date = ?, due_date = ?, notes = ?, group_id = ?,
            done_at = ?, updated_at = ?, rev = rev + 1, monday_pushed_rev = rev + 1, monday_seen_at = ? WHERE id = ?`,
        merged.name, merged.status, merged.priority, merged.owner_id, merged.start_date, merged.due_date, merged.notes, gid,
        merged.status === 'done' ? item.done_at ?? stamp : null, stamp, mi.updated_at ?? null, item.id);
        if (merged.status !== item.status) await logUpdate(item.id, null, `Status: ${BOARD_STATUS[item.status]} to ${BOARD_STATUS[merged.status]} (on monday.com)`);
      };

      const pushNew = async (item) => {
        if (!canWrite()) return;
        const created = await client.createItem(board.monday_board_id, mondayGroupByLocal.get(item.group_id), item.name, toMonday(item, cols, mondayUserByMember));
        await run('UPDATE board_items SET monday_item_id = ?, monday_pushed_rev = ?, monday_seen_at = ? WHERE id = ?', String(created.id), item.rev, created.updated_at ?? null, item.id);
        counts.created_there++;
      };

      for (const item of items) {
        if (!item.monday_item_id) { await pushNew(item); continue; }
        const mi = remote.get(item.monday_item_id);
        remote.delete(item.monday_item_id);
        const localChanged = item.rev !== item.monday_pushed_rev;
        if (!mi) {
          if (localChanged) {
            await run('UPDATE board_items SET monday_item_id = NULL WHERE id = ?', item.id);
            await pushNew({ ...item, monday_item_id: null });
          } else {
            await run('DELETE FROM board_items WHERE id = ?', item.id);
            counts.removed_here++;
          }
          continue;
        }
        const remoteChanged = (mi.updated_at ?? null) !== item.monday_seen_at;
        if (remoteChanged && (!localChanged || parseTs(mi.updated_at) >= parseTs(item.updated_at))) {
          await applyRemote(item, mi);
          counts.pulled++;
        } else if (localChanged) {
          if (!canWrite()) continue;
          let r = await client.updateItem(board.monday_board_id, item.monday_item_id, toMonday(item, cols, mondayUserByMember));
          const target = mondayGroupByLocal.get(item.group_id);
          if (target && mi.group?.id !== target) r = (await client.moveItem(item.monday_item_id, target)) ?? r;
          await run('UPDATE board_items SET monday_pushed_rev = ?, monday_seen_at = ? WHERE id = ?', item.rev, r?.updated_at ?? null, item.id);
          counts.pushed++;
        }
      }

      // New on monday.com: create here.
      for (const mi of remote.values()) {
        const v = fromMonday(mi, cols, memberByMondayUser);
        const gid = localGroupByMonday.get(mi.group?.id) ?? (await one('SELECT id FROM board_groups WHERE board_id = ? ORDER BY position, id LIMIT 1', board.id)).id;
        const pos = (await one('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM board_items WHERE group_id = ?', gid)).p;
        const stamp = toTs();
        const status = v.status ?? 'not_started';
        await run(`INSERT INTO board_items (board_id, group_id, name, status, priority, owner_id, start_date, due_date, notes, position, done_at,
            monday_item_id, rev, monday_pushed_rev, monday_seen_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,0,?,?)`,
        board.id, gid, v.name || 'Untitled', status, v.priority ?? null, v.owner_id ?? null, v.start_date ?? null, v.due_date ?? null, v.notes ?? null,
        pos, status === 'done' ? stamp : null, String(mi.id), mi.updated_at ?? null, stamp);
        counts.created_here++;
      }

      const summary = `${counts.pushed + counts.created_there} sent, ${counts.pulled + counts.created_here} received${counts.removed_here ? `, ${counts.removed_here} removed (deleted on monday.com)` : ''}${counts.archived_there ? `, ${counts.archived_there} archived on monday.com` : ''}${remaining ? `, ${remaining} still to send` : ''}`;
      await run(`UPDATE boards SET monday_synced_at = ${NOW}, monday_sync_status = ?, monday_lock_until = NULL WHERE id = ?`, summary, board.id);
      return { ...counts, remaining, summary, board: await boardDetail(board.id), url: mb.url ?? null };
    } catch (err) {
      await run('UPDATE boards SET monday_sync_status = ?, monday_lock_until = NULL WHERE id = ?', `Failed: ${err.message}`.slice(0, 300), board.id);
      throw err;
    }
  }
}

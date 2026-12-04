// monday.com connector. Each member links their own monday.com account with a personal API token
// (monday.com: avatar, Developers, My access tokens). A Projects board can then be mirrored to a
// monday.com board: the CRM creates the board, groups and columns there, and Sync keeps the two in step
// both ways. Nothing is configured in Vercel. Docs: https://developer.monday.com/api-reference/docs/authentication
import { HttpError } from './api.js';

export const ENDPOINT = 'https://api.monday.com/v2';

// The columns the mirror keeps on the monday.com board, by our field name.
export const COLUMNS = {
  status: { title: 'Status', type: 'status' },
  owner: { title: 'Owner', type: 'people' },
  priority: { title: 'Priority', type: 'status' },
  start: { title: 'Start', type: 'date' },
  due: { title: 'Due', type: 'date' },
  notes: { title: 'Notes', type: 'long_text' },
};

const ITEM_FIELDS = 'id name updated_at state group { id title } column_values { id text value }';

export function mondayClient({ token, fetch: f = globalThis.fetch }) {
  if (!token) throw new HttpError(409, 'Link your monday.com account first');

  async function gql(query, variables = {}) {
    let res;
    try {
      res = await f(ENDPOINT, {
        method: 'POST',
        headers: { Authorization: token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables }),
      });
    } catch {
      throw new HttpError(502, 'Could not reach monday.com');
    }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 || res.status === 403) throw new HttpError(409, 'monday.com refused the token. Link your account again with a current token.');
    if (res.status === 429) throw new HttpError(429, 'monday.com rate limit reached. Try again in a minute.');
    const msg = data.errors?.map((e) => e.message).join('; ') || data.error_message;
    if (!res.ok || msg) throw new HttpError(502, `monday.com: ${msg || `request failed (${res.status})`}`);
    return data.data;
  }

  return {
    gql,
    async me() {
      const d = await gql('query { me { id name email account { name } } }');
      return d.me;
    },
    async users() {
      const d = await gql('query { users(limit: 500) { id email } }');
      return d.users ?? [];
    },
    async board(boardId) {
      const d = await gql('query ($b: [ID!]) { boards(ids: $b) { id name url groups { id title } columns { id title type } } }', { b: [String(boardId)] });
      const b = d.boards?.[0];
      if (!b) throw new HttpError(404, 'That monday.com board was not found, or your token cannot see it');
      return b;
    },
    async createBoard(name, kind = 'public') {
      const d = await gql('mutation ($n: String!, $k: BoardKind!) { create_board(board_name: $n, board_kind: $k) { id } }', { n: name, k: kind });
      return d.create_board.id;
    },
    async createColumn(boardId, title, type) {
      const d = await gql('mutation ($b: ID!, $t: String!, $c: ColumnType!) { create_column(board_id: $b, title: $t, column_type: $c) { id } }', { b: String(boardId), t: title, c: type });
      return d.create_column.id;
    },
    async createGroup(boardId, name) {
      const d = await gql('mutation ($b: ID!, $n: String!) { create_group(board_id: $b, group_name: $n) { id } }', { b: String(boardId), n: name });
      return d.create_group.id;
    },
    async deleteGroup(boardId, groupId) {
      await gql('mutation ($b: ID!, $g: String!) { delete_group(board_id: $b, group_id: $g) { id } }', { b: String(boardId), g: groupId });
    },
    async renameGroup(boardId, groupId, name) {
      await gql('mutation ($b: ID!, $g: String!, $v: String!) { update_group(board_id: $b, group_id: $g, group_attribute: title, new_value: $v) { id } }', { b: String(boardId), g: groupId, v: name });
    },
    // Every item on the board, following the cursor.
    async items(boardId) {
      const out = [];
      let d = await gql(`query ($b: [ID!]) { boards(ids: $b) { items_page(limit: 100) { cursor items { ${ITEM_FIELDS} } } } }`, { b: [String(boardId)] });
      let page = d.boards?.[0]?.items_page;
      for (let i = 0; page && i < 50; i++) {
        out.push(...page.items);
        if (!page.cursor) break;
        d = await gql(`query ($c: String!) { next_items_page(limit: 100, cursor: $c) { cursor items { ${ITEM_FIELDS} } } }`, { c: page.cursor });
        page = d.next_items_page;
      }
      return out;
    },
    async createItem(boardId, groupId, name, values) {
      const d = await gql(`mutation ($b: ID!, $g: String, $n: String!, $v: JSON) {
        create_item(board_id: $b, group_id: $g, item_name: $n, column_values: $v, create_labels_if_missing: true) { id updated_at } }`,
      { b: String(boardId), g: groupId, n: name, v: JSON.stringify(values) });
      return d.create_item;
    },
    async updateItem(boardId, itemId, values) {
      const d = await gql(`mutation ($b: ID!, $i: ID!, $v: JSON!) {
        change_multiple_column_values(board_id: $b, item_id: $i, column_values: $v, create_labels_if_missing: true) { id updated_at } }`,
      { b: String(boardId), i: String(itemId), v: JSON.stringify(values) });
      return d.change_multiple_column_values;
    },
    async moveItem(itemId, groupId) {
      const d = await gql('mutation ($i: ID!, $g: String!) { move_item_to_group(item_id: $i, group_id: $g) { id updated_at } }', { i: String(itemId), g: groupId });
      return d.move_item_to_group;
    },
    async archiveItem(itemId) {
      await gql('mutation ($i: ID!) { archive_item(item_id: $i) { id } }', { i: String(itemId) });
    },
  };
}

// ---------- translation between a CRM item and monday.com column values ----------

const STATUS_TO_LABEL = { working_on_it: 'Working on it', stuck: 'Stuck', done: 'Done' };
const LABEL_TO_STATUS = { 'working on it': 'working_on_it', stuck: 'stuck', done: 'done' };
const PRIORITY_TO_LABEL = { low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical' };

export function toMonday(item, cols, mondayUserByMember) {
  const v = { name: item.name };
  if (cols.status) v[cols.status] = item.status && STATUS_TO_LABEL[item.status] ? { label: STATUS_TO_LABEL[item.status] } : {};
  if (cols.priority) v[cols.priority] = item.priority ? { label: PRIORITY_TO_LABEL[item.priority] } : {};
  if (cols.start) v[cols.start] = item.start_date ? { date: item.start_date } : {};
  if (cols.due) v[cols.due] = item.due_date ? { date: item.due_date } : {};
  if (cols.notes) v[cols.notes] = { text: item.notes ?? '' };
  if (cols.owner) {
    const uid = item.owner_id ? mondayUserByMember.get(item.owner_id) : null;
    // An owner with no monday.com account is left as it is there, not cleared.
    if (uid) v[cols.owner] = { personsAndTeams: [{ id: Number(uid), kind: 'person' }] };
    else if (!item.owner_id) v[cols.owner] = {};
  }
  return v;
}

const parse = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };

// The CRM fields a monday.com item carries. Only fields with a mapped column are returned.
export function fromMonday(mi, cols, memberByMondayUser) {
  const byId = Object.fromEntries((mi.column_values ?? []).map((c) => [c.id, c]));
  const out = { name: mi.name };
  if (cols.status && byId[cols.status]) out.status = LABEL_TO_STATUS[String(byId[cols.status].text ?? '').toLowerCase()] ?? 'not_started';
  if (cols.priority && byId[cols.priority]) {
    const p = String(byId[cols.priority].text ?? '').toLowerCase();
    out.priority = PRIORITY_TO_LABEL[p] ? p : null;
  }
  const date = (k) => (cols[k] && byId[cols[k]] ? parse(byId[cols[k]].value)?.date ?? null : undefined);
  const s = date('start'); if (s !== undefined) out.start_date = s;
  const d = date('due'); if (d !== undefined) out.due_date = d;
  if (cols.notes && byId[cols.notes]) out.notes = parse(byId[cols.notes].value)?.text ?? (byId[cols.notes].text || null);
  if (cols.owner && byId[cols.owner]) {
    const people = parse(byId[cols.owner].value)?.personsAndTeams ?? [];
    const person = people.find((p) => p.kind === 'person');
    // Someone on monday.com who is not on the campaign team leaves the CRM owner as it is.
    if (!person) out.owner_id = null;
    else if (memberByMondayUser.has(String(person.id))) out.owner_id = memberByMondayUser.get(String(person.id));
  }
  return out;
}

// A stand-in for api.monday.com: boards, groups, columns, items and users in memory. Records calls.
export function fakeMonday() {
  let clock = Date.parse('2026-01-01T09:00:00Z'); // in the past, so a local edit made now is the later change
  const tick = () => new Date((clock += 1000)).toISOString().replace(/\.\d+Z$/, 'Z');
  let seq = 1000;
  const S = { boards: new Map(), users: [{ id: 501, email: 'o@example.com' }, { id: 502, email: 'stranger@example.com' }], calls: [], token: 'good' };
  const label = (v) => (v && v.label ? v.label : '');
  const setCols = (item, board, values) => {
    for (const [k, v] of Object.entries(values)) {
      if (k === 'name') { item.name = v; continue; }
      const col = board.columns.find((c) => c.id === k);
      if (!col) throw new Error(`no column ${k}`);
      let text = '';
      if (col.type === 'status') text = label(v);
      if (col.type === 'date') text = v?.date ?? '';
      if (col.type === 'long_text') text = v?.text ?? '';
      if (col.type === 'people') text = v?.personsAndTeams?.length ? 'someone' : '';
      item.cols[k] = { text, value: v && Object.keys(v).length ? JSON.stringify(v) : null };
    }
    item.updated_at = tick();
  };
  const view = (it) => ({ id: it.id, name: it.name, updated_at: it.updated_at, state: it.state, group: { id: it.group, title: '' },
    column_values: Object.entries(it.cols).map(([id, c]) => ({ id, ...c })) });
  const fetch = async (url, opts) => {
    const { query, variables: v } = JSON.parse(opts.body);
    S.calls.push(query.match(/\{\s*(\w+)/)[1]);
    const json = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
    if (opts.headers.Authorization !== S.token) return json({ errors: [{ message: 'Not Authenticated' }] }, 401);
    if (/\{ me \{/.test(query)) return json({ data: { me: { id: 501, name: 'Owner on monday', account: { name: 'WS' } } } });
    if (/users\(/.test(query)) return json({ data: { users: S.users } });
    if (/create_board/.test(query)) {
      const id = String(++seq);
      S.boards.set(id, { id, name: v.n, groups: [{ id: 'topics', title: 'Group Title' }], columns: [{ id: 'name', title: 'Name', type: 'name' }], items: new Map() });
      return json({ data: { create_board: { id } } });
    }
    if (/create_column/.test(query)) {
      const b = S.boards.get(v.b); const id = `${v.c}_${++seq}`;
      b.columns.push({ id, title: v.t, type: v.c });
      return json({ data: { create_column: { id } } });
    }
    if (/create_group/.test(query)) { const b = S.boards.get(v.b); const id = `g${++seq}`; b.groups.push({ id, title: v.n }); return json({ data: { create_group: { id } } }); }
    if (/delete_group/.test(query)) { const b = S.boards.get(v.b); b.groups = b.groups.filter((g) => g.id !== v.g); return json({ data: { delete_group: { id: v.g } } }); }
    if (/update_group/.test(query)) { S.boards.get(v.b).groups.find((g) => g.id === v.g).title = v.v; return json({ data: { update_group: { id: v.g } } }); }
    if (/create_item/.test(query)) {
      const b = S.boards.get(v.b); const id = String(++seq);
      const it = { id, name: v.n, group: v.g ?? b.groups[0].id, cols: {}, state: 'active' };
      b.items.set(id, it); setCols(it, b, JSON.parse(v.v ?? '{}'));
      return json({ data: { create_item: { id, updated_at: it.updated_at } } });
    }
    if (/change_multiple_column_values/.test(query)) {
      const b = S.boards.get(v.b); const it = b.items.get(v.i); setCols(it, b, JSON.parse(v.v));
      return json({ data: { change_multiple_column_values: { id: it.id, updated_at: it.updated_at } } });
    }
    if (/move_item_to_group/.test(query)) {
      for (const b of S.boards.values()) { const it = b.items.get(v.i); if (it) { it.group = v.g; it.updated_at = tick(); return json({ data: { move_item_to_group: { id: it.id, updated_at: it.updated_at } } }); } }
    }
    if (/archive_item/.test(query)) { for (const b of S.boards.values()) b.items.get(v.i) && (b.items.get(v.i).state = 'archived'); return json({ data: { archive_item: { id: v.i } } }); }
    if (/items_page/.test(query)) {
      const b = S.boards.get(v.b[0]);
      return json({ data: { boards: [{ items_page: { cursor: null, items: [...b.items.values()].filter((i) => i.state === 'active').map(view) } }] } });
    }
    if (/boards\(ids/.test(query)) {
      const b = S.boards.get(v.b[0]);
      return json({ data: { boards: b ? [{ id: b.id, name: b.name, url: `https://ws.monday.com/boards/${b.id}`, groups: b.groups, columns: b.columns }] : [] } });
    }
    return json({ errors: [{ message: `unhandled ${query}` }] });
  };
  // Edits made by a person on monday.com.
  S.edit = (boardId, itemId, values) => { const b = S.boards.get(boardId); setCols(b.items.get(itemId), b, values); };
  S.add = (boardId, name, group) => { const b = S.boards.get(boardId); const id = String(++seq); const it = { id, name, group: group ?? b.groups[0].id, cols: {}, state: 'active' }; b.items.set(id, it); it.updated_at = tick(); return id; };
  S.remove = (boardId, itemId) => { S.boards.get(boardId).items.get(itemId).state = 'deleted'; };
  S.col = (boardId, title) => S.boards.get(boardId).columns.find((c) => c.title === title).id;
  return { fetch, S };
}


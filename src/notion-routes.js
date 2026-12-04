// Notion screen API: link and unlink a member's Notion, the admin's Notion app credentials for
// "Connect Notion", sync into the team library, and reading the library.
import { randomBytes } from 'node:crypto';
import { HttpError } from './api.js';
import { NOW } from './db.js';
import { notionClient, authorizeUrl, exchangeCode, cleanId } from './notion.js';

const SYNC_READS = 25; // pages read per sync request; the screen repeats until nothing remains
const STATE_MINUTES = 15;

async function oauthApp(db) {
  const rows = await db.query("SELECT key, value FROM app_settings WHERE key IN ('notion_client_id','notion_client_secret')");
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return s.notion_client_id && s.notion_client_secret ? { client_id: s.notion_client_id, client_secret: s.notion_client_secret } : null;
}

// The Notion connection for one member, or null if they have not linked Notion.
export async function clientForMember(db, memberId, f = globalThis.fetch) {
  if (!memberId) return null;
  const link = (await db.query('SELECT * FROM notion_links WHERE team_member_id = ?', [memberId]))[0];
  if (!link) return null;
  const client = notionClient({
    token: link.access_token,
    refreshToken: link.refresh_token,
    oauthApp: link.method === 'oauth' ? await oauthApp(db) : null,
    defaultParent: link.default_parent,
    onRefresh: (t) => db.query('UPDATE notion_links SET access_token = ?, refresh_token = ? WHERE team_member_id = ?', [t.access_token, t.refresh_token ?? null, memberId]),
    fetch: f,
  });
  return { link, client };
}

// Library search for the screen and the assistant.
export async function searchLibrary(db, q, limit = 50) {
  const term = String(q ?? '').trim();
  const rows = term
    ? await db.query(`SELECT id, title, url, workspace_name, last_edited, synced_at, body FROM notion_pages
        WHERE title ILIKE ? OR body ILIKE ? ORDER BY (title ILIKE ?) DESC, last_edited DESC NULLS LAST LIMIT ?`,
        [`%${term}%`, `%${term}%`, `%${term}%`, limit])
    : await db.query('SELECT id, title, url, workspace_name, last_edited, synced_at, body FROM notion_pages ORDER BY last_edited DESC NULLS LAST LIMIT ?', [limit]);
  return rows.map(({ body, ...r }) => {
    const at = term ? body.toLowerCase().indexOf(term.toLowerCase()) : -1;
    const from = Math.max(0, at - 80);
    return { ...r, snippet: body.slice(from, from + 260).replace(/\s+/g, ' ').trim() };
  });
}

export function registerNotion({ route, db, one, all, run, me, member, adminOnly, toText, fetch: f = globalThis.fetch }) {
  const fail = (msg, status = 422) => { throw new HttpError(status, msg); };
  // Signed in: the member. Sign-in off (local only): whoever the screen says it is working as.
  const who = async (query, body) => me() ?? (await member(body?.team_member_id ?? query?.get?.('team_member_id'), 'team_member_id'))
    ?? fail('Choose who you are working as first', 400);

  const publicLink = (l) => (l ? { method: l.method, workspace_name: l.workspace_name, default_parent: l.default_parent, linked_at: l.linked_at, last_sync_at: l.last_sync_at, last_sync_status: l.last_sync_status } : null);

  async function saveLink(memberId, fields) {
    await run(`INSERT INTO notion_links (team_member_id, method, access_token, refresh_token, workspace_id, workspace_name, bot_id, default_parent)
      VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT (team_member_id) DO UPDATE SET method = EXCLUDED.method, access_token = EXCLUDED.access_token,
        refresh_token = EXCLUDED.refresh_token, workspace_id = EXCLUDED.workspace_id, workspace_name = EXCLUDED.workspace_name,
        bot_id = EXCLUDED.bot_id, default_parent = COALESCE(EXCLUDED.default_parent, notion_links.default_parent), linked_at = ${NOW}`,
    memberId, fields.method, fields.access_token, fields.refresh_token ?? null, fields.workspace_id ?? null, fields.workspace_name ?? null, fields.bot_id ?? null, fields.default_parent ?? null);
  }

  const parentOrNull = (v) => (v ? cleanId(v) : null);

  route('GET', '/api/notion', async ({ query }) => {
    const m = me() ?? (query.get('team_member_id') ? await member(query.get('team_member_id')) : null);
    const link = m ? await one('SELECT * FROM notion_links WHERE team_member_id = ?', m.id) : null;
    const app = await oauthApp(db);
    const clientId = await one("SELECT value FROM app_settings WHERE key = 'notion_client_id'");
    const lib = await one('SELECT COUNT(*) AS pages, MAX(synced_at) AS last_synced FROM notion_pages');
    const links = await all(`SELECT t.name, l.workspace_name, l.method, l.last_sync_at FROM notion_links l JOIN team_members t ON t.id = l.team_member_id ORDER BY t.name`);
    return {
      app: { configured: Boolean(app), client_id: clientId?.value ?? null },
      link: publicLink(link),
      links,
      library: lib,
    };
  });

  // Admin: the campaign's public Notion integration. The secret is stored, never shown again.
  route('POST', '/api/notion/app', async ({ body }) => {
    adminOnly();
    const id = toText(body.client_id, 'client_id', { required: true, max: 200 });
    const secret = toText(body.client_secret, 'client_secret', { max: 400 });
    await run(`INSERT INTO app_settings (key, value) VALUES ('notion_client_id', ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = ${NOW}`, id);
    if (secret) await run(`INSERT INTO app_settings (key, value) VALUES ('notion_client_secret', ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = ${NOW}`, secret);
    if (!(await oauthApp(db))) fail('Add the client secret as well');
    return { ok: true };
  });

  // Start "Connect Notion": returns the Notion URL to send the browser to.
  route('POST', '/api/notion/connect', async ({ body }) => {
    const m = await who(null, body);
    const app = (await oauthApp(db)) ?? fail('An admin needs to set up Connect Notion first. Until then, link with an integration secret.', 409);
    const redirect = String(body.redirect_uri ?? '');
    if (!/^(https:\/\/[^/]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)\/api\/notion\/callback$/.test(redirect)) fail('Bad redirect address');
    const state = randomBytes(24).toString('hex');
    await run(`DELETE FROM notion_oauth_states WHERE created_at < to_char((now() at time zone 'utc') - interval '${STATE_MINUTES} minutes', 'YYYY-MM-DD HH24:MI:SS')`);
    await run('INSERT INTO notion_oauth_states (state, team_member_id, redirect_uri) VALUES (?,?,?)', state, m.id, redirect);
    return { url: authorizeUrl(app, redirect, state) };
  });

  // Notion sends the browser back here. No sign-in token on this request: the one-time state proves who started it.
  route('GET', '/api/notion/callback', async ({ query }) => {
    const back = (q) => ({ status: 302, raw: '', type: 'text/plain; charset=utf-8', headers: { Location: `/#/notion?${q}` } });
    const state = String(query.get('state') ?? '');
    const row = state ? await one(`SELECT * FROM notion_oauth_states WHERE state = ? AND created_at >= to_char((now() at time zone 'utc') - interval '${STATE_MINUTES} minutes', 'YYYY-MM-DD HH24:MI:SS')`, state) : null;
    if (row) await run('DELETE FROM notion_oauth_states WHERE state = ?', state);
    if (!row) return back('error=' + encodeURIComponent('That link attempt expired. Try Connect Notion again.'));
    if (query.get('error')) return back('error=' + encodeURIComponent('Notion linking was cancelled.'));
    try {
      const app = (await oauthApp(db)) ?? fail('Connect Notion is not set up', 409);
      const t = await exchangeCode(app, String(query.get('code') ?? ''), row.redirect_uri, f);
      await saveLink(row.team_member_id, { method: 'oauth', access_token: t.access_token, refresh_token: t.refresh_token, workspace_id: t.workspace_id, workspace_name: t.workspace_name, bot_id: t.bot_id });
      return back('linked=1');
    } catch (err) {
      return back('error=' + encodeURIComponent(err instanceof HttpError ? err.message : 'Notion linking failed'));
    }
  });

  // Link by pasting an internal integration secret (works without the admin setup).
  route('POST', '/api/notion/token', async ({ body }) => {
    const m = await who(null, body);
    const token = toText(body.token, 'token', { required: true, max: 400 });
    const meInfo = await notionClient({ token, fetch: f }).me().catch((err) => {
      throw new HttpError(422, err.status === 401 ? 'Notion did not accept that secret. Copy it again from the integration page.' : err.message);
    });
    await saveLink(m.id, { method: 'token', access_token: token, workspace_name: meInfo.bot?.workspace_name ?? null, bot_id: meInfo.id ?? null, default_parent: parentOrNull(body.default_parent) });
    return publicLink(await one('SELECT * FROM notion_links WHERE team_member_id = ?', m.id));
  });

  route('PATCH', '/api/notion/link', async ({ body }) => {
    const m = await who(null, body);
    const l = (await one('SELECT * FROM notion_links WHERE team_member_id = ?', m.id)) ?? fail('Link Notion first', 404);
    await run('UPDATE notion_links SET default_parent = ? WHERE team_member_id = ?', parentOrNull(body.default_parent), l.team_member_id);
    return publicLink(await one('SELECT * FROM notion_links WHERE team_member_id = ?', m.id));
  });

  // Unlink. Pages already pulled into the library stay; Notion access stops at once.
  route('DELETE', '/api/notion/link', async ({ query }) => {
    const m = await who(query, null);
    await run('DELETE FROM notion_links WHERE team_member_id = ?', m.id);
    return { status: 204 };
  });

  // Pull every page the member's link can see into the library. New and changed pages only;
  // at most SYNC_READS pages per request, so the screen calls again while remaining > 0.
  route('POST', '/api/notion/sync', async ({ body }) => {
    const m = await who(null, body);
    const conn = (await clientForMember(db, m.id, f)) ?? fail('Link Notion first', 404);
    try {
      const pages = await conn.client.listPages();
      const known = new Map((await all('SELECT id, last_edited FROM notion_pages')).map((r) => [r.id, r.last_edited]));
      const todo = pages.filter((p) => known.get(p.id) !== p.last_edited);
      let updated = 0;
      for (const p of todo.slice(0, SYNC_READS)) {
        const text = [...p.props, await conn.client.readText(p.id)].filter(Boolean).join('\n');
        await run(`INSERT INTO notion_pages (id, title, url, workspace_name, body, last_edited, synced_by) VALUES (?,?,?,?,?,?,?)
          ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, url = EXCLUDED.url, workspace_name = EXCLUDED.workspace_name,
            body = EXCLUDED.body, last_edited = EXCLUDED.last_edited, synced_by = EXCLUDED.synced_by, synced_at = ${NOW}`,
        p.id, p.title, p.url, conn.link.workspace_name, text, p.last_edited, m.id);
        updated++;
      }
      const remaining = todo.length - updated;
      const status = `${pages.length} pages visible, ${updated} pulled${remaining ? `, ${remaining} still to pull` : ''}`;
      await run(`UPDATE notion_links SET last_sync_at = ${NOW}, last_sync_status = ? WHERE team_member_id = ?`, status, m.id);
      return { visible: pages.length, updated, remaining };
    } catch (err) {
      await run(`UPDATE notion_links SET last_sync_at = ${NOW}, last_sync_status = ? WHERE team_member_id = ?`, `Failed: ${err.message}`, m.id);
      throw err;
    }
  });

  route('GET', '/api/notion/pages', ({ query }) => searchLibrary(db, query.get('q'), 200));

  route('GET', '/api/notion/page', async ({ query }) => {
    const id = String(query.get('id') ?? '');
    return (await one('SELECT * FROM notion_pages WHERE id = ?', id)) ?? fail('Not in the library', 404);
  });
}

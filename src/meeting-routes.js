// Meetings screen API: link note-taking tools, sync campaign meetings into one register, link each
// meeting to stakeholders, log it to the engagement log and turn its action items into follow-ups.
// A meeting is evidence of engagement, but a person decides the outcome: nothing moves a stakeholder's
// stage until a member logs the meeting.
import { randomBytes } from 'node:crypto';
import { HttpError } from './api.js';
import { NOW } from './db.js';
import { MEETING_SOURCES, MEETING_STATUS, OUTCOMES } from './domain.js';
import { normalise, matcher, hashKey, actionList, actionsFromSummary, attendeeList, LINKED_PROVIDERS, providerFor, oauthStart, oauthFinish, recallFor } from './meetings.js';

const SYNC_READS = 15; // meetings read per sync request; the screen repeats while some remain
const FIRST_SYNC_DAYS = 60; // how far back the first sync looks
const STATE_MINUTES = 15;

export function registerMeetings({ route, db, one, all, run, insert, tx, me, member, adminOnly, toText, dispatch, summariser, fetch: f = globalThis.fetch }) {
  const fail = (msg, status = 422) => { throw new HttpError(status, msg); };
  const who = async (query, body) => me() ?? (await member(body?.team_member_id ?? query?.get?.('team_member_id'), 'team_member_id'))
    ?? fail('Choose who you are working as first', 400);
  const setting = async (key) => (await one('SELECT value FROM app_settings WHERE key = ?', key))?.value ?? null;
  const settings = async (keys) => Object.fromEntries(await Promise.all(keys.map(async (k) => [k, await setting(k)])));
  const saveSetting = (key, value) => run(`INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = ${NOW}`, key, value);
  const ctx = { settings, saveSetting, fetch: f };

  // ----- storing a meeting -----
  const linkStakeholders = async (meetingId, links, by = 'auto') => {
    for (const l of links) {
      await run(`INSERT INTO meeting_stakeholders (meeting_id, stakeholder_id, matched_by, reason) VALUES (?,?,?,?)
                 ON CONFLICT (meeting_id, stakeholder_id) DO NOTHING`, meetingId, l.stakeholder_id, by, l.reason ?? null);
    }
  };

  // Summarise when the notes came without a summary. A failure leaves the transcript for a person.
  const fillSummary = async (n) => {
    if (n.summary || !n.transcript || !summariser?.configured) return n;
    try {
      const s = await summariser.summarise({ title: n.title, transcript: n.transcript });
      if (s) {
        n.summary = s.summary || null;
        if (!n.action_items && s.action_items.length) n.action_items = actionList(s.action_items).join('\n');
        if (!n.attendees.length && s.attendees.length) n.attendees = attendeeList(s.attendees);
      }
    } catch (err) {
      console.error('Meeting summary failed', err.message);
    }
    return n;
  };

  // Insert or refresh one meeting; returns its id. Links found by matching are added, never removed.
  async function store(source, raw, { importedBy = null, match = null, always = false } = {}) {
    const n = await fillSummary(normalise(raw));
    const m = (match ?? (await matcher(db)))(n);
    if (!always && !m.campaign) return { kept: false };
    const matchedOn = m.links.map((l) => l.reason).concat(m.keyword ? [`keyword "${m.keyword}"`] : []).join('; ') || null;
    return tx(async () => {
      const existing = n.external_id ? await one('SELECT id FROM meetings WHERE source = ? AND external_id = ?', source, n.external_id) : null;
      let id;
      if (existing) {
        id = existing.id;
        await run(`UPDATE meetings SET title = ?, occurred_at = ?, duration_min = ?, organiser = ?, attendees = ?, summary = COALESCE(?, summary),
                   action_items = COALESCE(?, action_items), transcript = COALESCE(?, transcript), url = COALESCE(?, url), matched_on = ?, updated_at = ${NOW} WHERE id = ?`,
        n.title, n.occurred_at, n.duration_min, n.organiser, JSON.stringify(n.attendees), n.summary, n.action_items, n.transcript, n.url, matchedOn, id);
      } else {
        id = await insert(`INSERT INTO meetings (source, external_id, title, occurred_at, duration_min, organiser, attendees, summary, action_items, transcript, url, matched_on, imported_by)
                           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        source, n.external_id, n.title, n.occurred_at, n.duration_min, n.organiser, JSON.stringify(n.attendees), n.summary, n.action_items, n.transcript, n.url, matchedOn, importedBy);
      }
      await linkStakeholders(id, m.links, 'auto');
      return { kept: true, id, created: !existing };
    });
  }

  // ----- sync from a linked tool -----
  async function syncLink(link) {
    const client = await providerFor(link, ctx);
    const since = link.sync_cursor ?? new Date(Date.now() - FIRST_SYNC_DAYS * 86_400_000).toISOString();
    const match = await matcher(db);
    let kept = 0, skipped = 0, known = 0, read = 0, cursor = link.sync_cursor;
    try {
      const items = await client.list(since);
      const ids = items.map((i) => String(i.external_id));
      const have = new Set(ids.length ? (await all(`SELECT external_id FROM meetings WHERE source = ? AND external_id IN (${ids.map(() => '?').join(',')})`, link.provider, ...ids)).map((r) => r.external_id) : []);
      for (const item of items) {
        if (read >= SYNC_READS) break;
        if (have.has(String(item.external_id))) { known++; cursor = item.at ?? cursor; continue; }
        read++;
        const meeting = item.meeting ?? (await client.meeting(item));
        if (!meeting) { skipped++; cursor = item.at ?? cursor; continue; }
        const quick = match(normalise(meeting));
        if (!quick.campaign) { skipped++; cursor = item.at ?? cursor; continue; }
        if (!meeting.action_items && meeting.summary) meeting.action_items = actionsFromSummary(meeting.summary);
        if (!meeting.transcript && client.transcript) meeting.transcript = await client.transcript(item).catch(() => null);
        const out = await store(link.provider, meeting, { importedBy: link.team_member_id, match });
        if (out.kept) kept++;
        cursor = item.at ?? cursor;
      }
      const remaining = items.length - known - skipped - kept;
      const status = `${items.length} meetings since ${since.slice(0, 10)}: ${kept} campaign meetings kept, ${skipped} other meetings not stored${remaining > 0 ? `, ${remaining} still to read` : ''}`;
      await run(`UPDATE meeting_links SET sync_cursor = ?, last_sync_at = ${NOW}, last_sync_status = ? WHERE team_member_id = ? AND provider = ?`, cursor ?? null, status, link.team_member_id, link.provider);
      return { listed: items.length, kept, skipped, remaining: Math.max(0, remaining) };
    } catch (err) {
      await run(`UPDATE meeting_links SET sync_cursor = ?, last_sync_at = ${NOW}, last_sync_status = ? WHERE team_member_id = ? AND provider = ?`, cursor ?? null, `Failed: ${err.message}`.slice(0, 500), link.team_member_id, link.provider);
      throw err;
    }
  }

  const getLink = (memberId, provider) => one('SELECT * FROM meeting_links WHERE team_member_id = ? AND provider = ?', memberId, provider);
  const saveLink = (memberId, provider, secret, account) => run(`INSERT INTO meeting_links (team_member_id, provider, secret, account) VALUES (?,?,?,?)
      ON CONFLICT (team_member_id, provider) DO UPDATE SET secret = EXCLUDED.secret, account = EXCLUDED.account, sync_cursor = NULL, linked_at = ${NOW}, last_sync_status = NULL`,
  memberId, provider, secret, account ?? null);
  const publicLink = (l) => ({ provider: l.provider, account: l.account, linked_at: l.linked_at, last_sync_at: l.last_sync_at, last_sync_status: l.last_sync_status });

  // ----- our notetaker bot -----
  async function refreshBot(b) {
    const recall = await recallFor(ctx);
    if (!recall) return b;
    const bot = await recall.get(b.bot_id);
    let meetingId = b.meeting_id;
    if (bot.done && !meetingId) {
      const meeting = await recall.notes(bot, b);
      if (meeting?.transcript) {
        const out = await store('bot', meeting, { importedBy: b.requested_by, always: true });
        meetingId = out.id;
      }
    }
    const status = bot.done && !meetingId ? 'no_transcript' : bot.status;
    await run(`UPDATE meeting_bots SET status = ?, meeting_id = ?, error = ?, updated_at = ${NOW} WHERE id = ?`, status, meetingId ?? null, bot.error ?? null, b.id);
    return one('SELECT * FROM meeting_bots WHERE id = ?', b.id);
  }
  const openBots = () => all("SELECT * FROM meeting_bots WHERE meeting_id IS NULL AND status NOT IN ('no_transcript','fatal','cancelled') AND created_at >= to_char((now() at time zone 'utc') - interval '3 days', 'YYYY-MM-DD HH24:MI:SS')");

  // ----- screen: connections -----
  route('GET', '/api/meetings/setup', async ({ query }) => {
    const m = me() ?? (query.get('team_member_id') ? await member(query.get('team_member_id')) : null);
    const mine = m ? await all('SELECT * FROM meeting_links WHERE team_member_id = ? ORDER BY provider', m.id) : [];
    const s = await settings(['zoom_account_id', 'zoom_client_id', 'zoom_client_secret', 'google_client_id', 'google_client_secret', 'recall_api_key', 'recall_region']);
    const team = await all(`SELECT t.name, l.provider, l.account, l.last_sync_at FROM meeting_links l JOIN team_members t ON t.id = l.team_member_id
                             WHERE l.provider <> 'webhook' ORDER BY t.name, l.provider`);
    const counts = await one(`SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE status = 'new') AS to_review FROM meetings`);
    return {
      sources: MEETING_SOURCES,
      statuses: MEETING_STATUS,
      links: mine.map(publicLink),
      team,
      counts,
      apps: {
        zoom: { configured: Boolean(s.zoom_account_id && s.zoom_client_id && s.zoom_client_secret), account_id: s.zoom_account_id, client_id: s.zoom_client_id },
        teams: { configured: Boolean(process.env.MS_TENANT_ID && process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET) },
        google: { configured: Boolean(s.google_client_id && s.google_client_secret), client_id: s.google_client_id },
        recall: { configured: Boolean(s.recall_api_key), region: s.recall_region ?? 'eu-central-1' },
        summariser: Boolean(summariser?.configured),
      },
      bots: await all(`SELECT b.*, t.name AS requested_by_name FROM meeting_bots b LEFT JOIN team_members t ON t.id = b.requested_by ORDER BY b.created_at DESC LIMIT 20`),
    };
  });

  // Admin: app credentials for Zoom (Server-to-Server OAuth), Google (OAuth client) and the notetaker
  // bot (Recall.ai). Secrets are stored in the database and never shown again; blank keeps the old one.
  route('POST', '/api/meetings/apps', async ({ body }) => {
    adminOnly();
    const app = String(body.app ?? '');
    const fields = { zoom: ['zoom_account_id', 'zoom_client_id', 'zoom_client_secret'], google: ['google_client_id', 'google_client_secret'], recall: ['recall_api_key', 'recall_region'] }[app]
      ?? fail('app must be zoom, google or recall');
    for (const k of fields) {
      const v = toText(body[k], k, { max: 500 });
      if (v) await saveSetting(k, v);
    }
    if (app === 'recall' && body.recall_region && !['us-east-1', 'us-west-2', 'eu-central-1', 'ap-northeast-1'].includes(body.recall_region)) fail('recall_region must be us-east-1, us-west-2, eu-central-1 or ap-northeast-1');
    return { ok: true };
  });

  // Link a tool. Fireflies and Granola: the member's own API key, checked before it is saved.
  // Zoom and Teams: the member's account address; the app's own credentials read it.
  route('POST', '/api/meetings/link', async ({ body }) => {
    const m = await who(null, body);
    const provider = String(body.provider ?? '');
    if (!LINKED_PROVIDERS.includes(provider) || provider === 'google') fail('provider must be fireflies, granola, zoom or teams (Google links through Connect Google)');
    let secret, account;
    if (provider === 'fireflies' || provider === 'granola') {
      secret = toText(body.api_key, 'api_key', { required: true, max: 500 });
    } else {
      secret = toText(body.account ?? m.email, 'account', { required: true, max: 200 }).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(secret)) fail('account must be the email address you sign in to it with');
    }
    const check = await (await providerFor({ provider, secret, team_member_id: m.id }, ctx)).me().catch((err) => fail(err.message));
    account = check.account ?? secret;
    await saveLink(m.id, provider, secret, provider === 'fireflies' || provider === 'granola' ? account : secret);
    return publicLink(await getLink(m.id, provider));
  });

  route('DELETE', '/api/meetings/link', async ({ query }) => {
    const m = await who(query, null);
    await run('DELETE FROM meeting_links WHERE team_member_id = ? AND provider = ?', m.id, String(query.get('provider') ?? ''));
    return { status: 204 };
  });

  // Google: OAuth, like Connect Notion. Start returns Google's address; the callback saves the refresh token.
  route('POST', '/api/meetings/connect', async ({ body }) => {
    const m = await who(null, body);
    const redirect = String(body.redirect_uri ?? '');
    if (!/^(https:\/\/[^/]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)\/api\/meetings\/callback$/.test(redirect)) fail('Bad redirect address');
    const state = randomBytes(24).toString('hex');
    const url = await oauthStart('google', ctx, redirect, state);
    await run(`DELETE FROM meeting_oauth_states WHERE created_at < to_char((now() at time zone 'utc') - interval '${STATE_MINUTES} minutes', 'YYYY-MM-DD HH24:MI:SS')`);
    await run('INSERT INTO meeting_oauth_states (state, team_member_id, provider, redirect_uri) VALUES (?,?,?,?)', state, m.id, 'google', redirect);
    return { url };
  });

  route('GET', '/api/meetings/callback', async ({ query }) => {
    const back = (q) => ({ status: 302, raw: '', type: 'text/plain; charset=utf-8', headers: { Location: `/#/meetings?${q}` } });
    const state = String(query.get('state') ?? '');
    const row = state ? await one(`SELECT * FROM meeting_oauth_states WHERE state = ? AND created_at >= to_char((now() at time zone 'utc') - interval '${STATE_MINUTES} minutes', 'YYYY-MM-DD HH24:MI:SS')`, state) : null;
    if (row) await run('DELETE FROM meeting_oauth_states WHERE state = ?', state);
    if (!row) return back('error=' + encodeURIComponent('That link attempt expired. Try Connect Google again.'));
    if (query.get('error')) return back('error=' + encodeURIComponent('Google linking was cancelled.'));
    try {
      const t = await oauthFinish(row.provider, ctx, String(query.get('code') ?? ''), row.redirect_uri);
      await saveLink(row.team_member_id, row.provider, t.secret, t.account);
      return back('linked=' + row.provider);
    } catch (err) {
      return back('error=' + encodeURIComponent(err instanceof HttpError ? err.message : 'Google linking failed'));
    }
  });

  // The member's webhook key for tools without a direct link. Shown once; a new key replaces the old.
  route('POST', '/api/meetings/webhook-key', async ({ body }) => {
    const m = await who(null, body);
    const key = `tfm_${randomBytes(24).toString('hex')}`;
    await saveLink(m.id, 'webhook', hashKey(key), 'Webhook');
    return { key, path: '/api/meetings/inbound' };
  });

  // Sync one tool for the member, at most SYNC_READS meetings per request.
  route('POST', '/api/meetings/sync', async ({ body }) => {
    const m = await who(null, body);
    const link = (await getLink(m.id, String(body.provider ?? ''))) ?? fail('Link that tool first', 404);
    if (link.provider === 'webhook') fail('The webhook has nothing to sync: your tool sends meetings to it');
    return syncLink(link);
  });

  // ----- tools without a direct link: webhook (no sign-in; the member's key proves who sent it) -----
  route('POST', '/api/meetings/inbound', async ({ query, body, headers }) => {
    const key = String(headers.authorization ?? '').replace(/^Bearer\s+/i, '') || String(query.get('key') ?? '');
    const link = key ? await one("SELECT * FROM meeting_links WHERE provider = 'webhook' AND secret = ?", hashKey(key)) : null;
    if (!link) fail('Not found', 404);
    const owner = await one('SELECT * FROM team_members WHERE id = ? AND active = 1', link.team_member_id);
    if (!owner) fail('Not found', 404);
    const b = body ?? {};
    const raw = {
      external_id: b.external_id ?? b.id ?? null,
      title: b.title ?? b.topic ?? b.subject,
      occurred_at: b.occurred_at ?? b.date ?? b.start_time ?? b.started_at,
      duration_min: b.duration_min ?? b.duration,
      organiser: b.organiser ?? b.organizer ?? b.host_email,
      attendees: b.attendees ?? b.participants ?? [],
      summary: b.summary ?? b.notes ?? b.overview,
      action_items: b.action_items ?? b.actions ?? b.next_steps,
      transcript: b.transcript,
      url: b.url ?? b.link,
    };
    if (!raw.title && !raw.summary && !raw.transcript) fail('Send at least a title and the notes or transcript');
    const source = 'webhook';
    if (!raw.external_id) raw.external_id = hashKey(`${link.team_member_id}|${raw.title}|${raw.occurred_at}`).slice(0, 32);
    const out = await store(source, raw, { importedBy: link.team_member_id });
    await run(`UPDATE meeting_links SET last_sync_at = ${NOW}, last_sync_status = ? WHERE team_member_id = ? AND provider = 'webhook'`,
      out.kept ? `Received "${String(raw.title ?? '').slice(0, 80)}"` : 'Received a meeting that was not a campaign meeting; not stored', link.team_member_id);
    return { status: out.kept ? 201 : 200, body: out.kept ? { kept: true, id: out.id } : { kept: false, reason: 'Not a campaign meeting: no campaign contact, stakeholder or keyword found. Nothing was stored.' } };
  });

  // Pasted notes, and the browser notetaker. A member chose to add these, so they are always kept.
  route('POST', '/api/meetings', async ({ body }) => {
    const m = await who(null, body);
    const source = body.source === 'notetaker' ? 'notetaker' : 'manual';
    const raw = {
      external_id: `${source}-${randomBytes(8).toString('hex')}`,
      title: toText(body.title, 'title', { required: true, max: 300 }),
      occurred_at: body.occurred_at,
      duration_min: body.duration_min,
      attendees: body.attendees ?? [],
      summary: toText(body.summary, 'summary', { max: 40000 }),
      action_items: body.action_items,
      transcript: toText(body.transcript, 'transcript', { max: 400000 }),
      url: body.url,
      organiser: m.email ?? m.name,
    };
    if (!raw.summary && !raw.transcript) fail('Add the notes or the transcript');
    const out = await store(source, raw, { importedBy: m.id, always: true });
    for (const sid of Array.isArray(body.stakeholder_ids) ? body.stakeholder_ids : []) {
      if (await one('SELECT id FROM stakeholders WHERE id = ?', Number(sid))) await linkStakeholders(out.id, [{ stakeholder_id: Number(sid), reason: 'chosen when added' }], 'manual');
    }
    return { status: 201, body: await detail(out.id) };
  });

  // ----- our notetaker bot: joins a Zoom, Teams or Google Meet call, records and transcribes -----
  route('POST', '/api/meetings/bots', async ({ body }) => {
    const m = await who(null, body);
    const recall = (await recallFor(ctx)) ?? fail('An admin needs to set up the notetaker bot first (Meetings screen, Admin).', 409);
    const url = toText(body.meeting_url, 'meeting_url', { required: true, max: 1000 });
    if (!/^https:\/\/([\w-]+\.)*(zoom\.us|zoom\.com|teams\.microsoft\.com|teams\.live\.com|meet\.google\.com)\//i.test(url)) fail('Paste a Zoom, Microsoft Teams or Google Meet meeting link');
    const joinAt = body.join_at ? new Date(body.join_at) : null;
    if (joinAt && Number.isNaN(joinAt.getTime())) fail('join_at is not a date');
    const bot = await recall.create({ meetingUrl: url, joinAt: joinAt && joinAt > new Date(Date.now() + 10 * 60_000) ? joinAt.toISOString() : null });
    const id = await insert('INSERT INTO meeting_bots (bot_id, meeting_url, title, requested_by, status) VALUES (?,?,?,?,?)', bot.id, url, toText(body.title, 'title', { max: 300 }), m.id, bot.status ?? 'requested');
    return { status: 201, body: await one('SELECT * FROM meeting_bots WHERE id = ?', id) };
  });

  route('POST', '/api/meetings/bots/:id/refresh', async ({ params }) => {
    const b = (await one('SELECT * FROM meeting_bots WHERE id = ?', params.id)) ?? fail('Not found', 404);
    return refreshBot(b);
  });

  // Daily (Vercel cron): sync every linked tool and collect finished notetaker bots.
  route('GET', '/api/meetings/cron', async ({ headers }) => {
    const secret = process.env.CRON_SECRET;
    if (!secret || headers.authorization !== `Bearer ${secret}`) fail('Not found', 404);
    const out = [];
    for (const link of await all("SELECT * FROM meeting_links WHERE provider <> 'webhook'")) {
      try {
        let r = await syncLink(link);
        for (let i = 0; i < 6 && r.remaining; i++) r = await syncLink(await getLink(link.team_member_id, link.provider));
        out.push({ member: link.team_member_id, provider: link.provider, ...r });
      } catch (err) {
        out.push({ member: link.team_member_id, provider: link.provider, error: err.message });
      }
    }
    for (const b of await openBots()) {
      try { await refreshBot(b); } catch (err) { out.push({ bot: b.id, error: err.message }); }
    }
    return { results: out };
  });

  // ----- the register -----
  const LIST = `SELECT m.id, m.source, m.title, m.occurred_at, m.duration_min, m.organiser, m.status, m.url, m.matched_on,
      left(COALESCE(m.summary, ''), 400) AS summary_start, (m.transcript IS NOT NULL) AS has_transcript, t.name AS imported_by_name,
      COALESCE((SELECT json_agg(json_build_object('id', s.id, 'name', s.name, 'stage', s.stage) ORDER BY s.name)
                  FROM meeting_stakeholders ms JOIN stakeholders s ON s.id = ms.stakeholder_id WHERE ms.meeting_id = m.id), '[]') AS stakeholders,
      (SELECT COUNT(*) FROM activities a WHERE a.meeting_id = m.id) AS logged,
      (SELECT COUNT(*) FROM tasks k WHERE k.meeting_id = m.id) AS follow_ups
    FROM meetings m LEFT JOIN team_members t ON t.id = m.imported_by`;
  const parse = (r) => ({ ...r, stakeholders: typeof r.stakeholders === 'string' ? JSON.parse(r.stakeholders) : r.stakeholders, attendees: r.attendees === undefined ? undefined : JSON.parse(r.attendees || '[]') });

  route('GET', '/api/meetings', async ({ query }) => {
    const where = [], p = [];
    const status = query.get('status') ?? 'new';
    if (status !== 'all') { where.push('m.status = ?'); p.push(status); }
    if (query.get('source')) { where.push('m.source = ?'); p.push(query.get('source')); }
    if (query.get('stakeholder_id')) { where.push('EXISTS (SELECT 1 FROM meeting_stakeholders x WHERE x.meeting_id = m.id AND x.stakeholder_id = ?)'); p.push(Number(query.get('stakeholder_id'))); }
    const q = String(query.get('q') ?? '').trim();
    if (q) { where.push('(m.title ILIKE ? OR m.summary ILIKE ? OR m.transcript ILIKE ? OR m.attendees ILIKE ?)'); p.push(...Array(4).fill(`%${q}%`)); }
    const limit = Math.min(500, Math.max(1, Math.trunc(Number(query.get('limit'))) || 200));
    return (await all(`${LIST} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY m.occurred_at DESC, m.id DESC LIMIT ${limit}`, ...p)).map(parse);
  });

  async function detail(id) {
    const m = (await one('SELECT m.*, t.name AS imported_by_name, r.name AS reviewed_by_name FROM meetings m LEFT JOIN team_members t ON t.id = m.imported_by LEFT JOIN team_members r ON r.id = m.reviewed_by WHERE m.id = ?', id)) ?? fail('Meeting not found', 404);
    return {
      ...m,
      attendees: JSON.parse(m.attendees || '[]'),
      action_list: (m.action_items ?? '').split('\n').filter(Boolean),
      source_label: MEETING_SOURCES[m.source] ?? m.source,
      stakeholders: await all(`SELECT s.id, s.name, s.stage, s.segment, ms.matched_by, ms.reason,
          COALESCE((SELECT json_agg(json_build_object('id', c.id, 'name', c.name) ORDER BY c.name) FROM contacts c WHERE c.stakeholder_id = s.id), '[]') AS contacts
        FROM meeting_stakeholders ms JOIN stakeholders s ON s.id = ms.stakeholder_id WHERE ms.meeting_id = ? ORDER BY s.name`, id)
        .then((rows) => rows.map((r) => ({ ...r, contacts: typeof r.contacts === 'string' ? JSON.parse(r.contacts) : r.contacts }))),
      activities: await all(`SELECT a.id, a.stakeholder_id, a.outcome, a.occurred_at, s.name AS stakeholder_name, t.name AS member_name
        FROM activities a JOIN stakeholders s ON s.id = a.stakeholder_id LEFT JOIN team_members t ON t.id = a.team_member_id WHERE a.meeting_id = ? ORDER BY a.id`, id),
      tasks: await all(`SELECT k.*, s.name AS stakeholder_name, t.name AS assigned_name FROM tasks k
        LEFT JOIN stakeholders s ON s.id = k.stakeholder_id LEFT JOIN team_members t ON t.id = k.assigned_to WHERE k.meeting_id = ? ORDER BY k.id`, id),
    };
  }

  route('GET', '/api/meetings/:id', ({ params }) => detail(params.id));

  route('PATCH', '/api/meetings/:id', async ({ params, body }) => {
    const m = (await one('SELECT * FROM meetings WHERE id = ?', params.id)) ?? fail('Meeting not found', 404);
    const pick = (k, opts) => (body[k] === undefined ? m[k] : toText(body[k], k, opts));
    const status = body.status === undefined ? m.status : (Object.keys(MEETING_STATUS).includes(body.status) ? body.status : fail(`status must be one of: ${Object.keys(MEETING_STATUS).join(', ')}`));
    const by = me()?.id ?? null;
    await run(`UPDATE meetings SET title = ?, summary = ?, action_items = ?, notes = ?, status = ?,
               reviewed_by = ?, reviewed_at = ?, updated_at = ${NOW} WHERE id = ?`,
    pick('title', { required: true, max: 300 }), pick('summary', { max: 40000 }), body.action_items === undefined ? m.action_items : actionList(body.action_items).join('\n') || null,
    pick('notes', { max: 10000 }), status, status !== 'new' && m.status === 'new' ? by : m.reviewed_by, status !== 'new' && m.status === 'new' ? new Date().toISOString().slice(0, 19).replace('T', ' ') : m.reviewed_at, m.id);
    return detail(m.id);
  });

  route('DELETE', '/api/meetings/:id', async ({ params }) => {
    adminOnly();
    if ((await one('SELECT COUNT(*) AS n FROM activities WHERE meeting_id = ?', params.id)).n) fail('This meeting is in the engagement log. Mark it not campaign instead of deleting it.', 409);
    await run('DELETE FROM meetings WHERE id = ?', params.id);
    return { status: 204 };
  });

  route('POST', '/api/meetings/:id/stakeholders', async ({ params, body }) => {
    (await one('SELECT id FROM meetings WHERE id = ?', params.id)) ?? fail('Meeting not found', 404);
    const s = (await one('SELECT id FROM stakeholders WHERE id = ?', Number(body.stakeholder_id))) ?? fail('Unknown stakeholder');
    await linkStakeholders(params.id, [{ stakeholder_id: s.id, reason: `linked by ${me()?.name ?? 'a member'}` }], 'manual');
    return detail(params.id);
  });

  route('DELETE', '/api/meetings/:id/stakeholders/:sid', async ({ params }) => {
    if ((await one('SELECT COUNT(*) AS n FROM activities WHERE meeting_id = ? AND stakeholder_id = ?', params.id, params.sid)).n) fail('Already logged to this stakeholder\'s engagement log, so the link stays.', 409);
    await run('DELETE FROM meeting_stakeholders WHERE meeting_id = ? AND stakeholder_id = ?', params.id, params.sid);
    return detail(params.id);
  });

  // Log the meeting to the engagement log of each linked stakeholder (or those chosen), through the
  // same rules as Log engagement: stages move forward only, follow-ups stop when someone answered.
  route('POST', '/api/meetings/:id/log', async ({ params, body }) => {
    const m = (await one('SELECT * FROM meetings WHERE id = ?', params.id)) ?? fail('Meeting not found', 404);
    const outcome = Object.keys(OUTCOMES).includes(body.outcome) ? body.outcome : fail(`outcome must be one of: ${Object.keys(OUTCOMES).join(', ')}`);
    const linked = (await all('SELECT stakeholder_id FROM meeting_stakeholders WHERE meeting_id = ?', m.id)).map((r) => r.stakeholder_id);
    if (!linked.length) fail('Link the meeting to at least one stakeholder first');
    const chosen = Array.isArray(body.stakeholder_ids) && body.stakeholder_ids.length ? body.stakeholder_ids.map(Number) : linked;
    if (chosen.some((id) => !linked.includes(id))) fail('Link the stakeholder to the meeting before logging it');
    const done = new Set((await all('SELECT stakeholder_id FROM activities WHERE meeting_id = ?', m.id)).map((r) => r.stakeholder_id));
    const todo = chosen.filter((id) => !done.has(id));
    if (!todo.length) fail('Already logged for these stakeholders', 409);
    const summary = toText(body.summary, 'summary', { max: 9000 }) ?? [m.title, m.summary].filter(Boolean).join('\n\n').slice(0, 9000);
    const contacts = body.contacts && typeof body.contacts === 'object' ? body.contacts : {};
    return tx(async () => {
      const results = [];
      for (const sid of todo) {
        const out = await dispatch('POST', '/api/activities', new URLSearchParams(), {
          stakeholder_id: sid, channel: 'meeting', direction: body.direction === 'inbound' ? 'inbound' : 'outbound', outcome,
          summary, occurred_at: m.occurred_at.replace(' ', 'T') + 'Z', contact_id: contacts[sid] || null, team_member_id: body.team_member_id,
        }, {});
        await run('UPDATE activities SET meeting_id = ? WHERE id = ?', m.id, out.body.activity.id);
        results.push({ stakeholder_id: sid, activity_id: out.body.activity.id, stage_moved_to: out.body.stage_moved_to });
      }
      await run(`UPDATE meetings SET status = 'reviewed', reviewed_by = COALESCE(reviewed_by, ?), reviewed_at = COALESCE(reviewed_at, ${NOW}), updated_at = ${NOW} WHERE id = ?`, me()?.id ?? null, m.id);
      return { status: 201, body: { logged: results, meeting: await detail(m.id) } };
    });
  });

  // Turn action items into follow-ups on the Follow-ups screen, each linked back to the meeting.
  route('POST', '/api/meetings/:id/tasks', async ({ params, body }) => {
    const m = (await one('SELECT * FROM meetings WHERE id = ?', params.id)) ?? fail('Meeting not found', 404);
    const items = Array.isArray(body.items) ? body.items.slice(0, 40) : fail('items must be a list');
    if (!items.length) fail('Choose at least one action item');
    return tx(async () => {
      const made = [];
      for (const it of items) {
        const out = await dispatch('POST', '/api/tasks', new URLSearchParams(), {
          title: it.title, due_date: it.due_date || null, assigned_to: it.assigned_to ?? me()?.id ?? null,
          stakeholder_id: it.stakeholder_id || null, created_by: body.team_member_id,
        }, {});
        await run('UPDATE tasks SET meeting_id = ? WHERE id = ?', m.id, out.body.id);
        made.push(out.body.id);
      }
      return { status: 201, body: { created: made.length, meeting: await detail(m.id) } };
    });
  });
}

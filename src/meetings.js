// Meeting notes from note-taking tools, pulled into one register and linked to stakeholders.
//   Fireflies: GraphQL API (https://docs.fireflies.ai), each member's own API key.
//   Granola: public API (https://docs.granola.ai), each member's own API key (grn_...).
//   Anything else (Otter, Fathom, tl;dv, Teams, Zoom, Claude Meetings, Zapier or Make flows): a
//   per-member webhook address, or notes pasted on the Meetings screen.
// Only campaign meetings are kept: one with an attendee who is a campaign contact, an attendee from a
// stakeholder's web domain, a stakeholder's name in the title, or a campaign keyword in the title.
// The rest of a member's meetings (client work, internal meetings) are read in passing and never stored.
import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { HttpError } from './api.js';
import { MEETING_KEYWORDS, PUBLIC_MAIL_DOMAINS } from './domain.js';

export const FIREFLIES_URL = 'https://api.fireflies.ai/graphql';
export const GRANOLA_URL = 'https://public-api.granola.ai/v1';
const MAX_TRANSCRIPT = 200_000;
const LIST_CAP = 300; // meetings listed per sync; the rest wait for the next request

export const hashKey = (k) => createHash('sha256').update(String(k)).digest('hex');
const iso = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const d = new Date(typeof v === 'number' || /^\d+$/.test(String(v)) ? Number(v) : v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
export const toTsText = (v) => (iso(v) ?? new Date().toISOString()).slice(0, 19).replace('T', ' ');
const clipText = (s, n) => {
  const t = String(s ?? '').trim();
  return t.length > n ? `${t.slice(0, n)}\n[Cut at ${n} characters]` : t;
};

// Action items arrive as one block of text, a list of strings or a list of objects.
// Fireflies groups items under the owner's name in bold ("**Jane Fund**"); the owner is kept as a prefix.
export function actionList(v) {
  const items = Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : x?.text ?? x?.title ?? x?.description ?? '')) : String(v ?? '').split('\n');
  const out = [];
  let owner = null;
  for (const raw of items) {
    const head = String(raw).trim().match(/^\*\*(.+?)\*\*:?$/);
    if (head) { owner = head[1].trim(); continue; }
    const s = String(raw).replace(/^\s*(?:[-*•]|\d+[.)]|\[[ x]\])\s*/i, '').trim();
    if (s.length > 3) out.push(owner ? `${owner}: ${s}` : s);
  }
  return out.slice(0, 60);
}

// Attendees as [{ name, email }], from a list of strings, objects, or a comma-separated line.
export function attendeeList(v) {
  const raw = Array.isArray(v) ? v : String(v ?? '').split(/[,;\n]/);
  const seen = new Set();
  const out = [];
  for (const a of raw) {
    let name = null, email = null;
    if (a && typeof a === 'object') { name = a.name ?? a.displayName ?? null; email = a.email ?? null; }
    else {
      const s = String(a ?? '').trim();
      const m = s.match(/<?([^\s<>]+@[^\s<>]+\.[^\s<>]+)>?/);
      email = m ? m[1] : null;
      name = (m ? s.replace(m[0], '') : s).replace(/["']/g, '').trim() || null;
    }
    email = email ? String(email).trim().toLowerCase() : null;
    if (!name && !email) continue;
    const key = email ?? name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name: name ? String(name).slice(0, 200) : null, email });
  }
  return out.slice(0, 100);
}

// One meeting in the shape the register stores, from any source.
export function normalise(m) {
  return {
    external_id: m.external_id ? String(m.external_id).slice(0, 200) : null,
    title: String(m.title ?? '').trim().slice(0, 300) || 'Untitled meeting',
    occurred_at: toTsText(m.occurred_at),
    duration_min: Number.isFinite(Number(m.duration_min)) && m.duration_min !== null && m.duration_min !== '' ? Math.round(Number(m.duration_min)) : null,
    organiser: m.organiser ? String(m.organiser).slice(0, 200) : null,
    attendees: attendeeList(m.attendees),
    summary: clipText(m.summary, 40_000) || null,
    action_items: actionList(m.action_items).join('\n') || null,
    transcript: clipText(m.transcript, MAX_TRANSCRIPT) || null,
    url: m.url && /^https?:\/\//i.test(String(m.url)) ? String(m.url).slice(0, 500) : null,
  };
}

// ----- matching meetings to stakeholders -----
const host = (url) => {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return null; }
};
const domainOf = (email) => email?.split('@')[1]?.toLowerCase() ?? null;
// a.b.org matches a website on b.org and the reverse, so mail from a subdomain still counts.
const sameOrg = (d, h) => d === h || d.endsWith(`.${h}`) || h.endsWith(`.${d}`);

// Loaded once per sync: who the campaign knows, and who is on the team (never a match).
export async function matcher(db) {
  const [contacts, stakeholders, team] = await Promise.all([
    db.query('SELECT stakeholder_id, lower(email) AS email, lower(trim(name)) AS name FROM contacts'),
    db.query('SELECT id, name, website FROM stakeholders'),
    db.query('SELECT lower(email) AS email FROM team_members WHERE email IS NOT NULL'),
  ]);
  const teamEmails = new Set(team.map((t) => t.email));
  const teamDomains = new Set(team.map((t) => domainOf(t.email)).filter(Boolean));
  const byEmail = new Map();
  const byName = new Map();
  for (const c of contacts) {
    if (c.email && !byEmail.has(c.email)) byEmail.set(c.email, c.stakeholder_id);
    // A full name (two words or more) identifies a contact where a tool gives no email (Google Meet).
    if (c.name && /\S+\s+\S+/.test(c.name) && !byName.has(c.name)) byName.set(c.name, c.stakeholder_id);
  }
  const sites = stakeholders.map((s) => ({ id: s.id, host: host(s.website) })).filter((s) => s.host && !PUBLIC_MAIL_DOMAINS.includes(s.host));
  const names = stakeholders.map((s) => ({ id: s.id, name: s.name.replace(/\s*\(demo\)\s*$/i, '').trim().toLowerCase() })).filter((s) => s.name.length >= 5);
  const keywords = MEETING_KEYWORDS.map((k) => k.toLowerCase());

  return function match({ title, attendees }) {
    const found = new Map();
    const add = (id, why) => { if (!found.has(id)) found.set(id, why); };
    for (const a of attendees) {
      if (!a.email && a.name && byName.has(a.name.trim().toLowerCase())) { add(byName.get(a.name.trim().toLowerCase()), `contact ${a.name}`); continue; }
      if (!a.email || teamEmails.has(a.email)) continue;
      if (byEmail.has(a.email)) { add(byEmail.get(a.email), `contact ${a.email}`); continue; }
      const d = domainOf(a.email);
      if (!d || teamDomains.has(d) || PUBLIC_MAIL_DOMAINS.includes(d)) continue;
      for (const s of sites) if (sameOrg(d, s.host)) add(s.id, `attendee from ${d}`);
    }
    const t = ` ${String(title ?? '').toLowerCase()} `;
    for (const s of names) if (t.includes(s.name)) add(s.id, 'named in the title');
    const keyword = keywords.find((k) => t.includes(k)) ?? null;
    return { links: [...found].map(([stakeholder_id, reason]) => ({ stakeholder_id, reason })), keyword, campaign: found.size > 0 || Boolean(keyword) };
  };
}

// ----- provider clients -----
async function json(res) {
  return res.json().catch(() => ({}));
}

export function firefliesClient({ key, fetch: f = globalThis.fetch }) {
  async function gql(query, variables = {}) {
    const res = await f(FIREFLIES_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }),
    });
    const data = await json(res);
    const msg = data.errors?.[0]?.message;
    if (res.status === 401 || /auth|api key|unauthor/i.test(msg ?? '')) throw new HttpError(422, 'Fireflies did not accept that API key. Copy it again from Fireflies, Integrations, Fireflies API.');
    if (!res.ok || msg) throw new HttpError(502, `Fireflies: ${msg ?? res.status}`);
    return data.data;
  }
  const FIELDS = `id title date duration organizer_email participants transcript_url
    meeting_attendees { displayName email name }
    summary { overview shorthand_bullet action_items }`;
  return {
    async me() {
      const d = await gql('query { user { email name } }');
      return { account: d.user?.email ?? d.user?.name ?? 'Fireflies' };
    },
    // Meetings since the cursor (ISO time), oldest first.
    async list(since) {
      const out = [];
      for (let skip = 0; skip < LIST_CAP; skip += 50) {
        const d = await gql(`query List($fromDate: DateTime, $limit: Int, $skip: Int) { transcripts(fromDate: $fromDate, limit: $limit, skip: $skip) { ${FIELDS} } }`,
          { fromDate: since ?? null, limit: 50, skip });
        const page = d.transcripts ?? [];
        out.push(...page);
        if (page.length < 50) break;
      }
      return out.map((t) => ({
        external_id: t.id,
        at: iso(t.date),
        meeting: {
          external_id: t.id,
          title: t.title,
          occurred_at: t.date,
          duration_min: t.duration,
          organiser: t.organizer_email,
          attendees: t.meeting_attendees?.length ? t.meeting_attendees.map((a) => ({ name: a.displayName ?? a.name, email: a.email })) : t.participants ?? [],
          summary: [t.summary?.overview, t.summary?.shorthand_bullet].filter(Boolean).join('\n\n'),
          action_items: t.summary?.action_items,
          url: t.transcript_url ?? `https://app.fireflies.ai/view/${t.id}`,
        },
      })).sort((a, b) => String(a.at).localeCompare(String(b.at)));
    },
    async transcript(item) {
      const id = item.external_id;
      const d = await gql('query One($id: String!) { transcript(id: $id) { sentences { speaker_name text } } }', { id });
      return (d.transcript?.sentences ?? []).map((s) => `${s.speaker_name ?? 'Speaker'}: ${s.text}`).join('\n');
    },
  };
}

export function granolaClient({ key, fetch: f = globalThis.fetch }) {
  async function get(path) {
    const res = await f(`${GRANOLA_URL}${path}`, { headers: { Authorization: `Bearer ${key}` } });
    const data = await json(res);
    if (res.status === 401 || res.status === 403) throw new HttpError(422, 'Granola did not accept that API key. Create one in Granola, Settings, API (Business or Enterprise plan).');
    if (!res.ok) throw new HttpError(502, `Granola: ${data.message ?? data.error ?? res.status}`);
    return data;
  }
  const speaker = (s) => s?.name ?? (s?.attribution === 'me' ? 'Note taker' : s?.diarization_label ?? 'Speaker');
  return {
    async me() {
      await get('/notes?page_size=1');
      return { account: 'Granola' };
    },
    async list(since) {
      const out = [];
      let cursor = null;
      do {
        const q = new URLSearchParams({ page_size: '30' });
        if (since) q.set('updated_after', since);
        if (cursor) q.set('cursor', cursor);
        const d = await get(`/notes?${q}`);
        out.push(...(d.notes ?? []).filter((n) => !n.deleted_at));
        cursor = d.hasMore ? d.cursor : null;
      } while (cursor && out.length < LIST_CAP);
      return out.map((n) => ({ external_id: n.id, at: iso(n.updated_at ?? n.created_at), title: n.title }))
        .sort((a, b) => String(a.at).localeCompare(String(b.at)));
    },
    async meeting(item) {
      const n = await get(`/notes/${encodeURIComponent(item.external_id)}`);
      const ev = n.calendar_event ?? {};
      return {
        external_id: n.id,
        title: n.title ?? ev.event_title,
        occurred_at: ev.scheduled_start_time ?? n.created_at,
        duration_min: ev.scheduled_start_time && ev.scheduled_end_time ? (Date.parse(ev.scheduled_end_time) - Date.parse(ev.scheduled_start_time)) / 60000 : null,
        organiser: ev.organiser ?? n.owner?.email,
        attendees: [...(n.attendees ?? []), ...(ev.invitees ?? [])],
        summary: n.summary_markdown ?? n.summary_text,
        action_items: null,
        url: n.web_url,
      };
    },
    async transcript(item) {
      const id = item.external_id;
      let d;
      try {
        d = await get(`/notes/${encodeURIComponent(id)}?include=transcript`);
      } catch (err) {
        if (!/TRANSCRIPT_TOO_LARGE/.test(err.message)) throw err;
        d = { transcript: (await get(`/notes/${encodeURIComponent(id)}/transcript`)).transcript ?? [] };
      }
      return (d.transcript ?? []).map((t) => `${speaker(t.speaker)}: ${t.text}`).join('\n');
    },
  };
}

// Action items written in a Granola summary under an "Action items" or "Next steps" heading.
export function actionsFromSummary(md) {
  const lines = String(md ?? '').split('\n');
  const start = lines.findIndex((l) => /^#{1,4}\s*(action items|next steps|actions|follow[- ]ups)/i.test(l.trim()));
  if (start < 0) return [];
  const out = [];
  for (const l of lines.slice(start + 1)) {
    if (/^#{1,4}\s/.test(l.trim())) break;
    if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) out.push(l);
  }
  return actionList(out);
}


// ----- transcripts in WebVTT (Zoom, Teams) to "Speaker: text" lines -----
export function vttToText(vtt) {
  const out = [];
  for (const line of String(vtt ?? '').split(/\r?\n/)) {
    const l = line.trim();
    if (!l || l === 'WEBVTT' || /^\d+$/.test(l) || /-->/.test(l) || /^NOTE\b/.test(l)) continue;
    const v = l.match(/^<v\s+([^>]+)>(.*?)(<\/v>)?$/);
    const [who, text] = v ? [v[1].trim(), v[2].trim()] : (l.match(/^([^:]{1,80}):\s+(.*)$/)?.slice(1) ?? [null, l]);
    const prev = out.at(-1);
    if (prev && prev.who === who) prev.text += ` ${text}`;
    else out.push({ who, text });
  }
  return out.map((x) => (x.who ? `${x.who}: ${x.text}` : x.text)).join('\n');
}

const day = (d) => new Date(d).toISOString().slice(0, 10);

// ----- Zoom: Server-to-Server OAuth app saved by an admin; reads each linked member's account -----
export function zoomClient({ app, user, fetch: f = globalThis.fetch }) {
  let token = null;
  async function access() {
    if (token && token.expires > Date.now() + 60_000) return token.value;
    const res = await f(`https://zoom.us/oauth/token?${new URLSearchParams({ grant_type: 'account_credentials', account_id: app.account_id })}`, {
      method: 'POST',
      headers: { Authorization: `Basic ${Buffer.from(`${app.client_id}:${app.client_secret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    const d = await json(res);
    if (!res.ok || !d.access_token) throw new HttpError(502, `Zoom refused the campaign app's credentials (${d.reason ?? d.error ?? res.status}). An admin should check them on the Meetings screen.`);
    token = { value: d.access_token, expires: Date.now() + (d.expires_in ?? 3600) * 1000 };
    return token.value;
  }
  async function get(path, { raw = false } = {}) {
    const res = await f(path.startsWith('https://') ? path : `https://api.zoom.us/v2${path}`, { headers: { Authorization: `Bearer ${await access()}` }, redirect: 'follow' });
    if (raw) { if (!res.ok) throw new HttpError(502, `Zoom: ${res.status}`); return res.text(); }
    const d = await json(res);
    if (res.status === 404 && /user/i.test(d.message ?? '')) throw new HttpError(422, `Zoom has no user ${user} on the campaign's Zoom account.`);
    if (!res.ok) throw new HttpError(res.status === 404 ? 404 : 502, `Zoom: ${d.message ?? res.status}`);
    return d;
  }
  // A meeting UUID beginning with / or holding // must be encoded twice.
  const uuid = (u) => (u.startsWith('/') || u.includes('//') ? encodeURIComponent(encodeURIComponent(u)) : encodeURIComponent(u));
  const u = encodeURIComponent(user);
  return {
    async me() {
      const today = day(Date.now());
      await get(`/users/${u}/recordings?from=${today}&to=${today}&page_size=1`);
      return { account: user };
    },
    async list(since) {
      const found = new Map();
      // Recordings are listed at most a month at a time.
      for (let from = new Date(since); from < new Date(); from = new Date(from.getTime() + 30 * 86_400_000)) {
        const to = new Date(Math.min(Date.now(), from.getTime() + 30 * 86_400_000));
        let next = '';
        do {
          const d = await get(`/users/${u}/recordings?from=${day(from)}&to=${day(to)}&page_size=300${next ? `&next_page_token=${encodeURIComponent(next)}` : ''}`);
          for (const m of d.meetings ?? []) found.set(m.uuid, { external_id: m.uuid, at: iso(m.start_time), rec: m });
          next = d.next_page_token;
        } while (next && found.size < LIST_CAP);
        let snext = '';
        do {
          const d = await get(`/users/${u}/meeting_summaries?from=${from.toISOString().slice(0, 19)}Z&to=${to.toISOString().slice(0, 19)}Z&page_size=300${snext ? `&next_page_token=${encodeURIComponent(snext)}` : ''}`).catch(() => ({}));
          for (const s of d.summaries ?? []) if (!found.has(s.meeting_uuid)) found.set(s.meeting_uuid, { external_id: s.meeting_uuid, at: iso(s.meeting_start_time), sum: s });
          snext = d.next_page_token;
        } while (snext && found.size < LIST_CAP);
      }
      return [...found.values()].sort((a, b) => String(a.at).localeCompare(String(b.at)));
    },
    async meeting(item) {
      const id = uuid(item.external_id);
      const summary = await get(`/meetings/${id}/meeting_summary`).catch(() => null);
      const people = await get(`/past_meetings/${id}/participants?page_size=300`).catch(() => null);
      const content = summary?.summary_content ?? [summary?.summary_overview, ...(summary?.summary_details ?? []).map((x) => `${x.label}: ${x.summary}`)].filter(Boolean).join('\n\n');
      return {
        external_id: item.external_id,
        title: item.rec?.topic ?? summary?.meeting_topic ?? item.sum?.meeting_topic,
        occurred_at: item.rec?.start_time ?? summary?.meeting_start_time ?? item.sum?.meeting_start_time,
        duration_min: item.rec?.duration ?? null,
        organiser: summary?.meeting_host_email ?? user,
        attendees: (people?.participants ?? []).map((p) => ({ name: p.name, email: p.user_email || null })),
        summary: content || null,
        action_items: summary?.next_steps?.length ? summary.next_steps : actionsFromSummary(content),
        url: item.rec?.share_url ?? summary?.summary_doc_url ?? null,
      };
    },
    async transcript(item) {
      const file = (item.rec?.recording_files ?? []).find((r) => r.file_type === 'TRANSCRIPT' && r.status !== 'processing');
      return file ? vttToText(await get(file.download_url, { raw: true })) : null;
    },
  };
}

// ----- Microsoft Teams: the campaign's Microsoft 365 app (MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET) -----
// Needs the application permissions OnlineMeetingTranscript.Read.All, OnlineMeetings.Read.All and
// User.Read.All, an application access policy covering the member, and optionally
// OnlineMeetingAiInsight.Read.All for Copilot notes. Reads meetings the member organised.
export function teamsClient({ user, fetch: f = globalThis.fetch, env = process.env }) {
  const GRAPH = 'https://graph.microsoft.com/v1.0';
  let token = null, userId = null;
  async function access() {
    if (token && token.expires > Date.now() + 60_000) return token.value;
    const res = await f(`https://login.microsoftonline.com/${encodeURIComponent(env.MS_TENANT_ID)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env.MS_CLIENT_ID, client_secret: env.MS_CLIENT_SECRET, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }),
    });
    const d = await json(res);
    if (!res.ok) throw new HttpError(502, `Microsoft 365 refused the app's credentials (${d.error ?? res.status})`);
    token = { value: d.access_token, expires: Date.now() + (d.expires_in ?? 3600) * 1000 };
    return token.value;
  }
  async function call(path, accept) {
    const res = await f(path.startsWith('https://') ? path : `${GRAPH}${path}`, { headers: { Authorization: `Bearer ${await access()}`, ...(accept ? { Accept: accept } : {}) } });
    if (accept) return { res, text: await res.text() };
    const d = await json(res);
    if (res.status === 403 && /access policy/i.test(d.error?.message ?? '')) throw new HttpError(422, 'Microsoft 365 has no application access policy for this member. An admin must grant it (docs/meetings-setup.md).');
    if (!res.ok) throw new HttpError(res.status === 404 ? 404 : 502, `Microsoft 365: ${d.error?.message ?? res.status}`);
    return d;
  }
  const id = async () => (userId ??= (await call(`/users/${encodeURIComponent(user)}?$select=id,displayName`)).id);
  const transcripts = new Map();
  return {
    async me() {
      await id();
      await call(`/users/${await id()}/onlineMeetings/getAllTranscripts(meetingOrganizerUserId='${await id()}',startDateTime=${new Date().toISOString()})?$top=1`);
      return { account: user };
    },
    async list(since) {
      const uid = await id();
      const out = new Map();
      let next = `/users/${uid}/onlineMeetings/getAllTranscripts(meetingOrganizerUserId='${uid}',startDateTime=${new Date(since).toISOString()})`;
      while (next && out.size < LIST_CAP) {
        const d = await call(next);
        for (const t of d.value ?? []) {
          out.set(t.meetingId, { external_id: t.meetingId, at: iso(t.createdDateTime), transcriptId: t.id });
          transcripts.set(t.meetingId, t.id);
        }
        next = d['@odata.nextLink'];
      }
      return [...out.values()].sort((a, b) => String(a.at).localeCompare(String(b.at)));
    },
    async meeting(item) {
      const uid = await id();
      const m = await call(`/users/${uid}/onlineMeetings/${encodeURIComponent(item.external_id)}`).catch(() => null);
      if (!m) return null;
      const person = (p) => ({ name: p?.identity?.user?.displayName ?? null, email: p?.upn ?? null });
      let summary = null, actions = null;
      try { // Copilot notes, where the member has a Copilot licence and the app the permission
        const list = await call(`/copilot/users/${uid}/onlineMeetings/${encodeURIComponent(item.external_id)}/aiInsights`);
        const first = list.value?.[0];
        if (first) {
          const ins = await call(`/copilot/users/${uid}/onlineMeetings/${encodeURIComponent(item.external_id)}/aiInsights/${first.id}`);
          summary = (ins.meetingNotes ?? []).map((n) => [`${n.title}: ${n.text}`, ...(n.subpoints ?? []).map((s) => `- ${s.title}: ${s.text}`)].join('\n')).join('\n\n') || null;
          actions = (ins.actionItems ?? []).map((a) => `${a.title}${a.ownerDisplayName ? ` (${a.ownerDisplayName})` : ''}: ${a.text}`);
        }
      } catch { /* no Copilot notes: the transcript is summarised instead */ }
      return {
        external_id: item.external_id,
        title: m.subject,
        occurred_at: m.startDateTime ?? item.at,
        duration_min: m.startDateTime && m.endDateTime ? (Date.parse(m.endDateTime) - Date.parse(m.startDateTime)) / 60000 : null,
        organiser: m.participants?.organizer?.upn ?? user,
        attendees: [person(m.participants?.organizer), ...(m.participants?.attendees ?? []).map(person)],
        summary,
        action_items: actions,
        url: m.joinWebUrl ?? null,
      };
    },
    async transcript(item) {
      const uid = await id();
      const tid = item.transcriptId ?? transcripts.get(item.external_id);
      const path = `/users/${uid}/onlineMeetings/${encodeURIComponent(item.external_id)}/transcripts/${encodeURIComponent(tid)}/content`;
      let { res, text } = await call(path, 'text/vtt');
      if (res.status === 403 && /SpeakerAttribution/i.test(text)) ({ res, text } = await call(path, 'application/vnd.microsoft.graph.transcript+text'));
      return res.ok ? vttToText(text) : null;
    },
  };
}

// ----- Google Meet: each member connects with Google (OAuth client saved by an admin) -----
const GOOGLE_SCOPE = 'openid email https://www.googleapis.com/auth/meetings.space.readonly';
async function googleToken(app, body, f) {
  const res = await f('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: app.client_id, client_secret: app.client_secret, ...body }),
  });
  const d = await json(res);
  if (!res.ok || !d.access_token) throw new HttpError(d.error === 'invalid_grant' ? 422 : 502, d.error === 'invalid_grant' ? 'Google access has expired or was removed. Connect Google again.' : `Google would not link: ${d.error_description ?? d.error ?? res.status}`);
  return d;
}

export function googleClient({ app, refreshToken, fetch: f = globalThis.fetch }) {
  let token = null;
  const names = new Map();
  async function access() {
    if (token && token.expires > Date.now() + 60_000) return token.value;
    const d = await googleToken(app, { grant_type: 'refresh_token', refresh_token: refreshToken }, f);
    token = { value: d.access_token, expires: Date.now() + (d.expires_in ?? 3600) * 1000 };
    return token.value;
  }
  async function get(path) {
    const res = await f(`https://meet.googleapis.com/v2/${path}`, { headers: { Authorization: `Bearer ${await access()}` } });
    const d = await json(res);
    if (!res.ok) throw new HttpError(502, `Google Meet: ${d.error?.message ?? res.status}`);
    return d;
  }
  async function pages(path, key, cap = 2000) {
    const out = [];
    let next = '';
    do {
      const d = await get(`${path}${path.includes('?') ? '&' : '?'}pageSize=100${next ? `&pageToken=${encodeURIComponent(next)}` : ''}`);
      out.push(...(d[key] ?? []));
      next = d.nextPageToken;
    } while (next && out.length < cap);
    return out;
  }
  const who = (p) => p.signedinUser?.displayName ?? p.anonymousUser?.displayName ?? p.phoneUser?.displayName ?? null;
  return {
    async me() { await get('conferenceRecords?pageSize=1'); return { account: 'Google' }; },
    async list(since) {
      const recs = await pages(`conferenceRecords?filter=${encodeURIComponent(`start_time>="${new Date(since).toISOString()}"`)}`, 'conferenceRecords', LIST_CAP);
      return recs.filter((r) => r.endTime).map((r) => ({ external_id: r.name, at: iso(r.startTime), rec: r }))
        .sort((a, b) => String(a.at).localeCompare(String(b.at)));
    },
    async meeting(item) {
      const people = await pages(`${item.external_id}/participants`, 'participants', 300).catch(() => []);
      for (const p of people) names.set(p.name, who(p));
      const notes = await pages(`${item.external_id}/smartNotes`, 'smartNotes', 10).catch(() => []);
      const doc = notes.find((n) => n.docsDestination?.exportUri)?.docsDestination.exportUri ?? null;
      const start = item.rec?.startTime ?? item.at;
      return {
        external_id: item.external_id,
        title: `Google Meet call, ${new Date(start).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London' })}`,
        occurred_at: start,
        duration_min: item.rec?.endTime ? (Date.parse(item.rec.endTime) - Date.parse(start)) / 60000 : null,
        attendees: people.map((p) => ({ name: who(p), email: null })),
        summary: null,
        url: doc,
      };
    },
    async transcript(item) {
      const lines = [];
      for (const t of await pages(`${item.external_id}/transcripts`, 'transcripts', 5)) {
        for (const e of await pages(`${t.name}/entries`, 'transcriptEntries', 3000)) lines.push(`${names.get(e.participant) ?? 'Speaker'}: ${e.text}`);
      }
      return lines.join('\n') || null;
    },
  };
}

// ----- our notetaker bot, on Recall.ai (admin saves the key and region) -----
export const BOT_NAME = 'True and Fair notetaker';
export function recallClient({ key, region = 'eu-central-1', fetch: f = globalThis.fetch }) {
  const base = `https://${region}.recall.ai/api/v1`;
  async function call(method, path, body) {
    const res = await f(`${base}${path}`, {
      method,
      headers: { Authorization: `Token ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const d = await json(res);
    if (res.status === 401 || res.status === 403) throw new HttpError(422, 'Recall.ai did not accept the notetaker key. An admin should check it on the Meetings screen.');
    if (!res.ok) throw new HttpError(502, `Notetaker bot: ${d.detail ?? JSON.stringify(d).slice(0, 200) ?? res.status}`);
    return d;
  }
  const download = async (url) => (url ? json(await f(url)) : null);
  return {
    create: ({ meetingUrl, joinAt }) => call('POST', '/bot/', {
      meeting_url: meetingUrl,
      bot_name: BOT_NAME,
      ...(joinAt ? { join_at: joinAt } : {}),
      recording_config: { transcript: { provider: { recallai_streaming: { mode: 'prioritize_accuracy', language_code: 'en' } } } },
    }).then((b) => ({ id: b.id, status: b.status_changes?.at(-1)?.code ?? 'requested' })),
    async get(id) {
      const b = await call('GET', `/bot/${encodeURIComponent(id)}/`);
      const last = b.status_changes?.at(-1);
      const rec = b.recordings?.[0];
      const t = rec?.media_shortcuts?.transcript;
      const status = last?.code ?? 'requested';
      const failed = status === 'fatal';
      const done = failed || (status === 'done' && (!t || ['done', 'failed', 'deleted'].includes(t.status?.code)));
      return { status, done, failed, error: failed ? last?.message ?? last?.sub_code ?? 'The bot could not record' : null, raw: b };
    },
    async notes(bot, row) {
      const rec = bot.raw.recordings?.[0];
      const t = rec?.media_shortcuts?.transcript;
      if (!rec || t?.status?.code !== 'done') return null;
      const parts = (await download(t.data?.download_url)) ?? [];
      const people = (await download(rec.media_shortcuts?.participant_events?.data?.participants_download_url).catch(() => null)) ?? [];
      const transcript = parts.map((p) => `${p.participant?.name ?? 'Speaker'}: ${(p.words ?? []).map((w) => w.text).join(' ')}`).join('\n');
      return {
        external_id: bot.raw.id,
        title: row.title ?? 'Call recorded by our notetaker',
        occurred_at: rec.started_at ?? row.created_at,
        duration_min: rec.started_at && rec.completed_at ? (Date.parse(rec.completed_at) - Date.parse(rec.started_at)) / 60000 : null,
        attendees: (people.length ? people : parts.map((p) => p.participant ?? {})).filter((p) => p.name && p.name !== BOT_NAME).map((p) => ({ name: p.name, email: p.email ?? null })),
        transcript,
        url: row.meeting_url,
      };
    },
  };
}

// ----- choosing a client for a member's link -----
export const LINKED_PROVIDERS = ['fireflies', 'granola', 'zoom', 'teams', 'google'];

export async function providerFor(link, { settings, fetch: f }) {
  switch (link.provider) {
    case 'fireflies': return firefliesClient({ key: link.secret, fetch: f });
    case 'granola': return granolaClient({ key: link.secret, fetch: f });
    case 'zoom': {
      const s = await settings(['zoom_account_id', 'zoom_client_id', 'zoom_client_secret']);
      if (!s.zoom_account_id || !s.zoom_client_id || !s.zoom_client_secret) throw new HttpError(409, 'An admin needs to set up Zoom on the Meetings screen first.');
      return zoomClient({ app: { account_id: s.zoom_account_id, client_id: s.zoom_client_id, client_secret: s.zoom_client_secret }, user: link.secret, fetch: f });
    }
    case 'teams':
      if (!process.env.MS_TENANT_ID || !process.env.MS_CLIENT_ID || !process.env.MS_CLIENT_SECRET) throw new HttpError(409, 'Teams needs the Microsoft 365 connection (docs/meetings-setup.md).');
      return teamsClient({ user: link.secret, fetch: f });
    case 'google': return googleClient({ app: await googleApp(settings), refreshToken: link.secret, fetch: f });
    default: throw new HttpError(400, `Unknown tool ${link.provider}`);
  }
}

async function googleApp(settings) {
  const s = await settings(['google_client_id', 'google_client_secret']);
  if (!s.google_client_id || !s.google_client_secret) throw new HttpError(409, 'An admin needs to set up Google Meet on the Meetings screen first.');
  return { client_id: s.google_client_id, client_secret: s.google_client_secret };
}

export async function oauthStart(provider, { settings }, redirectUri, state) {
  if (provider !== 'google') throw new HttpError(400, 'Only Google links this way');
  const app = await googleApp(settings);
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: app.client_id, redirect_uri: redirectUri, response_type: 'code', scope: GOOGLE_SCOPE,
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state,
  })}`;
}

// Returns { secret: refresh token, account: the Google email from the id token }.
export async function oauthFinish(provider, { settings, fetch: f }, code, redirectUri) {
  if (provider !== 'google') throw new HttpError(400, 'Only Google links this way');
  const t = await googleToken(await googleApp(settings), { grant_type: 'authorization_code', code, redirect_uri: redirectUri }, f);
  if (!t.refresh_token) throw new HttpError(422, 'Google did not grant lasting access. Remove the CRM from your Google account permissions and connect again.');
  let account = 'Google';
  try { account = JSON.parse(Buffer.from(t.id_token.split('.')[1], 'base64url').toString('utf8')).email ?? account; } catch { /* keep the default */ }
  return { secret: t.refresh_token, account };
}

export async function recallFor({ settings, fetch: f }) {
  const s = await settings(['recall_api_key', 'recall_region']);
  return s.recall_api_key ? recallClient({ key: s.recall_api_key, region: s.recall_region ?? 'eu-central-1', fetch: f }) : null;
}

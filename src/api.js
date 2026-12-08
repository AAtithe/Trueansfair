import { AsyncLocalStorage } from 'node:async_hooks';
import { timingSafeEqual } from 'node:crypto';
import { createMailer } from './mail.js';
import { NOW, TODAY, daysAgo, weekOf, isUniqueViolation } from './db.js';
import {
  GOAL, WORKSTREAMS, SEGMENTS, STAGES, ALL_STAGES, STAGE_LABELS, SUPPORT_STAGES, STANCES, CHANNELS, OUTCOMES,
  ACTION_TYPES, IFRS_STATUS, MILESTONE_STATUS, METRICS, LEGAL_BODY_TYPES, LEGAL_STATUS, LEGAL_CONCLUSIONS,
  MESSAGE_STATUS, MESSAGE_KINDS, MESSAGE_CHANNELS, FOLLOW_UP_DAYS, PLACEHOLDER, followUpDraft, BOARD_STATUS, BOARD_PRIORITY, GROUP_COLOURS,
  workstreamFor, stageIndex, engagementScore, priority, governanceWeight, jurisdictionPriority, openSignupUntil, accessEnded, isGuest, GUEST_HIDDEN_KEYS, GUEST_BLOCKED,
  MEMBER_EVENTS, VISIT_GAP_MINUTES, ACCESS_DETAIL_RETENTION_DAYS,
} from './domain.js';
import { registerNotion } from './notion-routes.js';
import { registerBoards } from './boards.js';
import { SURVEY_CAMPAIGN } from '../public/playbook.js';
import { registerMeetings } from './meeting-routes.js';
import { createSummariser } from './meeting-summary.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const fail = (msg, status = 422) => { throw new HttpError(status, msg); };

// ---------- value helpers ----------

export function toTs(value) {
  const d = value ? new Date(value) : new Date();
  if (Number.isNaN(d.getTime())) fail(`Invalid date: ${value}`);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

export function parseTs(ts) {
  return new Date(ts.includes('T') ? ts : ts.replace(' ', 'T') + 'Z');
}

export function toDate(value, field) {
  if (value === null || value === '' || value === undefined) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(new Date(value).getTime())) fail(`${field} must be YYYY-MM-DD`);
  return value;
}

export function toInt(value, field, { min, max, nullable = true } = {}) {
  if (value === null || value === '' || value === undefined) {
    if (nullable) return null;
    fail(`${field} is required`);
  }
  const n = Number(value);
  if (!Number.isInteger(n)) fail(`${field} must be a whole number`);
  if (min !== undefined && n < min) fail(`${field} must be at least ${min}`);
  if (max !== undefined && n > max) fail(`${field} must be at most ${max}`);
  return n;
}

function toNum(value, field) {
  if (value === null || value === '' || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) fail(`${field} must be a positive number`);
  return n;
}

export function toText(value, field, { required = false, max = 4000 } = {}) {
  if (value === null || value === undefined || String(value).trim() === '') {
    if (required) fail(`${field} is required`);
    return null;
  }
  const s = String(value).trim();
  if (s.length > max) fail(`${field} is too long`);
  return s;
}

function toUrl(value, field, opts) {
  const s = toText(value, field, { ...opts, max: 500 });
  if (s && !/^https?:\/\//i.test(s)) fail(`${field} must start with http:// or https://`);
  return s;
}

export function oneOf(value, allowed, field, fallback) {
  if (value === undefined || value === null || value === '') {
    if (fallback !== undefined) return fallback;
    fail(`${field} is required`);
  }
  if (!allowed.includes(value)) fail(`${field} must be one of: ${allowed.join(', ')}`);
  return value;
}

const bool = (v) => (v === true || v === 1 || v === '1' || v === 'true' || v === 'yes' ? 1 : 0);

// ---------- CSV ----------

export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows;
}

function csvCell(v) {
  if (v === null || v === undefined) return '';
  let s = String(v);
  if (/^[=+\-@]/.test(s)) s = `'${s}`; // stop spreadsheet formula injection
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// ---------- API ----------

export function createApi(db, { mailer = createMailer(), fetch, summariser = createSummariser(), auth = null } = {}) {
  const routes = [];
  const route = (method, pattern, handler) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '(\\d+)'; }) + '$');
    routes.push({ method, re, keys, handler });
  };

  const one = async (sql, ...p) => (await db.query(sql, p))[0];
  const all = (sql, ...p) => db.query(sql, p);
  const run = (sql, ...p) => db.query(sql, p);
  const insert = async (sql, ...p) => (await db.query(`${sql} RETURNING id`, p))[0].id;
  const tx = (fn) => db.tx(fn);
  const each = (rows, fn) => Promise.all(rows.map(fn));

  const member = async (id, field = 'team member') => {
    if (id === null || id === undefined || id === '') return null;
    const m = await one('SELECT * FROM team_members WHERE id = ?', toInt(id, field));
    if (!m) fail(`Unknown ${field}`);
    return m;
  };

  // With sign-in on, the signed-in member is who did it: identity fields in the body are ignored,
  // so nobody can log work, move a stage or verify evidence in someone else's name.
  // Per request, so concurrent requests on one instance never see each other's user.
  const signedIn = new AsyncLocalStorage();
  const me = () => signedIn.getStore() ?? null;
  const actor = (id, field) => me() ?? member(id, field);
  const adminOnly = () => { if (me() && !me().is_admin) fail('Only an admin can do that', 403); };

  const jurisdiction = async (id) => {
    if (id === null || id === undefined || id === '') return null;
    const j = await one('SELECT * FROM jurisdictions WHERE id = ?', toInt(id, 'jurisdiction'));
    if (!j) fail('Unknown jurisdiction');
    return j;
  };

  const getStakeholder = async (id) => {
    const s = await one('SELECT * FROM stakeholders WHERE id = ?', id);
    if (!s) fail('Stakeholder not found', 404);
    return s;
  };

  const activitiesFor = (id) => all(
    `SELECT a.*, c.name AS contact_name, m.name AS member_name
       FROM activities a
       LEFT JOIN contacts c ON c.id = a.contact_id
       LEFT JOIN team_members m ON m.id = a.team_member_id
      WHERE a.stakeholder_id = ? ORDER BY a.occurred_at DESC, a.id DESC`, id);

  const recentByStakeholder = async () => {
    const recent = await all(`SELECT stakeholder_id, outcome, direction, occurred_at FROM activities WHERE occurred_at >= ${daysAgo(90)}`);
    const byId = new Map();
    for (const a of recent) {
      if (!byId.has(a.stakeholder_id)) byId.set(a.stakeholder_id, []);
      byId.get(a.stakeholder_id).push(a);
    }
    return byId;
  };

  const decorate = (s, acts) => {
    const engagement = engagementScore(s, acts.map((a) => ({ ...a, occurred_at: parseTs(a.occurred_at) })));
    const ws = workstreamFor(s.segment);
    return {
      ...s,
      workstream: ws,
      workstream_label: WORKSTREAMS[ws].label,
      segment_label: SEGMENTS[s.segment]?.label ?? s.segment,
      stage_label: STAGE_LABELS[s.stage] ?? s.stage,
      engagement,
      priority: priority(s),
    };
  };

  const recordStage = (id, from, to, by, note) =>
    run('INSERT INTO stage_history (stakeholder_id, from_stage, to_stage, changed_by, note) VALUES (?,?,?,?,?)', id, from, to, by ?? null, note ?? null);

  // ----- meta -----
  route('GET', '/api/meta', () => ({
    goal: GOAL, workstreams: WORKSTREAMS, segments: SEGMENTS, stages: STAGES, all_stages: ALL_STAGES,
    stage_labels: STAGE_LABELS, support_stages: SUPPORT_STAGES, stances: STANCES, channels: CHANNELS,
    outcomes: OUTCOMES, action_types: ACTION_TYPES, ifrs_status: IFRS_STATUS, milestone_status: MILESTONE_STATUS, metrics: METRICS,
    legal_body_types: LEGAL_BODY_TYPES, legal_status: LEGAL_STATUS, legal_conclusions: LEGAL_CONCLUSIONS,
    message_status: MESSAGE_STATUS, message_kinds: MESSAGE_KINDS, message_channels: MESSAGE_CHANNELS, mail_enabled: mailer.enabled,
    board_status: BOARD_STATUS, board_priority: BOARD_PRIORITY, group_colours: GROUP_COLOURS,
  }));

  // ----- team -----
  const memberFields = (b, existing = {}) => ({
    name: toText(b.name ?? existing.name, 'name', { required: true, max: 120 }),
    email: toText(b.email ?? existing.email, 'email', { max: 200 }),
    role: toText(b.role ?? existing.role, 'role', { max: 120 }),
    focus_segment: b.focus_segment === undefined ? existing.focus_segment ?? null
      : b.focus_segment ? oneOf(b.focus_segment, Object.keys(WORKSTREAMS), 'focus_segment') : null,
    weekly_target: toInt(b.weekly_target ?? existing.weekly_target ?? 15, 'weekly_target', { min: 0, max: 500, nullable: false }),
    active: b.active === undefined ? existing.active ?? 1 : bool(b.active),
  });

  // ----- access log -----
  // member_events: who signed in and from where, refused sign-ins, password resets and changes, and
  // every change to a membership or profile with who made it. Read by admins (whole team) and by each
  // member (their own record), never by other members, because it holds IP addresses and devices.
  const logEvent = (memberId, event, { actor: by = null, detail = null, meta = {} } = {}) =>
    run('INSERT INTO member_events (team_member_id, actor_id, event, detail, ip, device) VALUES (?,?,?,?,?,?)',
      memberId, by, event, detail ? String(detail).slice(0, 500) : null, meta.ip ? String(meta.ip).slice(0, 64) : null, meta.device ? String(meta.device).slice(0, 120) : null);
  const recentEvent = async (memberId, event, minutes) => Boolean(await one(
    'SELECT 1 AS x FROM member_events WHERE team_member_id = ? AND event = ? AND created_at >= ? LIMIT 1', memberId, event, toTs(Date.now() - minutes * 60_000)));
  const eventRows = (where, ...p) => all(`SELECT e.*, a.name AS actor_name, t.name AS member_name FROM member_events e
      LEFT JOIN team_members a ON a.id = e.actor_id JOIN team_members t ON t.id = e.team_member_id
      WHERE ${where} ORDER BY e.created_at DESC, e.id DESC LIMIT 200`, ...p)
    .then((rows) => rows.map((e) => ({ ...e, label: MEMBER_EVENTS[e.event] ?? e.event })));
  const canSeeAccess = (id) => !me() || me().is_admin || me().id === id;

  // Called on every signed-in request. A request after VISIT_GAP_MINUTES of quiet is a new visit and is
  // logged as a sign-in; otherwise last_seen_at moves on at most every five minutes, so an ordinary
  // request costs no write. The conditional UPDATE stops parallel first requests logging twice.
  const touch = async (m, meta = {}) => {
    const seen = m.last_seen_at ? parseTs(m.last_seen_at).getTime() : 0;
    const quiet = Date.now() - seen;
    if (quiet < 5 * 60_000) return;
    const now = toTs();
    if (quiet >= VISIT_GAP_MINUTES * 60_000) {
      const won = await one(`UPDATE team_members SET last_seen_at = ?, last_sign_in_at = ?, sign_in_count = sign_in_count + 1
                              WHERE id = ? AND (last_seen_at IS NULL OR last_seen_at < ?) RETURNING id`,
        now, now, m.id, toTs(Date.now() - VISIT_GAP_MINUTES * 60_000));
      if (!won) return;
      await logEvent(m.id, 'signed_in', { actor: m.id, meta });
      await run(`UPDATE member_events SET ip = NULL, device = NULL WHERE created_at < ${daysAgo(ACCESS_DETAIL_RETENTION_DAYS)} AND (ip IS NOT NULL OR device IS NOT NULL)`);
      return;
    }
    await run('UPDATE team_members SET last_seen_at = ? WHERE id = ?', now, m.id);
  };
  const firstVisit = async (m, event, detail, meta) => {
    const now = toTs();
    await run('UPDATE team_members SET last_seen_at = ?, last_sign_in_at = ?, sign_in_count = sign_in_count + 1 WHERE id = ?', now, now, m.id);
    await logEvent(m.id, event, { actor: m.id, detail, meta });
  };
  // A refused sign-in is worth knowing about (a deactivated member still trying, or someone else's
  // account using a member's email). Logged at most once every ten minutes per member and reason.
  const refuse = async (m, reason, meta) => {
    const logged = m && await one('SELECT 1 AS x FROM member_events WHERE team_member_id = ? AND event = ? AND detail = ? AND created_at >= ? LIMIT 1',
      m.id, 'sign_in_refused', reason, toTs(Date.now() - 10 * 60_000));
    if (m && !logged) await logEvent(m.id, 'sign_in_refused', { detail: reason, meta });
    fail(reason, 403);
  };

  // What an admin changed on a membership, in words, for the log.
  const describeChange = (before, after) => {
    const out = [];
    const txt = (v) => (v === null || v === undefined || v === '' ? 'blank' : v);
    if (after.name !== before.name) out.push(`name ${txt(before.name)} to ${txt(after.name)}`);
    if ((after.email ?? '').toLowerCase() !== (before.email ?? '').toLowerCase()) out.push(before.auth_sub ? 'email changed; sign-in link cleared' : 'email changed');
    if ((after.role ?? null) !== (before.role ?? null)) out.push(`role ${txt(before.role)} to ${txt(after.role)}`);
    if ((after.focus_segment ?? null) !== (before.focus_segment ?? null)) out.push(`focus ${txt(WORKSTREAMS[before.focus_segment]?.label ?? before.focus_segment)} to ${txt(WORKSTREAMS[after.focus_segment]?.label ?? after.focus_segment)}`);
    if (after.weekly_target !== before.weekly_target) out.push(`weekly target ${before.weekly_target} to ${after.weekly_target}`);
    if (after.active !== before.active) out.push(after.active ? 'reactivated' : 'deactivated');
    if (after.is_admin !== before.is_admin) out.push(after.is_admin ? 'admin rights granted' : 'admin rights removed');
    if ((after.access_until ?? null) !== (before.access_until ?? null)) out.push(after.access_until ? `guest access ends ${after.access_until.slice(0, 10)}` : 'kept on the team (guest end date removed)');
    return out.join('; ');
  };

  route('GET', '/api/team', async () => (await all('SELECT * FROM team_members ORDER BY active DESC, name')).map(withoutSub));

  route('GET', '/api/team/events', async ({ query }) => {
    adminOnly();
    const event = query.get('event');
    return event ? eventRows('e.event = ?', oneOf(event, Object.keys(MEMBER_EVENTS), 'event')) : eventRows('TRUE');
  });

  // Admin sends a member a password reset code. The member enters it on the sign-in screen
  // (Forgot your password) with a new password. Nobody, admin included, ever sees or sets the password.
  route('POST', '/api/team/:id/password-reset', async ({ params, headers }) => {
    adminOnly();
    const m = await one('SELECT * FROM team_members WHERE id = ?', params.id);
    if (!m) fail('Team member not found', 404);
    if (!auth?.enabled) fail('Sign-in is off on this copy of the CRM, so there is no password to reset');
    if (!m.email) fail('Add an email address for this member first');
    if (!m.active) fail('This member is inactive. Reactivate them before resetting their password');
    if (await recentEvent(m.id, 'password_reset_sent', 2)) fail('A reset code went to this member in the last two minutes. Ask them to check their inbox and spam folder');
    await auth.sendPasswordReset(m.email, headers.host ? `https://${headers.host}` : undefined);
    await logEvent(m.id, 'password_reset_sent', { actor: me()?.id ?? null, detail: `Code emailed to the member's address${me() ? ` by ${me().name}` : ''}` });
    return { ok: true, sent_to: m.email };
  });

  // Your own profile. Name, phone, location and a short note on what you do are yours to change.
  // Email (it is the sign-in), role, focus, target, admin rights and access stay with admins.
  const selfFields = (b, existing) => {
    const phone = toText(b.phone === undefined ? existing.phone : b.phone, 'phone', { max: 40 });
    if (phone && !/^[0-9+()\-.\s]{5,40}$/.test(phone)) fail('phone may hold digits, spaces and + ( ) - . only');
    return {
      name: toText(b.name === undefined ? existing.name : b.name, 'name', { required: true, max: 120 }),
      phone,
      location: toText(b.location === undefined ? existing.location : b.location, 'location', { max: 120 }),
      bio: toText(b.bio === undefined ? existing.bio : b.bio, 'bio', { max: 1000 }),
    };
  };
  const myRecord = async (who) => {
    const m = await one('SELECT * FROM team_members WHERE id = ?', who.id);
    return { ...withoutSub(m), events: await eventRows('e.team_member_id = ?', m.id) };
  };
  route('GET', '/api/me', async ({ query }) => {
    const who = await actor(query.get('team_member_id'), 'team_member_id');
    if (!who) fail('Choose who you are first');
    return myRecord(who);
  });
  route('PATCH', '/api/me', async ({ body }) => {
    const who = await actor(body.team_member_id, 'team_member_id');
    if (!who) fail('Choose who you are first');
    const m = await one('SELECT * FROM team_members WHERE id = ?', who.id);
    const f = selfFields(body, m);
    const changed = Object.keys(f).filter((k) => (f[k] ?? null) !== (m[k] ?? null));
    if (changed.length) {
      await run(`UPDATE team_members SET name = ?, phone = ?, location = ?, bio = ?, updated_at = ${NOW} WHERE id = ?`, f.name, f.phone, f.location, f.bio, m.id);
      await logEvent(m.id, 'profile_updated', { actor: m.id, detail: `Changed ${changed.join(', ')}` });
    }
    return myRecord(m);
  });

  route('POST', '/api/team', async ({ body }) => {
    adminOnly();
    const f = memberFields(body);
    f.is_admin = bool(body.is_admin);
    try {
      const id = await insert('INSERT INTO team_members (name,email,role,focus_segment,weekly_target,active,is_admin) VALUES (?,?,?,?,?,?,?)',
        f.name, f.email, f.role, f.focus_segment, f.weekly_target, f.active, f.is_admin);
      await logEvent(id, 'member_added', { actor: me()?.id ?? null, detail: [f.role, f.is_admin ? 'admin' : null].filter(Boolean).join('; ') || null });
      return { status: 201, body: withoutSub(await one('SELECT * FROM team_members WHERE id = ?', id)) };
    } catch (e) {
      if (isUniqueViolation(e)) fail('That email is already on the team');
      throw e;
    }
  });

  route('GET', '/api/team/:id', async ({ params }) => {
    const m = await one('SELECT * FROM team_members WHERE id = ?', params.id);
    if (!m) fail('Team member not found', 404);
    return {
      ...withoutSub(m),
      checkins: await all(`SELECT c.*, l.name AS led_by_name FROM checkins c LEFT JOIN team_members l ON l.id = c.led_by
                      WHERE c.team_member_id = ? ORDER BY c.checkin_date DESC, c.id DESC`, m.id),
      weekly: await all(`SELECT ${weekOf('occurred_at')} AS week, COUNT(*) AS n
                     FROM activities WHERE team_member_id = ? AND occurred_at >= ${daysAgo(84)}
                    GROUP BY week ORDER BY week`, m.id),
      owned: await all('SELECT id, name, segment, stage FROM stakeholders WHERE owner_id = ? ORDER BY name', m.id),
      jurisdictions: await all('SELECT id, name FROM jurisdictions WHERE owner_id = ? ORDER BY name', m.id),
      open_tasks: await all(`SELECT t.*, s.name AS stakeholder_name FROM tasks t LEFT JOIN stakeholders s ON s.id = t.stakeholder_id
                        WHERE t.assigned_to = ? AND t.done = 0 ORDER BY t.due_date IS NULL, t.due_date`, m.id),
      // The access log only for admins and the member themselves; null tells the screen to hide it.
      events: canSeeAccess(m.id) ? await eventRows('e.team_member_id = ?', m.id) : null,
    };
  });

  route('PATCH', '/api/team/:id', async ({ params, body }) => {
    const m = await one('SELECT * FROM team_members WHERE id = ?', params.id);
    if (!m) fail('Team member not found', 404);
    adminOnly();
    const f = memberFields(body, m);
    f.is_admin = body.is_admin === undefined ? m.is_admin : bool(body.is_admin);
    // Clearing access_until keeps a guest on the team after open sign-up ends.
    f.access_until = body.access_until === undefined ? m.access_until : body.access_until ? toTs(body.access_until) : null;
    if (me()?.id === m.id && (!f.is_admin || !f.active)) fail('You cannot remove your own admin rights or deactivate yourself; ask another admin');
    // A changed email is a different person: the sign-in binding is cleared and rebinds on their first sign-in.
    const sub = (f.email ?? '').toLowerCase() === (m.email ?? '').toLowerCase() ? m.auth_sub : null;
    try {
      await run(`UPDATE team_members SET name=?, email=?, role=?, focus_segment=?, weekly_target=?, active=?, is_admin=?, auth_sub=?, access_until=?, updated_at=${NOW} WHERE id=?`,
        f.name, f.email, f.role, f.focus_segment, f.weekly_target, f.active, f.is_admin, sub, f.access_until, m.id);
      const said = describeChange(m, f);
      if (said) await logEvent(m.id, 'member_updated', { actor: me()?.id ?? null, detail: said });
    } catch (e) {
      if (isUniqueViolation(e)) fail('That email is already on the team');
      throw e;
    }
    return withoutSub(await one('SELECT * FROM team_members WHERE id = ?', m.id));
  });

  route('POST', '/api/team/:id/checkins', async ({ params, body }) => {
    const m = await one('SELECT * FROM team_members WHERE id = ?', params.id);
    if (!m) fail('Team member not found', 404);
    const led = await actor(body.led_by, 'led_by');
    const id = await insert(`INSERT INTO checkins (team_member_id, led_by, checkin_date, wellbeing, workload, wins, blockers, support_needed, actions)
                   VALUES (?,?,?,?,?,?,?,?,?)`,
      m.id, led?.id ?? null, toDate(body.checkin_date, 'checkin_date') ?? new Date().toISOString().slice(0, 10),
      toInt(body.wellbeing, 'wellbeing', { min: 1, max: 5, nullable: false }),
      toInt(body.workload, 'workload', { min: 1, max: 5, nullable: false }),
      toText(body.wins, 'wins'), toText(body.blockers, 'blockers'),
      toText(body.support_needed, 'support_needed'), toText(body.actions, 'actions'));
    return { status: 201, body: await one('SELECT * FROM checkins WHERE id = ?', id) };
  });

  // ----- jurisdictions -----
  const jurisdictionFields = async (b, e = {}) => {
    const pick = (k) => (b[k] === undefined ? e[k] : b[k]);
    return {
      name: toText(pick('name'), 'name', { required: true, max: 120 }),
      code: toText(pick('code'), 'code', { max: 10 }),
      region: toText(pick('region'), 'region', { max: 60 }),
      ifrs_status: oneOf(pick('ifrs_status'), Object.keys(IFRS_STATUS), 'ifrs_status', 'required'),
      monitoring_board: bool(pick('monitoring_board')),
      asaf: bool(pick('asaf')),
      iosco_board: bool(pick('iosco_board')),
      receptiveness: toInt(pick('receptiveness') ?? 3, 'receptiveness', { min: 1, max: 5, nullable: false }),
      stance: oneOf(pick('stance'), STANCES, 'stance', 'neutral'),
      owner_id: (await member(pick('owner_id'), 'owner'))?.id ?? null,
      key_bodies: toText(pick('key_bodies'), 'key_bodies'),
      route: toText(pick('route'), 'route'),
      notes: toText(pick('notes'), 'notes', { max: 20000 }),
    };
  };

  const jurisdictionRollup = async () => {
    const rows = await all(`SELECT j.*, m.name AS owner_name FROM jurisdictions j LEFT JOIN team_members m ON m.id = j.owner_id ORDER BY j.name`);
    const st = await all('SELECT jurisdiction_id, stage FROM stakeholders WHERE jurisdiction_id IS NOT NULL');
    return rows.map((j) => {
      const mine = st.filter((s) => s.jurisdiction_id === j.id);
      const best = mine.filter((s) => s.stage !== 'declined').reduce((b, s) => Math.max(b, stageIndex(s.stage)), -1);
      return {
        ...j,
        stakeholders: mine.length,
        supportive: mine.filter((s) => SUPPORT_STAGES.includes(s.stage)).length,
        acted: mine.filter((s) => s.stage === 'acted').length,
        best_stage: best >= 0 ? STAGES[best] : null,
        best_stage_label: best >= 0 ? STAGE_LABELS[STAGES[best]] : 'No contact',
        weight: governanceWeight(j),
        priority: jurisdictionPriority(j),
      };
    });
  };

  route('GET', '/api/jurisdictions', async () => (await jurisdictionRollup()).sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name)));

  route('POST', '/api/jurisdictions', async ({ body }) => {
    const f = await jurisdictionFields(body);
    try {
      const id = await insert(`INSERT INTO jurisdictions (name,code,region,ifrs_status,monitoring_board,asaf,iosco_board,receptiveness,stance,owner_id,key_bodies,route,notes)
                     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        f.name, f.code, f.region, f.ifrs_status, f.monitoring_board, f.asaf, f.iosco_board, f.receptiveness, f.stance, f.owner_id, f.key_bodies, f.route, f.notes);
      return { status: 201, body: await one('SELECT * FROM jurisdictions WHERE id = ?', id) };
    } catch (e) {
      if (isUniqueViolation(e)) fail('That jurisdiction already exists');
      throw e;
    }
  });

  route('GET', '/api/jurisdictions/:id', async ({ params }) => {
    const j = (await jurisdictionRollup()).find((x) => x.id === params.id);
    if (!j) fail('Jurisdiction not found', 404);
    const byId = await recentByStakeholder();
    const people = (await all(`SELECT s.*, m.name AS owner_name FROM stakeholders s LEFT JOIN team_members m ON m.id = s.owner_id
                         WHERE s.jurisdiction_id = ? ORDER BY s.influence DESC, s.name`, j.id)).map((s) => decorate(s, byId.get(s.id) ?? []));
    return { ...j, stakeholders_list: people };
  });

  route('PATCH', '/api/jurisdictions/:id', async ({ params, body }) => {
    const j = await one('SELECT * FROM jurisdictions WHERE id = ?', params.id);
    if (!j) fail('Jurisdiction not found', 404);
    const f = await jurisdictionFields(body, j);
    try {
      await run(`UPDATE jurisdictions SET name=?, code=?, region=?, ifrs_status=?, monitoring_board=?, asaf=?, iosco_board=?, receptiveness=?, stance=?,
                  owner_id=?, key_bodies=?, route=?, notes=? WHERE id=?`,
        f.name, f.code, f.region, f.ifrs_status, f.monitoring_board, f.asaf, f.iosco_board, f.receptiveness, f.stance, f.owner_id, f.key_bodies, f.route, f.notes, j.id);
    } catch (e) {
      if (isUniqueViolation(e)) fail('That jurisdiction already exists');
      throw e;
    }
    return one('SELECT * FROM jurisdictions WHERE id = ?', j.id);
  });

  // ----- survey request: the headline ask to institutional investors -----
  route('GET', '/api/survey-request', async () => {
    const byId = await recentByStakeholder();
    const rows = (await all(`SELECT s.*, m.name AS owner_name, j.name AS jurisdiction_name FROM stakeholders s
                        LEFT JOIN team_members m ON m.id = s.owner_id LEFT JOIN jurisdictions j ON j.id = s.jurisdiction_id
                       WHERE s.segment IN ('investor_institutional','investor_portfolio','investor_network','insurer')
                       ORDER BY s.aum_bn DESC NULLS LAST, s.name`)).map((s) => decorate(s, byId.get(s.id) ?? []));
    const signed = rows.filter((s) => s.stage === 'acted' && s.action_type === 'survey_request');
    const investors = rows.filter((s) => s.segment !== 'investor_network');
    return {
      signatories: signed,
      networks: rows.filter((s) => s.segment === 'investor_network'),
      pipeline: investors.filter((s) => !signed.includes(s) && s.stage !== 'declined'),
      totals: {
        signatories: signed.length,
        aum_bn: signed.reduce((a, s) => a + (s.aum_bn ?? 0), 0),
        countries: new Set(signed.map((s) => s.jurisdiction_id).filter(Boolean)).size,
        pipeline_aum_bn: investors.filter((s) => !signed.includes(s) && SUPPORT_STAGES.includes(s.stage)).reduce((a, s) => a + (s.aum_bn ?? 0), 0),
      },
    };
  });

  // ----- legal route -----
  const LEGAL_ORDER = Object.keys(LEGAL_STATUS);
  const legalIndex = (st) => LEGAL_ORDER.indexOf(st);
  const legalAtLeast = async (st) => {
    const ok = LEGAL_ORDER.slice(legalIndex(st));
    return (await one(`SELECT COUNT(*) AS v FROM legal_reviews WHERE status IN (${ok.map(() => '?').join(',')})`, ...ok)).v;
  };

  const legalFields = async (b, e = {}) => {
    const pick = (k) => (b[k] === undefined ? e[k] : b[k]);
    const j = await jurisdiction(pick('jurisdiction_id'));
    if (!j) fail('jurisdiction is required');
    const stakeholderId = pick('stakeholder_id');
    if (stakeholderId !== null && stakeholderId !== undefined && stakeholderId !== '') {
      if (!(await one('SELECT id FROM stakeholders WHERE id = ?', toInt(stakeholderId, 'stakeholder')))) fail('Unknown stakeholder');
    }
    const conclusion = pick('conclusion') || null;
    if (conclusion && !LEGAL_CONCLUSIONS[conclusion]) fail(`conclusion must be one of: ${Object.keys(LEGAL_CONCLUSIONS).join(', ')}`);
    const f = {
      jurisdiction_id: j.id,
      body_type: oneOf(pick('body_type'), Object.keys(LEGAL_BODY_TYPES), 'body_type'),
      body_name: toText(pick('body_name'), 'body_name', { required: true, max: 160 }),
      stakeholder_id: stakeholderId ? toInt(stakeholderId, 'stakeholder') : null,
      remit_text: toText(pick('remit_text'), 'remit_text', { max: 8000 }),
      remit_source_url: toUrl(pick('remit_source_url'), 'remit_source_url'),
      status: oneOf(pick('status'), LEGAL_ORDER, 'status', 'not_started'),
      counsel: toText(pick('counsel'), 'counsel', { max: 200 }),
      opinion_url: toUrl(pick('opinion_url'), 'opinion_url'),
      conclusion,
      next_step: toText(pick('next_step'), 'next_step', { max: 500 }),
      next_date: toDate(pick('next_date'), 'next_date'),
      owner_id: (await member(pick('owner_id'), 'owner'))?.id ?? null,
      notes: toText(pick('notes'), 'notes', { max: 20000 }),
    };
    // Each status needs the evidence that makes it true. A regulator is only put on
    // notice with a final opinion that supports the breach argument.
    const at = legalIndex(f.status);
    if (at >= legalIndex('remit_mapped') && (!f.remit_text || !f.remit_source_url)) fail('Mapping the remit needs the statutory wording and a link to its source');
    if (at >= legalIndex('counsel_instructed') && !f.counsel) fail('Name the counsel instructed');
    if (at >= legalIndex('opinion_final') && (!f.opinion_url || !f.conclusion)) fail('A final opinion needs a link to the opinion and its conclusion');
    if (at >= legalIndex('raised') && !['breach_arguable', 'breach_strong'].includes(f.conclusion)) fail('Only put a regulator on notice where counsel concludes a breach is arguable');
    if (at >= legalIndex('raised') && f.status !== e.status) adminOnly();
    return f;
  };

  const LEGAL_SELECT = `SELECT l.*, j.name AS jurisdiction_name, j.code AS jurisdiction_code, m.name AS owner_name, s.name AS stakeholder_name
                          FROM legal_reviews l JOIN jurisdictions j ON j.id = l.jurisdiction_id
                          LEFT JOIN team_members m ON m.id = l.owner_id LEFT JOIN stakeholders s ON s.id = l.stakeholder_id`;
  const decorateLegal = (l) => ({
    ...l,
    body_type_label: LEGAL_BODY_TYPES[l.body_type],
    status_label: LEGAL_STATUS[l.status],
    status_index: legalIndex(l.status),
    conclusion_label: l.conclusion ? LEGAL_CONCLUSIONS[l.conclusion] : null,
    overdue: Boolean(l.next_date && l.next_date < new Date().toISOString().slice(0, 10) && l.status !== 'responded'),
  });

  route('GET', '/api/legal', async () => {
    const rows = (await all(`${LEGAL_SELECT} ORDER BY j.name, l.body_type, l.body_name`)).map(decorateLegal);
    const byStatus = Object.fromEntries(LEGAL_ORDER.map((k) => [k, rows.filter((r) => r.status === k).length]));
    const countries = new Set(rows.map((r) => r.jurisdiction_id));
    return {
      rows,
      summary: {
        reviews: rows.length,
        jurisdictions: countries.size,
        by_status: byStatus,
        remits_mapped: rows.filter((r) => r.status_index >= legalIndex('remit_mapped')).length,
        counsel_instructed: rows.filter((r) => r.status_index >= legalIndex('counsel_instructed')).length,
        opinions_final: rows.filter((r) => r.status_index >= legalIndex('opinion_final')).length,
        raised: rows.filter((r) => r.status_index >= legalIndex('raised')).length,
        breach_supported: rows.filter((r) => ['breach_arguable', 'breach_strong'].includes(r.conclusion)).length,
        overdue: rows.filter((r) => r.overdue).length,
      },
    };
  });

  route('POST', '/api/legal', async ({ body }) => {
    const f = await legalFields(body);
    try {
      const id = await insert(`INSERT INTO legal_reviews (jurisdiction_id,body_type,body_name,stakeholder_id,remit_text,remit_source_url,status,counsel,opinion_url,conclusion,next_step,next_date,owner_id,notes)
                     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        f.jurisdiction_id, f.body_type, f.body_name, f.stakeholder_id, f.remit_text, f.remit_source_url, f.status, f.counsel, f.opinion_url, f.conclusion, f.next_step, f.next_date, f.owner_id, f.notes);
      return { status: 201, body: decorateLegal(await one(`${LEGAL_SELECT} WHERE l.id = ?`, id)) };
    } catch (e) {
      if (isUniqueViolation(e)) fail('That regulator is already tracked for this jurisdiction');
      throw e;
    }
  });

  route('PATCH', '/api/legal/:id', async ({ params, body }) => {
    const l = await one('SELECT * FROM legal_reviews WHERE id = ?', params.id);
    if (!l) fail('Legal review not found', 404);
    const f = await legalFields(body, l);
    try {
      await run(`UPDATE legal_reviews SET jurisdiction_id=?, body_type=?, body_name=?, stakeholder_id=?, remit_text=?, remit_source_url=?, status=?, counsel=?,
                  opinion_url=?, conclusion=?, next_step=?, next_date=?, owner_id=?, notes=?, updated_at=${NOW} WHERE id=?`,
        f.jurisdiction_id, f.body_type, f.body_name, f.stakeholder_id, f.remit_text, f.remit_source_url, f.status, f.counsel, f.opinion_url, f.conclusion,
        f.next_step, f.next_date, f.owner_id, f.notes, l.id);
    } catch (e) {
      if (isUniqueViolation(e)) fail('That regulator is already tracked for this jurisdiction');
      throw e;
    }
    return decorateLegal(await one(`${LEGAL_SELECT} WHERE l.id = ?`, l.id));
  });

  route('DELETE', '/api/legal/:id', async ({ params }) => {
    adminOnly();
    if (!(await one('SELECT id FROM legal_reviews WHERE id = ?', params.id))) fail('Legal review not found', 404);
    await run('DELETE FROM legal_reviews WHERE id = ?', params.id);
    return { status: 204 };
  });

  // ----- pending messages -----
  // Drafted outreach waiting to be sent. Sending (from the app through Microsoft 365, or elsewhere and
  // marked sent) logs the engagement, moves the stakeholder to contacted, sets a follow-up task and
  // drafts the next contact in the follow-up sequence.
  const MSG_SELECT = `SELECT o.*, s.name AS stakeholder_name, s.stage AS stakeholder_stage, m.name AS sent_by_name
                        FROM outreach_messages o LEFT JOIN stakeholders s ON s.id = o.stakeholder_id
                        LEFT JOIN team_members m ON m.id = o.sent_by`;
  const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const OPEN_MSG = ['draft', 'ready'];
  const EMAIL = /^[^\s@<>(),;:"\[\]]+@[^\s@<>(),;:"\[\]]+\.[a-z]{2,}$/i;
  const emailList = (v, field) => {
    const list = String(v ?? '').split(/[;,\s]+/).map((x) => x.trim()).filter(Boolean);
    for (const e of list) if (!EMAIL.test(e)) fail(`${field} has an address that is not valid: ${e}`);
    if (list.length > 10) fail(`${field}: ten addresses at most`);
    return list.length ? list.join(', ') : null;
  };
  const ids = (v) => (Array.isArray(v) ? v : String(v ?? '').split(',')).map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0);
  const decorateMsg = (o, today) => ({
    ...o,
    follow_up: o.follow_up ? JSON.parse(o.follow_up) : null,
    attachment_ids: o.attachment_ids ? JSON.parse(o.attachment_ids) : [],
    status_label: MESSAGE_STATUS[o.status] ?? o.status,
    kind_label: MESSAGE_KINDS[o.kind] ?? o.kind,
    due: OPEN_MSG.includes(o.status) && Boolean(o.send_from) && o.send_from <= today,
    placeholders: [...new Set((`${o.subject}\n${o.body}`).match(new RegExp(PLACEHOLDER.source, 'g')) ?? [])],
  });
  const getMsg = async (id) => {
    const o = await one(`${MSG_SELECT} WHERE o.id = ?`, id);
    if (!o) fail('Message not found', 404);
    return o;
  };
  // Position in a follow-up chain: 0 for the original note, 1 for the first follow-up, and so on.
  const chainDepth = async (o) => {
    let depth = 0, cur = o;
    while (cur?.parent_id && depth < 10) { depth += 1; cur = await one('SELECT id, parent_id FROM outreach_messages WHERE id = ?', cur.parent_id); }
    return depth;
  };
  const msgFields = async (b, e = {}) => {
    const pick = (k) => (b[k] === undefined ? e[k] : b[k]);
    const sid = pick('stakeholder_id');
    const att = b.attachment_ids === undefined ? (e.attachment_ids ? JSON.parse(e.attachment_ids) : []) : ids(b.attachment_ids);
    for (const id of att) if (!(await one('SELECT id FROM documents WHERE id = ?', id))) fail('Unknown attachment');
    return {
      stakeholder_id: sid ? (await getStakeholder(toInt(sid, 'stakeholder_id'))).id : null,
      recipient: toText(pick('recipient'), 'recipient', { required: true, max: 300 }),
      organisation: toText(pick('organisation'), 'organisation', { max: 300 }),
      channel: oneOf(pick('channel'), MESSAGE_CHANNELS, 'channel', 'email'),
      kind: oneOf(pick('kind'), Object.keys(MESSAGE_KINDS), 'kind', 'other'),
      wave: toText(pick('wave'), 'wave', { max: 100 }),
      send_from: toDate(pick('send_from'), 'send_from'),
      subject: toText(pick('subject'), 'subject', { required: true, max: 500 }),
      body: toText(pick('body'), 'body', { required: true, max: 50000 }),
      notes: toText(pick('notes'), 'notes', { max: 20000 }),
      to_email: emailList(pick('to_email'), 'To'),
      cc_email: emailList(pick('cc_email'), 'Cc'),
      attachment_ids: att.length ? JSON.stringify([...new Set(att)]) : null,
    };
  };
  // Stop the follow-up sequence for a stakeholder: someone answered.
  const cancelFollowUps = async (stakeholderId) => (await all(
    `UPDATE outreach_messages SET status = 'cancelled', notes = COALESCE(notes || ' ', '') || 'Cancelled: a reply was logged.', updated_at = ${NOW}
      WHERE stakeholder_id = ? AND kind = 'follow_up' AND status IN ('draft','ready') RETURNING id`, stakeholderId)).length;

  route('GET', '/api/outreach', async ({ query }) => {
    const today = (await one(`SELECT ${TODAY} AS d`)).d;
    const rows = (await all(`${MSG_SELECT} ORDER BY o.send_from IS NULL, o.send_from, o.tier NULLS LAST, o.id`)).map((o) => decorateMsg(o, today));
    const show = query.get('status');
    const pending = rows.filter((r) => OPEN_MSG.includes(r.status));
    return {
      today,
      mail: { enabled: mailer.enabled },
      rows: show === 'pending' ? pending : show ? rows.filter((r) => r.status === show) : rows,
      summary: {
        pending: pending.length,
        due: pending.filter((r) => r.due).length,
        ready: rows.filter((r) => r.status === 'ready').length,
        next_14_days: pending.filter((r) => !r.due && r.send_from && r.send_from <= addDays(today, 14)).length,
        sent: rows.filter((r) => r.status === 'sent').length,
        stuck: rows.filter((r) => r.status === 'sending').length,
        follow_ups_pending: pending.filter((r) => r.kind === 'follow_up').length,
        with_placeholders: pending.filter((r) => r.placeholders.length).length,
        replies_new: Number((await one(`SELECT COUNT(*) AS n FROM inbound_messages WHERE status = 'new' AND auto_reply = 0`)).n),
      },
    };
  });

  route('GET', '/api/outreach/:id', async ({ params }) => {
    const today = (await one(`SELECT ${TODAY} AS d`)).d;
    const o = decorateMsg(await getMsg(params.id), today);
    const thread = (await all(`${MSG_SELECT} WHERE o.parent_id = ? OR o.id = ? ORDER BY o.id`, o.id, o.parent_id ?? -1)).map((r) => decorateMsg(r, today));
    const replies = o.conversation_id
      ? await all('SELECT id, from_name, from_email, subject, received_at, auto_reply, status FROM inbound_messages WHERE conversation_id = ? ORDER BY received_at', o.conversation_id)
      : [];
    const inReplyTo = o.reply_to_inbound ? await one('SELECT id, from_name, from_email, subject, body, received_at FROM inbound_messages WHERE id = ?', o.reply_to_inbound) : null;
    return { ...o, thread, replies, in_reply_to: inReplyTo, mail: { enabled: mailer.enabled, mailbox: me()?.email ?? null } };
  });

  route('POST', '/api/outreach', async ({ body }) => {
    const f = await msgFields(body);
    const id = await insert(`INSERT INTO outreach_messages (stakeholder_id, recipient, organisation, channel, kind, wave, send_from, subject, body, notes, to_email, cc_email, attachment_ids, edited)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1)`, f.stakeholder_id, f.recipient, f.organisation, f.channel, f.kind, f.wave, f.send_from, f.subject, f.body, f.notes,
      f.to_email, f.cc_email, f.attachment_ids);
    return { status: 201, body: await getMsg(id) };
  });

  route('PATCH', '/api/outreach/:id', async ({ params, body }) => {
    const o = await getMsg(params.id);
    if (o.status === 'sent' || o.status === 'sending') {
      // A sent message is the record of what went out: only its notes can change.
      if (Object.keys(body).some((k) => k !== 'notes')) fail('This message has been sent. Only its notes can change.');
      await run(`UPDATE outreach_messages SET notes = ?, updated_at = ${NOW} WHERE id = ?`, toText(body.notes, 'notes', { max: 20000 }), o.id);
      return getMsg(o.id);
    }
    const f = await msgFields(body, o);
    const status = oneOf(body.status ?? o.status, ['draft', 'ready', 'cancelled'], 'status');
    if (status === 'ready' && PLACEHOLDER.test(`${f.subject}\n${f.body}`)) fail('Fill every [bracketed] field before marking the message ready');
    const edited = o.edited || f.subject !== o.subject || f.body !== o.body ? 1 : 0;
    await run(`UPDATE outreach_messages SET stakeholder_id=?, recipient=?, organisation=?, channel=?, kind=?, wave=?, send_from=?, subject=?, body=?, notes=?,
                to_email=?, cc_email=?, attachment_ids=?, status=?, edited=?, updated_at=${NOW} WHERE id=?`,
      f.stakeholder_id, f.recipient, f.organisation, f.channel, f.kind, f.wave, f.send_from, f.subject, f.body, f.notes,
      f.to_email, f.cc_email, f.attachment_ids, status, edited, o.id);
    return getMsg(o.id);
  });

  route('DELETE', '/api/outreach/:id', async ({ params }) => {
    const o = await getMsg(params.id);
    if (['sent', 'sending'].includes(o.status)) fail('A sent message is part of the record and cannot be deleted');
    if (o.slug) fail('Drafts loaded from docs/drafts cannot be deleted; cancel them instead');
    await run('DELETE FROM outreach_messages WHERE id = ?', o.id);
    return { status: 204 };
  });

  const checkSendable = (o) => {
    if (o.status === 'sent') fail('This message is already marked sent');
    if (o.status === 'cancelled') fail('This message is cancelled. Reopen it as a draft first.');
    if (!o.stakeholder_id) fail('Link the message to a stakeholder before sending, so the engagement is logged');
    if (PLACEHOLDER.test(`${o.subject}\n${o.body}`)) fail('The message still has [bracketed] fields. Fill them first.');
  };

  // Everything that follows a send, whichever way it went out. Runs in one transaction.
  const recordSent = (o, who, sentDate, mail = null) => tx(async () => {
    const s = await getStakeholder(o.stakeholder_id);
    const channel = o.channel === 'letter' ? 'letter' : o.channel === 'linkedin' ? 'linkedin' : 'email';
    const depth = await chainDepth(o);
    const followDate = addDays(sentDate, o.follow_up_days ?? FOLLOW_UP_DAYS);
    const activity = await insert(`INSERT INTO activities (stakeholder_id, team_member_id, channel, direction, outcome, summary, occurred_at)
                   VALUES (?,?,?,'outbound','no_response',?,?)`,
      s.id, who?.id ?? null, channel, `${mail ? 'Sent from the app' : 'Sent'} to ${o.recipient}: ${o.subject}`, mail ? mail.at : `${sentDate} 09:00:00`);
    if (stageIndex(s.stage) < stageIndex('contacted') && s.stage !== 'declined') {
      await run(`UPDATE stakeholders SET stage = 'contacted', updated_at = ${NOW} WHERE id = ?`, s.id);
      await recordStage(s.id, s.stage, 'contacted', who?.id, `Automatic: ${MESSAGE_KINDS[o.kind]?.toLowerCase() ?? 'message'} sent`);
    }
    await run(`UPDATE outreach_messages SET status = 'sent', sent_at = ?, sent_by = ?, activity_id = ?, sent_via = ?, mailbox = ?, graph_id = ?,
                conversation_id = ?, internet_message_id = ?, send_error = NULL, updated_at = ${NOW} WHERE id = ?`,
      sentDate, who?.id ?? null, activity, mail ? 'app' : 'manual', mail?.mailbox ?? null, mail?.id ?? null,
      mail?.conversation_id ?? null, mail?.internet_message_id ?? null, o.id);

    // The follow-up sequence: three contacts, then park (docs/drafts/follow-ups.md).
    let next = null, task = null;
    const sequence = ['note', 'follow_up', 'advice'].includes(o.kind) && depth < Math.min(3, o.max_follow_ups ?? 3);
    if (sequence) {
      const lines = o.follow_up ? JSON.parse(o.follow_up) : [];
      const d = followUpDraft(depth + 1, { subject: o.subject, recipient: o.recipient, organisation: o.organisation, lines });
      // Follow-ups 1 and 2 go to the same person on the same thread; follow-up 3 goes to someone new.
      const samePerson = !d.recipient;
      const nid = await insert(`INSERT INTO outreach_messages (stakeholder_id, parent_id, recipient, organisation, channel, kind, tier, wave, send_from, subject, body, notes,
                       follow_up, follow_up_days, max_follow_ups, to_email, cc_email, attachment_ids)
                     VALUES (?,?,?,?,?,'follow_up',?,?,?,?,?,?,?,?,?,?,?,?)`,
        s.id, o.id, d.recipient ?? o.recipient, o.organisation, o.channel, o.tier, o.wave, followDate, d.subject, d.body,
        `Follow-up ${depth + 1} of ${Math.min(3, o.max_follow_ups ?? 3)}. Cancelled automatically if a reply is logged. See docs/drafts/follow-ups.md.`,
        o.follow_up, o.follow_up_days, o.max_follow_ups, samePerson ? o.to_email : null, samePerson ? o.cc_email : null, o.attachment_ids);
      next = await getMsg(nid);
      const t = await insert('INSERT INTO tasks (stakeholder_id, assigned_to, created_by, title, due_date) VALUES (?,?,?,?,?)',
        s.id, who?.id ?? s.owner_id ?? null, who?.id ?? null, `Follow-up ${depth + 1}: ${o.recipient} (${s.name})`, followDate);
      task = await one('SELECT * FROM tasks WHERE id = ?', t);
    } else if (o.kind === 'follow_up') {
      const t = await insert('INSERT INTO tasks (stakeholder_id, assigned_to, created_by, title, due_date) VALUES (?,?,?,?,?)',
        s.id, who?.id ?? s.owner_id ?? null, who?.id ?? null, `Park ${s.name}: set a revisit date if there is no reply`, followDate);
      task = await one('SELECT * FROM tasks WHERE id = ?', t);
    }
    if (o.reply_to_inbound) await run("UPDATE inbound_messages SET status = 'reviewed', reviewed_by = COALESCE(reviewed_by, ?) WHERE id = ?", who?.id ?? null, o.reply_to_inbound);
    return { message: await getMsg(o.id), follow_up: next, task };
  });

  // Sent outside the app (own mailbox, post, LinkedIn): record it.
  route('POST', '/api/outreach/:id/send', async ({ params, body }) => {
    const o = await getMsg(params.id);
    checkSendable(o);
    const who = await actor(body.team_member_id, 'team_member_id');
    const sentDate = toDate(body.sent_on, 'sent_on') ?? (await one(`SELECT ${TODAY} AS d`)).d;
    if (Date.parse(`${sentDate}T00:00:00Z`) - Date.now() > 86_400_000) fail('sent_on cannot be in the future');
    return recordSent(o, who, sentDate);
  });

  // Send from the app, from the signed-in member's own Microsoft 365 mailbox.
  route('POST', '/api/outreach/:id/send-now', async ({ params, body }) => {
    if (!mailer.enabled) fail('Sending from the app is not set up yet. Send it from your mailbox and use Mark sent.', 503);
    const o = await getMsg(params.id);
    checkSendable(o);
    if (o.status !== 'ready') fail('Mark the message ready first. Sending from the app needs that second read.');
    if (o.channel !== 'email') fail(`This is a ${o.channel} message. Send it that way and use Mark sent.`);
    if (!o.to_email) fail('Add the recipient\'s email address');
    const who = await actor(body.team_member_id, 'team_member_id');
    if (!who?.email) fail('Sign in so the message goes from your own mailbox');
    const mailbox = who.email.toLowerCase();
    if (!mailer.senderAllowed(mailbox)) fail(`${mailbox} is not a campaign mailbox`, 403);
    const to = o.to_email.split(', '), cc = o.cc_email ? o.cc_email.split(', ') : [];
    const optedOut = await one(`SELECT name FROM contacts WHERE opted_out = 1 AND lower(email) IN (${[...to, ...cc].map(() => '?').join(',')})`, ...[...to, ...cc].map((e) => e.toLowerCase()));
    if (optedOut) fail(`${optedOut.name} has opted out of campaign communications`);
    const attIds = o.attachment_ids ? JSON.parse(o.attachment_ids) : [];
    if (/\battach/i.test(o.body) && !attIds.length) fail('The message says something is attached. Choose the attachment first.');
    const attachments = attIds.length ? await all(`SELECT name, content_type, data_b64 FROM documents WHERE id IN (${attIds.map(() => '?').join(',')})`, ...attIds) : [];

    // Thread: a reply to an inbound message, or a follow-up on a thread this mailbox started.
    let replyTo = null;
    if (o.reply_to_inbound) {
      const inbound = await one('SELECT graph_id, mailbox FROM inbound_messages WHERE id = ?', o.reply_to_inbound);
      if (inbound && inbound.mailbox === mailbox) replyTo = inbound.graph_id;
    } else if (o.parent_id && o.subject.startsWith('Re: ')) {
      const parent = await one('SELECT graph_id, mailbox FROM outreach_messages WHERE id = ?', o.parent_id);
      if (parent?.graph_id && parent.mailbox === mailbox) replyTo = parent.graph_id;
    }

    // Claim the message so a double click, or two people, cannot send it twice.
    const claimed = await all(`UPDATE outreach_messages SET status = 'sending', send_error = NULL, mailbox = ?, updated_at = ${NOW} WHERE id = ? AND status = 'ready' RETURNING id`, mailbox, o.id);
    if (!claimed.length) fail('This message is already being sent', 409);
    let sent;
    try {
      sent = await mailer.send({ mailbox, to, cc, subject: o.subject, body: o.body, attachments, replyTo });
    } catch (err) {
      await run(`UPDATE outreach_messages SET status = 'ready', send_error = ?, updated_at = ${NOW} WHERE id = ?`, String(err.message).slice(0, 500), o.id);
      fail(`Not sent. ${err.message}`, err.status ?? 502);
    }
    const now = (await one(`SELECT ${NOW} AS t, ${TODAY} AS d`));
    return recordSent({ ...o, status: 'sending' }, who, now.d, { ...sent, mailbox, at: now.t });
  });

  // ----- attachments library -----
  const DOC_TYPES = {
    'application/pdf': '.pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
    'image/png': '.png', 'image/jpeg': '.jpg',
  };
  const MAX_DOC = 3 * 1024 * 1024;
  route('GET', '/api/documents', () => all(`SELECT d.id, d.name, d.content_type, d.size, d.created_at, m.name AS uploaded_by_name
                                              FROM documents d LEFT JOIN team_members m ON m.id = d.uploaded_by ORDER BY d.name`));
  route('POST', '/api/documents', async ({ body }) => {
    adminOnly();
    const name = toText(body.name, 'name', { required: true, max: 200 });
    const type = oneOf(body.content_type, Object.keys(DOC_TYPES), 'File type');
    const b64 = String(body.data_b64 ?? '').replace(/^data:[^,]*,/, '');
    if (!/^[A-Za-z0-9+/]+=*$/.test(b64)) fail('The file did not arrive intact');
    const size = Buffer.from(b64, 'base64').length;
    if (!size) fail('The file is empty');
    if (size > MAX_DOC) fail('Files are limited to 3 MB each');
    const who = me();
    const id = await insert('INSERT INTO documents (name, content_type, size, data_b64, uploaded_by) VALUES (?,?,?,?,?)', name, type, size, b64, who?.id ?? null);
    return { status: 201, body: await one('SELECT id, name, content_type, size, created_at FROM documents WHERE id = ?', id) };
  });
  route('DELETE', '/api/documents/:id', async ({ params }) => {
    adminOnly();
    const refs = (await all(`SELECT attachment_ids FROM outreach_messages WHERE status IN ('draft','ready','sending') AND attachment_ids IS NOT NULL`))
      .filter((r) => JSON.parse(r.attachment_ids).includes(params.id)).length;
    if (refs) fail(`${refs} unsent messages use this file. Take it off them first.`);
    await run('DELETE FROM documents WHERE id = ?', params.id);
    return { status: 204 };
  });

  // ----- replies (messaging in) -----
  // Reads each campaign mailbox for messages since it was last checked. Keeps only messages on a
  // campaign thread or from a known campaign address. A real reply is logged as an inbound
  // conversation and stops the follow-ups; an automatic reply is kept but changes nothing.
  const toTsText = (iso) => new Date(iso).toISOString().slice(0, 19).replace('T', ' ');
  const mailboxes = async () => {
    const team = (await all('SELECT lower(email) AS e FROM team_members WHERE active = 1 AND email IS NOT NULL')).map((r) => r.e);
    return [...new Set(team)].filter((e) => mailer.senderAllowed(e));
  };

  const syncMailbox = async (mailbox) => {
    const state = await one('SELECT * FROM mail_mailboxes WHERE mailbox = ?', mailbox);
    const started = new Date();
    // Overlap by ten minutes: Graph can index a message a little after it arrives. Duplicates are ignored.
    const since = state?.last_checked_at
      ? new Date(Date.parse(`${state.last_checked_at.replace(' ', 'T')}Z`) - 10 * 60_000).toISOString()
      : new Date(Date.now() - 14 * 86_400_000).toISOString();
    let found = 0, auto = 0;
    try {
      for (const m of await mailer.inbox(mailbox, since)) {
        if (!m.from_email || m.from_email.toLowerCase() === mailbox) continue;
        const from = m.from_email.toLowerCase();
        const thread = m.conversation_id
          ? await one("SELECT id, stakeholder_id FROM outreach_messages WHERE conversation_id = ? AND status = 'sent' ORDER BY id DESC LIMIT 1", m.conversation_id)
          : null;
        const known = thread ? null
          : (await one('SELECT stakeholder_id FROM contacts WHERE lower(email) = ? ORDER BY id LIMIT 1', from))
            ?? (await one("SELECT stakeholder_id FROM outreach_messages WHERE status = 'sent' AND stakeholder_id IS NOT NULL AND (lower(to_email) = ? OR lower(to_email) LIKE ?) ORDER BY id DESC LIMIT 1", from, `%${from}%`));
        const stakeholderId = thread?.stakeholder_id ?? known?.stakeholder_id ?? null;
        if (!thread && !stakeholderId) continue; // Not campaign mail: never stored.
        await tx(async () => {
          const ins = await all(`INSERT INTO inbound_messages (graph_id, mailbox, conversation_id, internet_message_id, from_name, from_email, subject, body, received_at,
                                   stakeholder_id, outreach_id, auto_reply) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT (graph_id) DO NOTHING RETURNING id`,
            m.id, mailbox, m.conversation_id ?? null, m.internet_message_id ?? null, m.from_name?.slice(0, 300) ?? null, from,
            String(m.subject ?? '').slice(0, 500), String(m.body ?? '').slice(0, 50000), toTsText(m.received_at), stakeholderId, thread?.id ?? null, m.auto_reply ? 1 : 0);
          if (!ins.length) return;
          if (m.auto_reply) { auto += 1; return; }
          found += 1;
          if (!stakeholderId) return;
          const s = await getStakeholder(stakeholderId);
          const activity = await insert(`INSERT INTO activities (stakeholder_id, channel, direction, outcome, summary, occurred_at)
                                         VALUES (?, 'email', 'inbound', 'spoke', ?, ?)`, s.id, `Reply from ${m.from_name ?? from}: ${m.subject ?? ''}`.slice(0, 1000), toTsText(m.received_at));
          await run('UPDATE inbound_messages SET activity_id = ? WHERE id = ?', activity, ins[0].id);
          if (stageIndex(s.stage) < stageIndex('contacted') && s.stage !== 'declined') {
            await run(`UPDATE stakeholders SET stage = 'contacted', updated_at = ${NOW} WHERE id = ?`, s.id);
            await recordStage(s.id, s.stage, 'contacted', null, 'Automatic: reply received');
          }
          await cancelFollowUps(s.id);
        });
      }
      await run(`INSERT INTO mail_mailboxes (mailbox, last_checked_at, last_error) VALUES (?, ?, NULL)
                 ON CONFLICT (mailbox) DO UPDATE SET last_checked_at = EXCLUDED.last_checked_at, last_error = NULL`, mailbox, toTsText(started.toISOString()));
      return { mailbox, replies: found, auto_replies: auto };
    } catch (err) {
      await run(`INSERT INTO mail_mailboxes (mailbox, last_error) VALUES (?, ?) ON CONFLICT (mailbox) DO UPDATE SET last_error = EXCLUDED.last_error`,
        mailbox, String(err.message).slice(0, 500));
      return { mailbox, error: err.message };
    }
  };
  const syncAll = async () => {
    const out = [];
    for (const box of await mailboxes()) out.push(await syncMailbox(box));
    return out;
  };

  route('GET', '/api/inbox', async ({ query }) => {
    const show = oneOf(query.get('show') ?? 'new', ['new', 'reviewed', 'auto', 'all'], 'show');
    const where = { new: "i.status = 'new' AND i.auto_reply = 0", reviewed: "i.status = 'reviewed'", auto: 'i.auto_reply = 1', all: 'TRUE' }[show];
    const rows = await all(`SELECT i.*, s.name AS stakeholder_name, s.stage AS stakeholder_stage, o.subject AS thread_subject, a.outcome
                              FROM inbound_messages i LEFT JOIN stakeholders s ON s.id = i.stakeholder_id
                              LEFT JOIN outreach_messages o ON o.id = i.outreach_id LEFT JOIN activities a ON a.id = i.activity_id
                             WHERE ${where} ORDER BY i.received_at DESC LIMIT 200`);
    const counts = await one(`SELECT COUNT(*) FILTER (WHERE status = 'new' AND auto_reply = 0) AS new, COUNT(*) FILTER (WHERE auto_reply = 1) AS auto,
                                     COUNT(*) FILTER (WHERE status = 'reviewed') AS reviewed FROM inbound_messages`);
    return {
      rows, show,
      counts: { new: Number(counts.new), auto: Number(counts.auto), reviewed: Number(counts.reviewed) },
      mail: { enabled: mailer.enabled, instant: Boolean(mailer.notifyUrl), mailboxes: await all('SELECT mailbox, last_checked_at, last_error FROM mail_mailboxes ORDER BY mailbox') },
    };
  });

  route('GET', '/api/inbox/:id', async ({ params }) => {
    const i = await one(`SELECT i.*, s.name AS stakeholder_name, o.subject AS thread_subject, a.outcome
                           FROM inbound_messages i LEFT JOIN stakeholders s ON s.id = i.stakeholder_id
                           LEFT JOIN outreach_messages o ON o.id = i.outreach_id LEFT JOIN activities a ON a.id = i.activity_id WHERE i.id = ?`, params.id);
    if (!i) fail('Message not found', 404);
    return i;
  });

  route('POST', '/api/inbox/check', async () => {
    if (!mailer.enabled) fail('Reading replies is not set up yet', 503);
    return { results: await syncAll() };
  });

  route('POST', '/api/inbox/:id/review', async ({ params, body }) => {
    const i = await one('SELECT * FROM inbound_messages WHERE id = ?', params.id);
    if (!i) fail('Message not found', 404);
    const who = await actor(body.team_member_id, 'team_member_id');
    const outcome = body.outcome ? oneOf(body.outcome, Object.keys(OUTCOMES).filter((k) => k !== 'no_response'), 'outcome') : null;
    let moved = null;
    await tx(async () => {
      if (outcome && i.stakeholder_id) {
        const s = await getStakeholder(i.stakeholder_id);
        if (i.activity_id) await run('UPDATE activities SET outcome = ?, team_member_id = COALESCE(team_member_id, ?) WHERE id = ?', outcome, who?.id ?? null, i.activity_id);
        else {
          const a = await insert(`INSERT INTO activities (stakeholder_id, team_member_id, channel, direction, outcome, summary, occurred_at) VALUES (?,?, 'email', 'inbound', ?, ?, ?)`,
            s.id, who?.id ?? null, outcome, `Reply from ${i.from_name ?? i.from_email}: ${i.subject ?? ''}`.slice(0, 1000), i.received_at);
          await run('UPDATE inbound_messages SET activity_id = ? WHERE id = ?', a, i.id);
          await cancelFollowUps(s.id);
        }
        // Same rule as logging engagement: forward only, never into acted, never out of declined.
        const want = outcome === 'agreed' ? 'committed' : outcome === 'interested' ? 'engaged' : null;
        if (want && s.stage !== 'declined' && stageIndex(want) > stageIndex(s.stage)) {
          await run(`UPDATE stakeholders SET stage = ?, updated_at = ${NOW} WHERE id = ?`, want, s.id);
          await recordStage(s.id, s.stage, want, who?.id, `Reply read: ${OUTCOMES[outcome].label.toLowerCase()}`);
          moved = want;
        }
      }
      await run("UPDATE inbound_messages SET status = 'reviewed', reviewed_by = ? WHERE id = ?", who?.id ?? null, i.id);
    });
    return { inbound: await one('SELECT * FROM inbound_messages WHERE id = ?', i.id), stage_moved_to: moved };
  });

  route('POST', '/api/inbox/:id/reply', async ({ params }) => {
    const i = await one('SELECT * FROM inbound_messages WHERE id = ?', params.id);
    if (!i) fail('Message not found', 404);
    const existing = await one("SELECT id FROM outreach_messages WHERE reply_to_inbound = ? AND status IN ('draft','ready','sending')", i.id);
    if (existing) return getMsg(existing.id);
    const s = i.stakeholder_id ? await getStakeholder(i.stakeholder_id) : null;
    const subject = /^re:/i.test(i.subject ?? '') ? i.subject : `Re: ${i.subject ?? ''}`;
    const name = i.from_name || i.from_email;
    const id = await insert(`INSERT INTO outreach_messages (stakeholder_id, recipient, organisation, channel, kind, subject, body, to_email, reply_to_inbound, mailbox, send_from, edited)
                             VALUES (?,?,?,'email','reply',?,?,?,?,?,${TODAY},1)`,
      s?.id ?? null, name, s?.name ?? null, subject.slice(0, 500), `Dear ${name},\n\n[Your reply]\n\nWith best wishes,\n\n[Your name]`, i.from_email, i.id, i.mailbox);
    return { status: 201, body: await getMsg(id) };
  });

  // ----- mail service endpoints (no sign-in; each checks its own secret) -----
  const sameSecret = (a, b) => {
    if (!a || !b) return false;
    const x = Buffer.from(String(a)), y = Buffer.from(String(b));
    return x.length === y.length && timingSafeEqual(x, y);
  };

  // Microsoft Graph change notifications: a message arrived in a watched inbox.
  route('POST', '/api/mail/notify', async ({ query, body }) => {
    if (!mailer.webhookSecret) fail('Not found', 404);
    // Graph checks the address when the subscription is made: echo the token as plain text.
    if (query.get('validationToken')) return { status: 200, raw: query.get('validationToken').slice(0, 1000), type: 'text/plain; charset=utf-8' };
    const boxes = new Set();
    for (const n of Array.isArray(body.value) ? body.value.slice(0, 100) : []) {
      if (!sameSecret(n.clientState, mailer.webhookSecret)) continue;
      const row = await one('SELECT mailbox FROM mail_mailboxes WHERE subscription_id = ?', String(n.subscriptionId ?? ''));
      if (row) boxes.add(row.mailbox);
    }
    for (const box of boxes) await syncMailbox(box);
    return { status: 202, body: { ok: true } };
  });

  // Daily (Vercel cron): renew the Graph subscriptions and catch up on anything missed.
  route('GET', '/api/mail/cron', async ({ headers }) => {
    if (!sameSecret(headers.authorization, process.env.CRON_SECRET ? `Bearer ${process.env.CRON_SECRET}` : null)) fail('Not found', 404);
    if (!mailer.enabled) return { skipped: 'mail not configured' };
    const out = [];
    for (const box of await mailboxes()) {
      if (mailer.notifyUrl) {
        try {
          const state = await one('SELECT subscription_id FROM mail_mailboxes WHERE mailbox = ?', box);
          const sub = await mailer.subscribe(box, state?.subscription_id);
          if (sub) {
            await run(`INSERT INTO mail_mailboxes (mailbox, subscription_id, subscription_expires) VALUES (?,?,?)
                       ON CONFLICT (mailbox) DO UPDATE SET subscription_id = EXCLUDED.subscription_id, subscription_expires = EXCLUDED.subscription_expires`,
              box, sub.id, toTsText(sub.expirationDateTime));
          }
        } catch (err) {
          await run(`INSERT INTO mail_mailboxes (mailbox, last_error) VALUES (?, ?) ON CONFLICT (mailbox) DO UPDATE SET last_error = EXCLUDED.last_error`, box, String(err.message).slice(0, 500));
        }
      }
      out.push(await syncMailbox(box));
    }
    return { results: out };
  });

  // ----- milestones -----
  const metricValue = async (metric) => {
    if (!metric) return null;
    if (metric === 'aum') {
      return (await one(`SELECT COALESCE(SUM(aum_bn),0) AS v FROM stakeholders
                   WHERE segment IN ('investor_institutional','investor_portfolio','insurer') AND stage IN ('supportive','committed','acted')`)).v;
    }
    if (metric === 'survey_signatories') return (await one(`SELECT COUNT(*) AS v FROM stakeholders WHERE stage = 'acted' AND action_type = 'survey_request'`)).v;
    if (metric === 'survey_aum') return (await one(`SELECT COALESCE(SUM(aum_bn),0) AS v FROM stakeholders WHERE stage = 'acted' AND action_type = 'survey_request'`)).v;
    if (metric === 'legal_opinions') return legalAtLeast('opinion_final');
    if (metric === 'legal_raised') return legalAtLeast('raised');
    if (metric === 'jurisdictions_acted') {
      return (await one(`SELECT COUNT(DISTINCT jurisdiction_id) AS v FROM stakeholders
                   WHERE jurisdiction_id IS NOT NULL AND stage = 'acted' AND segment IN ('government','securities_regulator','standard_setter','politician')`)).v;
    }
    const [kind, ws] = metric.split(':');
    const segs = Object.keys(SEGMENTS).filter((k) => SEGMENTS[k].workstream === ws);
    if (!segs.length) return null;
    const stages = kind === 'acted' ? ['acted'] : SUPPORT_STAGES;
    return (await one(`SELECT COUNT(*) AS v FROM stakeholders WHERE segment IN (${segs.map(() => '?').join(',')})
                 AND stage IN (${stages.map(() => '?').join(',')})`, ...segs, ...stages)).v;
  };

  const decorateMilestone = async (m) => {
    const value = await metricValue(m.metric);
    const progress = m.status === 'done' ? 1 : value !== null && m.target_value ? Math.min(1, value / m.target_value) : null;
    const overdue = m.status !== 'done' && m.target_date && m.target_date < new Date().toISOString().slice(0, 10);
    return { ...m, value, progress, overdue, workstream_label: WORKSTREAMS[m.workstream]?.label ?? null, metric_label: METRICS[m.metric] ?? null };
  };

  const milestoneFields = async (b, e = {}) => {
    const pick = (k) => (b[k] === undefined ? e[k] : b[k]);
    const metric = pick('metric') || null;
    if (metric && !METRICS[metric]) fail('Unknown metric');
    return {
      sequence: toInt(pick('sequence') ?? 0, 'sequence', { min: 0, max: 10000, nullable: false }),
      title: toText(pick('title'), 'title', { required: true, max: 200 }),
      workstream: pick('workstream') ? oneOf(pick('workstream'), Object.keys(WORKSTREAMS), 'workstream') : null,
      description: toText(pick('description'), 'description'),
      status: oneOf(pick('status'), MILESTONE_STATUS, 'status', 'not_started'),
      target_date: toDate(pick('target_date'), 'target_date'),
      owner_id: (await member(pick('owner_id'), 'owner'))?.id ?? null,
      metric,
      target_value: toNum(pick('target_value'), 'target_value'),
      evidence_url: toUrl(pick('evidence_url'), 'evidence_url'),
    };
  };

  const allMilestones = async () =>
    each(await all(`SELECT m.*, t.name AS owner_name,
        (SELECT COUNT(*) FROM board_items bi JOIN boards b ON b.id = bi.board_id WHERE bi.milestone_id = m.id AND b.archived = 0) AS project_items,
        (SELECT COUNT(*) FROM board_items bi JOIN boards b ON b.id = bi.board_id WHERE bi.milestone_id = m.id AND b.archived = 0 AND bi.status = 'done') AS project_items_done
      FROM milestones m LEFT JOIN team_members t ON t.id = m.owner_id ORDER BY m.sequence, m.id`), decorateMilestone);

  route('GET', '/api/milestones', () => allMilestones());

  route('POST', '/api/milestones', async ({ body }) => {
    adminOnly();
    const f = await milestoneFields(body);
    if (f.status === 'done' && !f.evidence_url) fail('A milestone can only be marked done with an evidence link');
    const id = await insert(`INSERT INTO milestones (sequence,title,workstream,description,status,target_date,owner_id,metric,target_value,evidence_url,completed_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      f.sequence, f.title, f.workstream, f.description, f.status, f.target_date, f.owner_id, f.metric, f.target_value, f.evidence_url,
      f.status === 'done' ? toTs() : null);
    return { status: 201, body: await decorateMilestone(await one('SELECT * FROM milestones WHERE id = ?', id)) };
  });

  route('PATCH', '/api/milestones/:id', async ({ params, body }) => {
    const m = await one('SELECT * FROM milestones WHERE id = ?', params.id);
    if (!m) fail('Milestone not found', 404);
    const f = await milestoneFields(body, m);
    if (f.status === 'done' && !f.evidence_url) fail('A milestone can only be marked done with an evidence link');
    if (f.status === 'done' && m.status !== 'done') adminOnly();
    await run(`UPDATE milestones SET sequence=?, title=?, workstream=?, description=?, status=?, target_date=?, owner_id=?, metric=?, target_value=?,
                evidence_url=?, completed_at=? WHERE id=?`,
      f.sequence, f.title, f.workstream, f.description, f.status, f.target_date, f.owner_id, f.metric, f.target_value, f.evidence_url,
      f.status === 'done' ? m.completed_at ?? toTs() : null, m.id);
    return decorateMilestone(await one('SELECT * FROM milestones WHERE id = ?', m.id));
  });

  // ----- stakeholders -----
  const stakeholderFields = async (b, existing = {}) => {
    const pick = (k) => (b[k] === undefined ? existing[k] : b[k]);
    const segment = oneOf(pick('segment'), Object.keys(SEGMENTS), 'segment');
    const j = await jurisdiction(pick('jurisdiction_id'));
    return {
      name: toText(pick('name'), 'name', { required: true, max: 200 }),
      kind: oneOf(pick('kind'), ['organisation', 'individual'], 'kind', 'organisation'),
      segment,
      jurisdiction_id: j?.id ?? null,
      country: toText(pick('country'), 'country', { max: 80 }) ?? j?.name ?? null,
      influence: toInt(pick('influence') ?? 3, 'influence', { min: 1, max: 5, nullable: false }),
      stance: oneOf(pick('stance'), STANCES, 'stance', 'neutral'),
      owner_id: (await member(pick('owner_id'), 'owner'))?.id ?? null,
      ask: toText(pick('ask'), 'ask'),
      website: toUrl(pick('website'), 'website'),
      aum_bn: toNum(pick('aum_bn'), 'aum_bn'),
      notes: toText(pick('notes'), 'notes', { max: 20000 }),
    };
  };
  const STAKEHOLDER_COLS = ['name', 'kind', 'segment', 'jurisdiction_id', 'country', 'influence', 'stance', 'owner_id', 'ask', 'website', 'aum_bn', 'notes'];

  const insertStakeholder = async (f, byId, note) => {
    const id = await insert(`INSERT INTO stakeholders (${STAKEHOLDER_COLS.join(',')}) VALUES (${STAKEHOLDER_COLS.map(() => '?').join(',')})`,
      ...STAKEHOLDER_COLS.map((c) => (c === 'ask' ? f.ask ?? SEGMENTS[f.segment].ask : f[c])));
    await recordStage(id, null, 'identified', byId, note);
    return id;
  };

  route('GET', '/api/stakeholders', async ({ query }) => {
    const where = [], p = [];
    // ILIKE keeps search case-insensitive, as it was before.
    if (query.get('q')) { where.push('(s.name ILIKE ? OR s.country ILIKE ? OR s.notes ILIKE ?)'); const t = `%${query.get('q')}%`; p.push(t, t, t); }
    if (query.get('segment')) { where.push('s.segment = ?'); p.push(query.get('segment')); }
    if (query.get('stage')) { where.push('s.stage = ?'); p.push(query.get('stage')); }
    if (query.get('owner')) { where.push('s.owner_id = ?'); p.push(toInt(query.get('owner'), 'owner')); }
    if (query.get('jurisdiction')) { where.push('s.jurisdiction_id = ?'); p.push(toInt(query.get('jurisdiction'), 'jurisdiction')); }
    if (query.get('workstream')) {
      const segs = Object.keys(SEGMENTS).filter((k) => SEGMENTS[k].workstream === query.get('workstream'));
      where.push(`s.segment IN (${segs.map(() => '?').join(',') || "''"})`); p.push(...segs);
    }
    const rows = await all(`SELECT s.*, m.name AS owner_name, j.name AS jurisdiction_name,
                             (SELECT MAX(occurred_at) FROM activities a WHERE a.stakeholder_id = s.id) AS last_touch,
                             (SELECT COUNT(*) FROM contacts c WHERE c.stakeholder_id = s.id) AS contact_count
                        FROM stakeholders s LEFT JOIN team_members m ON m.id = s.owner_id LEFT JOIN jurisdictions j ON j.id = s.jurisdiction_id
                        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
                       ORDER BY s.name`, ...p);
    const byId = await recentByStakeholder();
    let out = rows.map((s) => decorate(s, byId.get(s.id) ?? []));
    if (query.get('band')) out = out.filter((s) => s.engagement.band === query.get('band'));
    return out;
  });

  route('POST', '/api/stakeholders', async ({ body }) => {
    const f = await stakeholderFields(body);
    const by = await actor(body.changed_by, 'changed_by');
    return tx(async () => {
      const id = await insertStakeholder(f, by?.id, 'Added to campaign');
      return { status: 201, body: decorate(await getStakeholder(id), []) };
    });
  });

  route('GET', '/api/stakeholders/:id', async ({ params }) => {
    const s = await getStakeholder(params.id);
    const acts = await activitiesFor(s.id);
    return {
      ...decorate(s, acts),
      acted_definition: WORKSTREAMS[workstreamFor(s.segment)].acted,
      owner: s.owner_id ? await one('SELECT id, name FROM team_members WHERE id = ?', s.owner_id) : null,
      verifier: s.verified_by ? await one('SELECT id, name FROM team_members WHERE id = ?', s.verified_by) : null,
      jurisdiction: s.jurisdiction_id ? await one('SELECT id, name FROM jurisdictions WHERE id = ?', s.jurisdiction_id) : null,
      contacts: await all('SELECT * FROM contacts WHERE stakeholder_id = ? ORDER BY decision_maker DESC, name', s.id),
      activities: acts,
      history: await all(`SELECT h.*, m.name AS changed_by_name FROM stage_history h LEFT JOIN team_members m ON m.id = h.changed_by
                     WHERE h.stakeholder_id = ? ORDER BY h.changed_at DESC, h.id DESC`, s.id),
      tasks: await all(`SELECT t.*, m.name AS assigned_name FROM tasks t LEFT JOIN team_members m ON m.id = t.assigned_to
                   WHERE t.stakeholder_id = ? ORDER BY t.done, t.due_date IS NULL, t.due_date`, s.id),
      meetings: await all(`SELECT g.id, g.title, g.occurred_at, g.source, g.status, (g.transcript IS NOT NULL) AS has_transcript,
                     EXISTS (SELECT 1 FROM activities a WHERE a.meeting_id = g.id AND a.stakeholder_id = ?) AS logged
                     FROM meeting_stakeholders ms JOIN meetings g ON g.id = ms.meeting_id
                    WHERE ms.stakeholder_id = ? ORDER BY g.occurred_at DESC LIMIT 100`, s.id, s.id),
    };
  });

  route('PATCH', '/api/stakeholders/:id', async ({ params, body }) => {
    const s = await getStakeholder(params.id);
    if (body.stage !== undefined && body.stage !== s.stage) fail('Use the stage endpoint to move a stakeholder through the campaign');
    const f = await stakeholderFields(body, s);
    await run(`UPDATE stakeholders SET ${STAKEHOLDER_COLS.map((c) => `${c} = ?`).join(', ')}, updated_at = ${NOW} WHERE id = ?`,
      ...STAKEHOLDER_COLS.map((c) => f[c]), s.id);
    return decorate(await getStakeholder(s.id), await activitiesFor(s.id));
  });

  route('DELETE', '/api/stakeholders/:id', async ({ params }) => {
    adminOnly();
    await getStakeholder(params.id);
    await run('DELETE FROM stakeholders WHERE id = ?', params.id);
    return { status: 204 };
  });

  route('POST', '/api/stakeholders/:id/stage', async ({ params, body }) => {
    const s = await getStakeholder(params.id);
    const to = oneOf(body.to_stage, ALL_STAGES, 'to_stage');
    if (to === s.stage) fail('Stakeholder is already at that stage');
    const by = await actor(body.changed_by, 'changed_by');
    const u = { stage: to, decline_reason: null };

    if (to === 'declined') u.decline_reason = toText(body.decline_reason, 'decline_reason', { required: true });

    if (to === 'acted') {
      // The campaign's evidence base is only as good as its weakest claim. Every action is
      // evidenced and checked by someone other than the relationship owner.
      u.action_type = oneOf(body.action_type, Object.keys(ACTION_TYPES), 'action_type');
      u.action_date = toDate(body.action_date, 'action_date') ?? new Date().toISOString().slice(0, 10);
      u.action_summary = toText(body.action_summary, 'action_summary', { required: true, max: 2000 });
      u.evidence_url = toUrl(body.evidence_url, 'evidence_url', { required: true });
      u.harm_area = toText(body.harm_area, 'harm_area', { max: 300 });
      u.amount = toNum(body.amount, 'amount');
      if (workstreamFor(s.segment) === 'proof' && !u.harm_area) fail('harm_area is required for a proof point');
      // The person recording "acted" is its verifier, so the owner cannot sign off their own claim.
      const verifier = await actor(body.verified_by, 'verified_by');
      if (!verifier) fail('verified_by is required');
      if (verifier.id === s.owner_id) fail('Evidence needs a second pair of eyes: the verifier cannot be the relationship owner');
      u.verified_by = verifier.id;
      u.verified_at = toTs();
    } else if (s.stage === 'acted') {
      Object.assign(u, { action_type: null, action_date: null, action_summary: null, evidence_url: null, harm_area: null, amount: null, verified_by: null, verified_at: null });
    }

    const note = toText(body.note, 'note');
    return tx(async () => {
      const cols = Object.keys(u);
      await run(`UPDATE stakeholders SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ${NOW} WHERE id = ?`,
        ...cols.map((c) => u[c] ?? null), s.id);
      await recordStage(s.id, s.stage, to, by?.id, note);
      return decorate(await getStakeholder(s.id), await activitiesFor(s.id));
    });
  });

  // ----- contacts -----
  const contactFields = (b, e = {}) => {
    const pick = (k) => (b[k] === undefined ? e[k] : b[k]);
    return {
      name: toText(pick('name'), 'name', { required: true, max: 200 }),
      role: toText(pick('role'), 'role', { max: 200 }),
      email: toText(pick('email'), 'email', { max: 200 }),
      phone: toText(pick('phone'), 'phone', { max: 60 }),
      decision_maker: bool(pick('decision_maker')),
      opted_out: bool(pick('opted_out')),
      notes: toText(pick('notes'), 'notes'),
    };
  };

  route('POST', '/api/stakeholders/:id/contacts', async ({ params, body }) => {
    const s = await getStakeholder(params.id);
    const f = contactFields(body);
    const id = await insert('INSERT INTO contacts (stakeholder_id,name,role,email,phone,decision_maker,opted_out,notes) VALUES (?,?,?,?,?,?,?,?)',
      s.id, f.name, f.role, f.email, f.phone, f.decision_maker, f.opted_out, f.notes);
    return { status: 201, body: await one('SELECT * FROM contacts WHERE id = ?', id) };
  });

  route('PATCH', '/api/contacts/:id', async ({ params, body }) => {
    const c = await one('SELECT * FROM contacts WHERE id = ?', params.id);
    if (!c) fail('Contact not found', 404);
    const f = contactFields(body, c);
    await run('UPDATE contacts SET name=?, role=?, email=?, phone=?, decision_maker=?, opted_out=?, notes=? WHERE id=?',
      f.name, f.role, f.email, f.phone, f.decision_maker, f.opted_out, f.notes, c.id);
    return one('SELECT * FROM contacts WHERE id = ?', c.id);
  });

  route('DELETE', '/api/contacts/:id', async ({ params }) => {
    await run('DELETE FROM contacts WHERE id = ?', params.id);
    return { status: 204 };
  });

  // ----- activities -----
  route('GET', '/api/activities', ({ query }) => {
    const where = [], p = [];
    if (query.get('member')) { where.push('a.team_member_id = ?'); p.push(toInt(query.get('member'), 'member')); }
    if (query.get('channel')) { where.push('a.channel = ?'); p.push(query.get('channel')); }
    if (query.get('workstream')) {
      const segs = Object.keys(SEGMENTS).filter((k) => SEGMENTS[k].workstream === query.get('workstream'));
      where.push(`s.segment IN (${segs.map(() => '?').join(',') || "''"})`); p.push(...segs);
    }
    const limit = Math.min(500, Math.max(1, Math.trunc(Number(query.get('limit'))) || 100));
    return all(`SELECT a.*, s.name AS stakeholder_name, s.segment, c.name AS contact_name, m.name AS member_name
                  FROM activities a JOIN stakeholders s ON s.id = a.stakeholder_id
                  LEFT JOIN contacts c ON c.id = a.contact_id LEFT JOIN team_members m ON m.id = a.team_member_id
                  ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
                 ORDER BY a.occurred_at DESC, a.id DESC LIMIT ${limit}`, ...p);
  });

  route('POST', '/api/activities', async ({ body }) => {
    const s = await getStakeholder(toInt(body.stakeholder_id, 'stakeholder_id', { nullable: false }));
    const channel = oneOf(body.channel, Object.keys(CHANNELS), 'channel');
    const outcome = oneOf(body.outcome, Object.keys(OUTCOMES), 'outcome');
    const direction = oneOf(body.direction, ['outbound', 'inbound'], 'direction', 'outbound');
    const who = await actor(body.team_member_id, 'team_member_id');
    let contact = null;
    if (body.contact_id) {
      contact = await one('SELECT * FROM contacts WHERE id = ? AND stakeholder_id = ?', toInt(body.contact_id, 'contact_id'), s.id);
      if (!contact) fail('That contact does not belong to this stakeholder');
      if (contact.opted_out && direction === 'outbound' && ['email', 'letter', 'linkedin'].includes(channel)) {
        fail(`${contact.name} has opted out of campaign communications`);
      }
    }
    const occurred = toTs(body.occurred_at);
    if (parseTs(occurred) - Date.now() > 86_400_000) fail('occurred_at cannot be in the future');
    const summary = toText(body.summary, 'summary', { max: 10000 });
    const nextAction = toText(body.next_action, 'next_action', { max: 300 });
    const nextDue = toDate(body.next_action_due, 'next_action_due');

    return tx(async () => {
      const id = await insert(`INSERT INTO activities (stakeholder_id, contact_id, team_member_id, channel, direction, outcome, summary, occurred_at)
                     VALUES (?,?,?,?,?,?,?,?)`,
        s.id, contact?.id ?? null, who?.id ?? null, channel, direction, outcome, summary, occurred);

      // Move forward when the conversation clearly has. Never backwards, never out of declined,
      // never into acted: that needs evidence.
      let target = null;
      if (s.stage !== 'declined') {
        const want = outcome === 'agreed' ? 'committed' : outcome === 'interested' ? 'engaged' : 'contacted';
        if (stageIndex(want) > stageIndex(s.stage)) target = want;
      }
      if (target) {
        await run(`UPDATE stakeholders SET stage = ?, updated_at = ${NOW} WHERE id = ?`, target, s.id);
        await recordStage(s.id, s.stage, target, who?.id, `Automatic: ${OUTCOMES[outcome].label.toLowerCase()} via ${CHANNELS[channel].toLowerCase()}`);
      }

      // Someone answered: stop the follow-up sequence for this stakeholder the same day.
      let followUpsCancelled = 0;
      if (outcome !== 'no_response' || direction === 'inbound') followUpsCancelled = await cancelFollowUps(s.id);

      let task = null;
      if (nextAction) {
        const t = await insert('INSERT INTO tasks (stakeholder_id, assigned_to, created_by, title, due_date) VALUES (?,?,?,?,?)',
          s.id, who?.id ?? s.owner_id ?? null, who?.id ?? null, nextAction, nextDue);
        task = await one('SELECT * FROM tasks WHERE id = ?', t);
      }
      return { status: 201, body: { activity: await one('SELECT * FROM activities WHERE id = ?', id), stage_moved_to: target, task, follow_ups_cancelled: followUpsCancelled } };
    });
  });

  // ----- tasks -----
  route('GET', '/api/tasks', ({ query }) => {
    const where = [], p = [];
    if (query.get('assigned_to')) { where.push('t.assigned_to = ?'); p.push(toInt(query.get('assigned_to'), 'assigned_to')); }
    const status = query.get('status') ?? 'open';
    if (status === 'open') where.push('t.done = 0');
    if (status === 'overdue') where.push(`t.done = 0 AND t.due_date < ${TODAY}`);
    if (status === 'done') where.push('t.done = 1');
    return all(`SELECT t.*, s.name AS stakeholder_name, m.name AS assigned_name,
                  (SELECT bi.id FROM board_items bi JOIN boards b ON b.id = bi.board_id WHERE bi.task_id = t.id AND b.archived = 0 ORDER BY bi.id LIMIT 1) AS board_item_id,
                  (SELECT bi.board_id FROM board_items bi JOIN boards b ON b.id = bi.board_id WHERE bi.task_id = t.id AND b.archived = 0 ORDER BY bi.id LIMIT 1) AS board_id,
                  (SELECT b.name FROM board_items bi JOIN boards b ON b.id = bi.board_id WHERE bi.task_id = t.id AND b.archived = 0 ORDER BY bi.id LIMIT 1) AS board_name
                  FROM tasks t LEFT JOIN stakeholders s ON s.id = t.stakeholder_id LEFT JOIN team_members m ON m.id = t.assigned_to
                  ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
                 ORDER BY t.done, t.due_date IS NULL, t.due_date, t.id LIMIT 500`, ...p);
  });

  route('POST', '/api/tasks', async ({ body }) => {
    const sid = body.stakeholder_id ? (await getStakeholder(toInt(body.stakeholder_id, 'stakeholder_id'))).id : null;
    const assigned = (await member(body.assigned_to, 'assigned_to'))?.id ?? null;
    const created = (await actor(body.created_by, 'created_by'))?.id ?? null;
    const id = await insert('INSERT INTO tasks (stakeholder_id, assigned_to, created_by, title, due_date) VALUES (?,?,?,?,?)',
      sid, assigned, created, toText(body.title, 'title', { required: true, max: 300 }), toDate(body.due_date, 'due_date'));
    return { status: 201, body: await one('SELECT * FROM tasks WHERE id = ?', id) };
  });

  route('PATCH', '/api/tasks/:id', async ({ params, body }) => {
    const t = await one('SELECT * FROM tasks WHERE id = ?', params.id);
    if (!t) fail('Task not found', 404);
    const done = body.done === undefined ? t.done : bool(body.done);
    const assigned = body.assigned_to === undefined ? t.assigned_to : (await member(body.assigned_to, 'assigned_to'))?.id ?? null;
    await run(`UPDATE tasks SET title = ?, due_date = ?, assigned_to = ?, done = ?, done_at = ? WHERE id = ?`,
      body.title === undefined ? t.title : toText(body.title, 'title', { required: true, max: 300 }),
      body.due_date === undefined ? t.due_date : toDate(body.due_date, 'due_date'),
      assigned, done, done ? t.done_at ?? toTs() : null, t.id);
    // Projects: closing a follow-up closes the board items linked to it, with a line in their updates.
    if (done && !t.done) {
      const by = me() ?? null;
      for (const i of await all("SELECT id, status FROM board_items WHERE task_id = ? AND status <> 'done'", t.id)) {
        await run(`UPDATE board_items SET status = 'done', done_at = ?, updated_at = ? WHERE id = ?`, toTs(), toTs(), i.id);
        await run('INSERT INTO board_updates (item_id, team_member_id, body) VALUES (?,?,?)', i.id, by?.id ?? null, `Status: ${BOARD_STATUS[i.status]} to Done (follow-up closed)`);
      }
    }
    return one('SELECT * FROM tasks WHERE id = ?', t.id);
  });

  // ----- dashboard -----
  route('GET', '/api/dashboard', async () => {
    const byId = await recentByStakeholder();
    const decorated = (await all('SELECT * FROM stakeholders ORDER BY id')).map((s) => decorate(s, byId.get(s.id) ?? []));

    const workstreams = Object.entries(WORKSTREAMS).map(([key, ws]) => {
      const list = decorated.filter((s) => s.workstream === key);
      const live = list.filter((s) => s.stage !== 'declined');
      return {
        key, label: ws.label, phase: ws.phase, summary: ws.summary, acted_definition: ws.acted,
        total: list.length,
        declined: list.length - live.length,
        supportive: live.filter((s) => SUPPORT_STAGES.includes(s.stage)).length,
        acted: live.filter((s) => s.stage === 'acted').length,
        hot: live.filter((s) => s.engagement.band === 'hot').length,
        stages: STAGES.map((stage, i) => ({
          stage, label: STAGE_LABELS[stage],
          at: live.filter((s) => s.stage === stage).length,
          reached: live.filter((s) => stageIndex(s.stage) >= i).length,
        })),
      };
    });

    const channels = (await all(`SELECT channel, COUNT(*) AS touches,
                                 COUNT(*) FILTER (WHERE outcome IN ('interested','agreed')) AS positive,
                                 COUNT(*) FILTER (WHERE outcome = 'agreed') AS agreed,
                                 COUNT(DISTINCT stakeholder_id) AS reach
                            FROM activities WHERE occurred_at >= ${daysAgo(90)}
                           GROUP BY channel ORDER BY touches DESC, channel`))
      .map((c) => ({ ...c, label: CHANNELS[c.channel] ?? c.channel, positive_rate: c.touches ? c.positive / c.touches : 0 }));

    const team = (await all(`SELECT m.id, m.name, m.role, m.weekly_target, m.last_seen_at, m.last_sign_in_at, m.sign_in_count, m.created_at,
          (SELECT COUNT(*) FROM activities a WHERE a.team_member_id = m.id AND a.occurred_at >= ${weekOf()}) AS this_week,
          (SELECT COUNT(*) FROM stakeholders s WHERE s.owner_id = m.id) AS owned,
          (SELECT COUNT(*) FROM stakeholders s WHERE s.owner_id = m.id AND s.stage IN ('supportive','committed','acted')) AS wins,
          (SELECT COUNT(*) FROM tasks t WHERE t.assigned_to = m.id AND t.done = 0) AS open_tasks,
          (SELECT COUNT(*) FROM tasks t WHERE t.assigned_to = m.id AND t.done = 0 AND t.due_date < ${TODAY}) AS overdue,
          (SELECT wellbeing FROM checkins c WHERE c.team_member_id = m.id ORDER BY checkin_date DESC, id DESC LIMIT 1) AS wellbeing,
          (SELECT workload FROM checkins c WHERE c.team_member_id = m.id ORDER BY checkin_date DESC, id DESC LIMIT 1) AS workload,
          (SELECT checkin_date FROM checkins c WHERE c.team_member_id = m.id ORDER BY checkin_date DESC, id DESC LIMIT 1) AS last_checkin
        FROM team_members m WHERE m.active = 1 ORDER BY m.name`))
      .map((m) => {
        const flags = [];
        if (m.wellbeing !== null && m.wellbeing <= 2) flags.push('Low wellbeing');
        if (m.workload !== null && m.workload >= 4) flags.push('Stretched');
        if (!m.last_checkin || (Date.now() - new Date(m.last_checkin)) / 86_400_000 > 21) flags.push('Check-in due');
        if (m.overdue > 0) flags.push(`${m.overdue} overdue`);
        // Only where sign-in is on: with it off nobody signs in, and the flag would be noise.
        const seen = m.last_seen_at ?? m.last_sign_in_at;
        if (me() && !seen) flags.push('Never signed in');
        else if (me() && (Date.now() - parseTs(seen)) / 86_400_000 > 30) flags.push('Not seen for 30 days');
        return { ...m, flags };
      });

    const lastTouch = new Map((await all('SELECT stakeholder_id, MAX(occurred_at) AS t FROM activities GROUP BY stakeholder_id')).map((r) => [r.stakeholder_id, r.t]));
    const open = decorated.filter((s) => !['declined', 'acted'].includes(s.stage));
    const stale = open
      .map((s) => ({ id: s.id, name: s.name, segment_label: s.segment_label, stage_label: s.stage_label, influence: s.influence, last_touch: lastTouch.get(s.id) ?? null }))
      .filter((s) => !s.last_touch || (Date.now() - parseTs(s.last_touch)) / 86_400_000 > 21)
      .sort((a, b) => b.influence - a.influence || (a.last_touch ?? '').localeCompare(b.last_touch ?? ''))
      .slice(0, 8);

    const priorities = open
      .sort((a, b) => b.priority - a.priority || b.engagement.score - a.engagement.score)
      .slice(0, 8)
      .map((s) => ({ id: s.id, name: s.name, segment_label: s.segment_label, workstream_label: s.workstream_label, stance: s.stance, influence: s.influence, stage_label: s.stage_label, engagement: s.engagement }));

    const matrix = {};
    for (const s of decorated) {
      const k = `${s.influence}:${s.stance}`;
      matrix[k] = (matrix[k] ?? 0) + 1;
    }

    const weekly = await all(`SELECT ${weekOf('occurred_at')} AS week, COUNT(*) AS touches,
                               COUNT(*) FILTER (WHERE outcome IN ('interested','agreed')) AS positive
                          FROM activities WHERE occurred_at >= to_char(date_trunc('week', now() at time zone 'utc') - interval '77 days', 'YYYY-MM-DD')
                         GROUP BY week ORDER BY week`);

    const milestones = await allMilestones();
    const rollup = await jurisdictionRollup();
    const jurisdictions = [...rollup].sort((a, b) => b.priority - a.priority).slice(0, 10);

    const totals = {
      stakeholders: decorated.length,
      acted: decorated.filter((s) => s.stage === 'acted').length,
      supporters: decorated.filter((s) => SUPPORT_STAGES.includes(s.stage)).length,
      proof_points: workstreams.find((w) => w.key === 'proof').acted,
      aum_bn: await metricValue('aum'),
      jurisdictions_acted: await metricValue('jurisdictions_acted'),
      jurisdictions_engaged: rollup.filter((j) => j.best_stage && stageIndex(j.best_stage) >= stageIndex('engaged')).length,
      survey_signatories: await metricValue('survey_signatories'),
      survey_aum: await metricValue('survey_aum'),
      legal_reviews: (await one('SELECT COUNT(*) AS n FROM legal_reviews')).n,
      legal_opinions: await metricValue('legal_opinions'),
      legal_raised: await metricValue('legal_raised'),
      milestones_done: milestones.filter((m) => m.status === 'done').length,
      milestones_total: milestones.length,
      touches_this_week: (await one(`SELECT COUNT(*) AS n FROM activities WHERE occurred_at >= ${weekOf()}`)).n,
      overdue_tasks: (await one(`SELECT COUNT(*) AS n FROM tasks WHERE done = 0 AND due_date < ${TODAY}`)).n,
    };

    const recentWins = (await all(`SELECT h.*, s.name, s.segment, m.name AS changed_by_name FROM stage_history h
                              JOIN stakeholders s ON s.id = h.stakeholder_id LEFT JOIN team_members m ON m.id = h.changed_by
                             WHERE h.to_stage IN ('supportive','committed','acted')
                             ORDER BY h.changed_at DESC, h.id DESC LIMIT 6`))
      .map((h) => ({ ...h, stage_label: STAGE_LABELS[h.to_stage], segment_label: SEGMENTS[h.segment]?.label }));

    return { goal: GOAL, totals, workstreams, milestones, jurisdictions, channels, team, stale, priorities, matrix, weekly, recent_wins: recentWins };
  });

  // ----- import / export -----
  route('POST', '/api/import/stakeholders', async ({ body }) => {
    adminOnly();
    const rows = parseCsv(toText(body.csv, 'csv', { required: true, max: 5_000_000 }));
    if (rows.length < 2) fail('CSV needs a header row and at least one data row');
    const header = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
    if (!header.includes('name') || !header.includes('segment')) fail('CSV header must include name and segment');
    const members = new Map((await all('SELECT id, lower(name) AS n, lower(email) AS e FROM team_members')).flatMap((m) => [[m.n, m.id], [m.e, m.id]]));
    const juris = new Map((await all('SELECT id, lower(name) AS n, lower(code) AS c FROM jurisdictions')).flatMap((j) => [[j.n, j.id], [j.c, j.id]]));
    const segmentByLabel = new Map(Object.entries(SEGMENTS).flatMap(([k, v]) => [[k, k], [v.label.toLowerCase(), k]]));
    const errors = [];
    let created = 0;
    await tx(async () => {
      for (const [i, cells] of rows.slice(1).entries()) {
        const rec = Object.fromEntries(header.map((h, j) => [h, (cells[j] ?? '').trim()]));
        try {
          const segment = segmentByLabel.get(rec.segment.toLowerCase()) ?? rec.segment;
          const ownerId = rec.owner ? members.get(rec.owner.toLowerCase()) : undefined;
          if (rec.owner && !ownerId) fail(`owner "${rec.owner}" is not on the team`);
          const jId = rec.jurisdiction ? juris.get(rec.jurisdiction.toLowerCase()) : undefined;
          if (rec.jurisdiction && !jId) fail(`jurisdiction "${rec.jurisdiction}" is not set up`);
          // Validation runs before any write, so a rejected row never aborts the transaction.
          const f = await stakeholderFields({ ...rec, segment, owner_id: ownerId, jurisdiction_id: jId, stance: rec.stance?.toLowerCase() || undefined, kind: rec.kind?.toLowerCase() || undefined });
          const id = await insertStakeholder(f, null, 'Imported');
          if (rec.contact_name) {
            await run('INSERT INTO contacts (stakeholder_id, name, role, email, phone, decision_maker) VALUES (?,?,?,?,?,1)',
              id, rec.contact_name, rec.contact_role || null, rec.contact_email || null, rec.contact_phone || null);
          }
          created++;
        } catch (e) {
          if (!(e instanceof HttpError)) throw e;
          errors.push({ row: i + 2, error: e.message });
        }
      }
    });
    return { created, errors };
  });

  route('GET', '/api/export/stakeholders.csv', async () => {
    adminOnly();
    const rows = await all(`SELECT s.id, s.name, s.kind, s.segment, j.name AS jurisdiction, s.influence, s.stance, s.stage, m.name AS owner, s.aum_bn,
                             s.action_type, s.action_date, s.action_summary, s.harm_area, s.amount, s.evidence_url,
                             v.name AS verified_by, s.verified_at, s.decline_reason
                        FROM stakeholders s LEFT JOIN team_members m ON m.id = s.owner_id LEFT JOIN team_members v ON v.id = s.verified_by
                        LEFT JOIN jurisdictions j ON j.id = s.jurisdiction_id
                       ORDER BY s.name`);
    const cols = ['id', 'name', 'kind', 'segment', 'jurisdiction', 'influence', 'stance', 'stage', 'owner', 'aum_bn', 'action_type', 'action_date',
      'action_summary', 'harm_area', 'amount', 'evidence_url', 'verified_by', 'verified_at', 'decline_reason'];
    const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n');
    return { status: 200, raw: csv, type: 'text/csv; charset=utf-8', headers: { 'Content-Disposition': 'attachment; filename="true-and-fair-stakeholders.csv"' } };
  });

  // ----- dispatcher -----
  // Who is signed in. Called by the server once a token is verified; null claims means sign-in is off.
  route('GET', '/api/session', () => ({ auth: Boolean(me()), user: me() && publicMember(me()) }));
  // The browser calls this just before signing out of Neon Auth. Clearing last_seen_at makes the next
  // sign-in count as a new visit even within the visit gap.
  route('POST', '/api/session/sign-out', async () => {
    if (!me()) return { ok: true };
    await run('UPDATE team_members SET last_seen_at = NULL WHERE id = ?', me().id);
    await logEvent(me().id, 'signed_out', { actor: me().id });
    return { ok: true };
  });

  registerNotion({ route, db, one, all, run, me, member, adminOnly, toText, fetch });
  registerBoards({ route, db, one, all, run, insert, tx, me, member, actor, adminOnly, fetch, playbookPlan: SURVEY_CAMPAIGN.plan });
  registerMeetings({ route, db, one, all, run, insert, tx, me, member, adminOnly, toText, dispatch, summariser, fetch });

  const handle = (method, pathname, query, body, user = null, headers = {}) => signedIn.run(user, () => dispatch(method, pathname, query, body, headers));
  async function dispatch(method, pathname, query, body, headers) {
    const guest = isGuest(me());
    if (guest) {
      if (GUEST_BLOCKED.some((re) => re.test(pathname))) fail('Guests cannot open this. Ask an admin to keep you on the team.', 403);
      if (/^\/api\/(contacts|stakeholders\/\d+\/contacts)/.test(pathname) && method !== 'GET') fail('Guests cannot add or change contact details.', 403);
    }
    const out = await route_(method, pathname, query, body, headers);
    if (!guest || pathname === '/api/session') return out;
    if (out.raw !== undefined) fail('Guests cannot download this.', 403);
    return { ...out, body: redactForGuest(out.body) };
  }

  async function route_(method, pathname, query, body, headers) {
    for (const r of routes) {
      if (r.method !== method) continue;
      const m = pathname.match(r.re);
      if (!m) continue;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, Number(m[i + 1])]));
      const out = await r.handler({ params, query, body: body ?? {}, headers: headers ?? {} });
      if (out && typeof out === 'object' && 'status' in out && !Array.isArray(out) && Object.keys(out).every((k) => ['status', 'body', 'raw', 'type', 'headers'].includes(k))) return out;
      return { status: 200, body: out };
    }
    throw new HttpError(404, 'Not found');
  }

  // Map verified token claims to a team member. Access needs a verified email that an admin has put
  // on the team. The first sign-in binds the member to that Neon Auth user (auth_sub); after that a
  // different account with the same email is refused. While no active admin exists (a new database,
  // or one upgraded from version 4), the first verified sign-in becomes admin: sign in straight after
  // deploying so that is you.
  // The token says whether the email is verified. If a token ever arrives without that claim, fall
  // back to Neon Auth's own user table, which lives in this database (schema neon_auth).
  const emailVerified = async (claims) => {
    const claim = claims.emailVerified ?? claims.email_verified;
    if (claim !== undefined) return claim === true;
    try {
      return (await one('SELECT "emailVerified" AS v FROM neon_auth."user" WHERE id::text = ?', String(claims.sub)))?.v === true;
    } catch {
      return false;
    }
  };

  handle.identify = async (claims, meta = {}) => {
    const sub = String(claims.sub);
    const fast = await one('SELECT * FROM team_members WHERE auth_sub = ?', sub);
    if (fast) {
      if (!fast.active) await refuse(fast, 'Your team membership is inactive. Ask an admin.', meta);
      if (accessEnded(fast)) await refuse(fast, 'Your guest access from open sign-up has ended. Ask an admin to add you to the team.', meta);
      await touch(fast, meta);
      return fast;
    }
    const email = String(claims.email ?? '').trim().toLowerCase();
    if (!email) fail('Your account has no email address', 403);
    if (!(await emailVerified(claims))) fail('Verify your email address before signing in', 403);
    // Refusals are logged after the transaction, which a refusal rolls back.
    let refusal = null;
    const out = await tx(async () => {
      await run('SELECT pg_advisory_xact_lock(7340222)');
      const hasAdmin = (await one('SELECT COUNT(*) AS n FROM team_members WHERE is_admin = 1 AND active = 1')).n > 0;
      let m = await one('SELECT * FROM team_members WHERE lower(email) = ?', email);
      if (m?.auth_sub && m.auth_sub !== sub) { refusal = [m, 'This email is already linked to another sign-in. Ask an admin.']; return null; }
      const name = toText(claims.name, 'name', { max: 120 }) ?? email.split('@')[0];
      if (!m && hasAdmin) {
        // Open sign-up: a verified stranger joins as a guest whose access ends with the window.
        const until = openSignupUntil();
        if (!until) fail(`${email} is not on the campaign team. Ask an admin to add you.`, 403);
        const id = await insert('INSERT INTO team_members (name, email, role, is_admin, auth_sub, access_until) VALUES (?,?,?,0,?,?)',
          name, email, 'Guest (open sign-up)', sub, until);
        await firstVisit({ id }, 'joined_guest', `Access until ${until.slice(0, 10)}`, meta);
        return one('SELECT * FROM team_members WHERE id = ?', id);
      }
      if (!m) {
        const id = await insert('INSERT INTO team_members (name, email, role, is_admin, auth_sub) VALUES (?,?,?,1,?)', name, email, 'Admin', sub);
        await firstVisit({ id }, 'first_sign_in', 'First on a team with no admin, so made admin', meta);
        return one('SELECT * FROM team_members WHERE id = ?', id);
      }
      if (!m.active) { refusal = [m, 'Your team membership is inactive. Ask an admin.']; return null; }
      if (accessEnded(m)) { refusal = [m, 'Your guest access from open sign-up has ended. Ask an admin to add you to the team.']; return null; }
      await run('UPDATE team_members SET auth_sub = ?, is_admin = ? WHERE id = ?', sub, hasAdmin ? m.is_admin : 1, m.id);
      await firstVisit(m, 'first_sign_in', hasAdmin ? null : 'No active admin, so made admin', meta);
      return one('SELECT * FROM team_members WHERE id = ?', m.id);
    });
    if (refusal) await refuse(refusal[0], refusal[1], meta);
    return out;
  };

  // Password events that happen in Neon Auth, seen by the server as it forwards the request
  // (src/server.js). Only successful calls arrive here, and only members are logged: a reset asked
  // for an email that is not on the team leaves no trace. Never throws into the sign-in flow.
  const RESET_REQUESTS = new Set(['email-otp/request-password-reset', 'forget-password/email-otp', 'request-password-reset', 'forget-password']);
  handle.authEvent = async (path, reqBody, resBody, meta = {}) => {
    try {
      const byEmail = (e) => (e ? one('SELECT * FROM team_members WHERE lower(email) = ?', String(e).trim().toLowerCase()) : null);
      if (RESET_REQUESTS.has(path) || (path === 'email-otp/send-verification-otp' && reqBody?.type === 'forget-password')) {
        const m = await byEmail(reqBody?.email);
        if (m && !(await recentEvent(m.id, 'password_reset_requested', 2))) await logEvent(m.id, 'password_reset_requested', { detail: 'From the sign-in screen', meta });
      } else if (path === 'email-otp/reset-password' || path === 'reset-password') {
        const m = await byEmail(reqBody?.email ?? resBody?.user?.email);
        if (m) await logEvent(m.id, 'password_reset', { actor: m.id, meta });
      } else if (path === 'change-password') {
        const u = resBody?.user;
        const m = (u?.id && await one('SELECT * FROM team_members WHERE auth_sub = ?', String(u.id))) || await byEmail(u?.email);
        if (m) await logEvent(m.id, 'password_changed', { actor: m.id, detail: reqBody?.revokeOtherSessions ? 'Other devices signed out' : null, meta });
      }
    } catch (e) {
      console.error('Could not log a sign-in event', e);
    }
  };
  handle.loggedAuthPath = (path) => RESET_REQUESTS.has(path) || ['email-otp/send-verification-otp', 'email-otp/reset-password', 'reset-password', 'change-password'].includes(path);
  return handle;
}

function redactForGuest(v, key) {
  if (Array.isArray(v)) {
    // Contact records: who they are and their role, never how to reach them or private notes.
    if (key === 'contacts') return v.map((c) => (c && typeof c === 'object' ? { id: c.id, stakeholder_id: c.stakeholder_id, name: c.name, role: c.role, decision_maker: c.decision_maker, opted_out: c.opted_out } : c));
    return v.map((x) => redactForGuest(x));
  }
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, GUEST_HIDDEN_KEYS.has(k) ? (x == null ? x : '') : redactForGuest(x, k)]));
}

const withoutSub = ({ auth_sub, ...m }) => ({ ...m, signed_in: auth_sub ? 1 : 0 });
const publicMember = (m) => ({ id: m.id, name: m.name, email: m.email, role: m.role, is_admin: m.is_admin, access_until: m.access_until ?? null });

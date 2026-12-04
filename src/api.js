import { tx } from './db.js';
import {
  SEGMENTS, TRACKS, STAGE_LABELS, SUCCESS_STAGES, STANCES, CHANNELS, OUTCOMES, RECOGNITION_METHODS,
  trackFor, stagesFor, stageIndex, engagementScore, priority,
} from './domain.js';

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

function toDate(value, field) {
  if (value === null || value === '' || value === undefined) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(new Date(value).getTime())) fail(`${field} must be YYYY-MM-DD`);
  return value;
}

function toInt(value, field, { min, max, nullable = true } = {}) {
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

function toText(value, field, { required = false, max = 4000 } = {}) {
  if (value === null || value === undefined || String(value).trim() === '') {
    if (required) fail(`${field} is required`);
    return null;
  }
  const s = String(value).trim();
  if (s.length > max) fail(`${field} is too long`);
  return s;
}

function oneOf(value, allowed, field, fallback) {
  if (value === undefined || value === null || value === '') {
    if (fallback !== undefined) return fallback;
    fail(`${field} is required`);
  }
  if (!allowed.includes(value)) fail(`${field} must be one of: ${allowed.join(', ')}`);
  return value;
}

const bool = (v) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);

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

export function createApi(db) {
  const routes = [];
  const route = (method, pattern, handler) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '(\\d+)'; }) + '$');
    routes.push({ method, re, keys, handler });
  };

  const q = (sql) => db.prepare(sql);
  const one = (sql, ...p) => q(sql).get(...p);
  const all = (sql, ...p) => q(sql).all(...p);
  const run = (sql, ...p) => q(sql).run(...p);

  const member = (id, field = 'team member') => {
    if (id === null || id === undefined || id === '') return null;
    const m = one('SELECT * FROM team_members WHERE id = ?', toInt(id, field));
    if (!m) fail(`Unknown ${field}`);
    return m;
  };

  const getStakeholder = (id) => {
    const s = one('SELECT * FROM stakeholders WHERE id = ?', id);
    if (!s) fail('Stakeholder not found', 404);
    return s;
  };

  const activitiesFor = (id) => all(
    `SELECT a.*, c.name AS contact_name, m.name AS member_name
       FROM activities a
       LEFT JOIN contacts c ON c.id = a.contact_id
       LEFT JOIN team_members m ON m.id = a.team_member_id
      WHERE a.stakeholder_id = ? ORDER BY a.occurred_at DESC, a.id DESC`, id);

  const decorate = (s, acts) => {
    const engagement = engagementScore(s, acts.map((a) => ({ ...a, occurred_at: parseTs(a.occurred_at) })));
    return {
      ...s,
      track: trackFor(s.segment),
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
    segments: SEGMENTS, tracks: TRACKS, stage_labels: STAGE_LABELS, success_stages: SUCCESS_STAGES,
    stances: STANCES, channels: CHANNELS, outcomes: OUTCOMES, recognition_methods: RECOGNITION_METHODS,
  }));

  // ----- team -----
  const memberFields = (b, existing = {}) => ({
    name: toText(b.name ?? existing.name, 'name', { required: true, max: 120 }),
    email: toText(b.email ?? existing.email, 'email', { max: 200 }),
    role: toText(b.role ?? existing.role, 'role', { max: 120 }),
    focus_segment: b.focus_segment === undefined ? existing.focus_segment ?? null
      : b.focus_segment ? oneOf(b.focus_segment, Object.keys(SEGMENTS), 'focus_segment') : null,
    weekly_target: toInt(b.weekly_target ?? existing.weekly_target ?? 15, 'weekly_target', { min: 0, max: 500, nullable: false }),
    active: b.active === undefined ? existing.active ?? 1 : bool(b.active),
  });

  route('GET', '/api/team', () => all('SELECT * FROM team_members ORDER BY active DESC, name'));

  route('POST', '/api/team', ({ body }) => {
    const f = memberFields(body);
    try {
      const r = run('INSERT INTO team_members (name,email,role,focus_segment,weekly_target,active) VALUES (?,?,?,?,?,?)',
        f.name, f.email, f.role, f.focus_segment, f.weekly_target, f.active);
      return { status: 201, body: one('SELECT * FROM team_members WHERE id = ?', r.lastInsertRowid) };
    } catch (e) {
      if (String(e.message).includes('UNIQUE')) fail('That email is already on the team');
      throw e;
    }
  });

  route('GET', '/api/team/:id', ({ params }) => {
    const m = one('SELECT * FROM team_members WHERE id = ?', params.id);
    if (!m) fail('Team member not found', 404);
    return {
      ...m,
      checkins: all(`SELECT c.*, l.name AS led_by_name FROM checkins c LEFT JOIN team_members l ON l.id = c.led_by
                      WHERE c.team_member_id = ? ORDER BY c.checkin_date DESC, c.id DESC`, m.id),
      weekly: all(`SELECT date(occurred_at, '-6 days', 'weekday 1') AS week, COUNT(*) AS n
                     FROM activities WHERE team_member_id = ? AND occurred_at >= date('now', '-84 days')
                    GROUP BY week ORDER BY week`, m.id),
      owned: all('SELECT id, name, segment, stage FROM stakeholders WHERE owner_id = ? ORDER BY name', m.id),
      open_tasks: all(`SELECT t.*, s.name AS stakeholder_name FROM tasks t LEFT JOIN stakeholders s ON s.id = t.stakeholder_id
                        WHERE t.assigned_to = ? AND t.done = 0 ORDER BY t.due_date IS NULL, t.due_date`, m.id),
    };
  });

  route('PATCH', '/api/team/:id', ({ params, body }) => {
    const m = one('SELECT * FROM team_members WHERE id = ?', params.id);
    if (!m) fail('Team member not found', 404);
    const f = memberFields(body, m);
    run('UPDATE team_members SET name=?, email=?, role=?, focus_segment=?, weekly_target=?, active=? WHERE id=?',
      f.name, f.email, f.role, f.focus_segment, f.weekly_target, f.active, m.id);
    return one('SELECT * FROM team_members WHERE id = ?', m.id);
  });

  route('POST', '/api/team/:id/checkins', ({ params, body }) => {
    const m = one('SELECT * FROM team_members WHERE id = ?', params.id);
    if (!m) fail('Team member not found', 404);
    const led = member(body.led_by, 'led_by');
    const r = run(`INSERT INTO checkins (team_member_id, led_by, checkin_date, wellbeing, workload, wins, blockers, support_needed, actions)
                   VALUES (?,?,?,?,?,?,?,?,?)`,
      m.id, led?.id ?? null, toDate(body.checkin_date, 'checkin_date') ?? new Date().toISOString().slice(0, 10),
      toInt(body.wellbeing, 'wellbeing', { min: 1, max: 5, nullable: false }),
      toInt(body.workload, 'workload', { min: 1, max: 5, nullable: false }),
      toText(body.wins, 'wins'), toText(body.blockers, 'blockers'),
      toText(body.support_needed, 'support_needed'), toText(body.actions, 'actions'));
    return { status: 201, body: one('SELECT * FROM checkins WHERE id = ?', r.lastInsertRowid) };
  });

  // ----- stakeholders -----
  const stakeholderFields = (b, existing = {}) => {
    const pick = (k) => (b[k] === undefined ? existing[k] : b[k]);
    const segment = oneOf(pick('segment'), Object.keys(SEGMENTS), 'segment');
    const owner = member(pick('owner_id'), 'owner');
    return {
      name: toText(pick('name'), 'name', { required: true, max: 200 }),
      kind: oneOf(pick('kind'), ['organisation', 'individual'], 'kind', 'organisation'),
      segment,
      country: toText(pick('country'), 'country', { max: 80 }),
      influence: toInt(pick('influence') ?? 3, 'influence', { min: 1, max: 5, nullable: false }),
      stance: oneOf(pick('stance'), STANCES, 'stance', 'neutral'),
      owner_id: owner?.id ?? null,
      ask: toText(pick('ask'), 'ask'),
      website: toText(pick('website'), 'website', { max: 300 }),
      notes: toText(pick('notes'), 'notes', { max: 20000 }),
    };
  };

  route('GET', '/api/stakeholders', ({ query }) => {
    const where = [], p = [];
    if (query.get('q')) { where.push('(s.name LIKE ? OR s.country LIKE ? OR s.notes LIKE ?)'); const t = `%${query.get('q')}%`; p.push(t, t, t); }
    if (query.get('segment')) { where.push('s.segment = ?'); p.push(query.get('segment')); }
    if (query.get('stage')) { where.push('s.stage = ?'); p.push(query.get('stage')); }
    if (query.get('owner')) { where.push('s.owner_id = ?'); p.push(Number(query.get('owner'))); }
    if (query.get('track')) {
      const segs = Object.keys(SEGMENTS).filter((k) => SEGMENTS[k].track === query.get('track'));
      where.push(`s.segment IN (${segs.map(() => '?').join(',') || "''"})`); p.push(...segs);
    }
    const rows = all(`SELECT s.*, m.name AS owner_name,
                             (SELECT MAX(occurred_at) FROM activities a WHERE a.stakeholder_id = s.id) AS last_touch,
                             (SELECT COUNT(*) FROM contacts c WHERE c.stakeholder_id = s.id) AS contact_count
                        FROM stakeholders s LEFT JOIN team_members m ON m.id = s.owner_id
                        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
                       ORDER BY s.name`, ...p);
    const recent = all(`SELECT stakeholder_id, outcome, direction, occurred_at FROM activities WHERE occurred_at >= date('now','-90 days')`);
    const byId = new Map();
    for (const a of recent) (byId.get(a.stakeholder_id) ?? byId.set(a.stakeholder_id, []).get(a.stakeholder_id)).push(a);
    let out = rows.map((s) => decorate(s, byId.get(s.id) ?? []));
    if (query.get('band')) out = out.filter((s) => s.engagement.band === query.get('band'));
    return out;
  });

  route('POST', '/api/stakeholders', ({ body }) => {
    const f = stakeholderFields(body);
    const by = member(body.changed_by, 'changed_by');
    return tx(db, () => {
      const r = run(`INSERT INTO stakeholders (name,kind,segment,country,influence,stance,owner_id,ask,website,notes)
                     VALUES (?,?,?,?,?,?,?,?,?,?)`,
        f.name, f.kind, f.segment, f.country, f.influence, f.stance, f.owner_id, f.ask ?? SEGMENTS[f.segment].ask, f.website, f.notes);
      recordStage(r.lastInsertRowid, null, 'identified', by?.id, 'Added to campaign');
      return { status: 201, body: decorate(getStakeholder(r.lastInsertRowid), []) };
    });
  });

  route('GET', '/api/stakeholders/:id', ({ params }) => {
    const s = getStakeholder(params.id);
    const acts = activitiesFor(s.id);
    return {
      ...decorate(s, acts),
      owner: s.owner_id ? one('SELECT id, name FROM team_members WHERE id = ?', s.owner_id) : null,
      verifier: s.verified_by ? one('SELECT id, name FROM team_members WHERE id = ?', s.verified_by) : null,
      stages: stagesFor(s.segment),
      contacts: all('SELECT * FROM contacts WHERE stakeholder_id = ? ORDER BY decision_maker DESC, name', s.id),
      activities: acts,
      history: all(`SELECT h.*, m.name AS changed_by_name FROM stage_history h LEFT JOIN team_members m ON m.id = h.changed_by
                     WHERE h.stakeholder_id = ? ORDER BY h.changed_at DESC, h.id DESC`, s.id),
      tasks: all(`SELECT t.*, m.name AS assigned_name FROM tasks t LEFT JOIN team_members m ON m.id = t.assigned_to
                   WHERE t.stakeholder_id = ? ORDER BY t.done, t.due_date IS NULL, t.due_date`, s.id),
    };
  });

  route('PATCH', '/api/stakeholders/:id', ({ params, body }) => {
    const s = getStakeholder(params.id);
    if (body.stage !== undefined && body.stage !== s.stage) fail('Use the stage endpoint to move a stakeholder through the campaign');
    const f = stakeholderFields(body, s);
    if (!stagesFor(f.segment).includes(s.stage)) fail(`Stage "${STAGE_LABELS[s.stage]}" does not exist for ${SEGMENTS[f.segment].label}. Move the stage first.`);
    run(`UPDATE stakeholders SET name=?, kind=?, segment=?, country=?, influence=?, stance=?, owner_id=?, ask=?, website=?, notes=?,
                 updated_at = datetime('now') WHERE id = ?`,
      f.name, f.kind, f.segment, f.country, f.influence, f.stance, f.owner_id, f.ask, f.website, f.notes, s.id);
    return decorate(getStakeholder(s.id), activitiesFor(s.id));
  });

  route('DELETE', '/api/stakeholders/:id', ({ params }) => {
    getStakeholder(params.id);
    run('DELETE FROM stakeholders WHERE id = ?', params.id);
    return { status: 204 };
  });

  route('POST', '/api/stakeholders/:id/stage', ({ params, body }) => {
    const s = getStakeholder(params.id);
    const valid = stagesFor(s.segment);
    const to = oneOf(body.to_stage, valid, 'to_stage');
    if (to === s.stage) fail('Stakeholder is already at that stage');
    const by = member(body.changed_by, 'changed_by');
    const u = { stage: to };

    if (to === 'declined') {
      u.decline_reason = toText(body.decline_reason, 'decline_reason', { required: true });
    } else {
      u.decline_reason = null;
    }

    if (to === 'in_accounts') {
      u.accounts_period = toText(body.accounts_period ?? s.accounts_period, 'accounts_period', { required: true, max: 40 });
      u.harm_area = toText(body.harm_area ?? s.harm_area, 'harm_area', { required: true, max: 300 });
      u.recognition_method = oneOf(body.recognition_method ?? s.recognition_method, Object.keys(RECOGNITION_METHODS), 'recognition_method');
      const amt = body.provision_amount ?? s.provision_amount;
      if (amt !== null && amt !== undefined && amt !== '') {
        const n = Number(amt);
        if (!Number.isFinite(n) || n < 0) fail('provision_amount must be a positive number');
        u.provision_amount = n;
      }
      u.evidence_url = toText(body.evidence_url ?? s.evidence_url, 'evidence_url', { max: 500 });
      u.in_accounts_at = s.in_accounts_at ?? toTs();
      u.verified_by = null;
      u.verified_at = null;
    }

    if (to === 'assured') {
      if (s.stage !== 'in_accounts') fail('Only a stakeholder with harm recognised in the accounts can be assured');
      const verifier = member(body.verified_by, 'verified_by');
      if (!verifier) fail('verified_by is required');
      if (verifier.id === s.owner_id) fail('Assurance needs a second pair of eyes: the verifier cannot be the relationship owner');
      u.evidence_url = toText(body.evidence_url ?? s.evidence_url, 'evidence_url', { required: true, max: 500 });
      u.verified_by = verifier.id;
      u.verified_at = toTs();
    }

    if (trackFor(s.segment) === 'adoption' && stageIndex(s.segment, to) < stageIndex(s.segment, 'in_accounts')) {
      Object.assign(u, { in_accounts_at: null, verified_by: null, verified_at: null });
    }

    return tx(db, () => {
      const cols = Object.keys(u);
      run(`UPDATE stakeholders SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`,
        ...cols.map((c) => u[c] ?? null), s.id);
      recordStage(s.id, s.stage, to, by?.id, toText(body.note, 'note'));
      return decorate(getStakeholder(s.id), activitiesFor(s.id));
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

  route('POST', '/api/stakeholders/:id/contacts', ({ params, body }) => {
    const s = getStakeholder(params.id);
    const f = contactFields(body);
    const r = run('INSERT INTO contacts (stakeholder_id,name,role,email,phone,decision_maker,opted_out,notes) VALUES (?,?,?,?,?,?,?,?)',
      s.id, f.name, f.role, f.email, f.phone, f.decision_maker, f.opted_out, f.notes);
    return { status: 201, body: one('SELECT * FROM contacts WHERE id = ?', r.lastInsertRowid) };
  });

  route('PATCH', '/api/contacts/:id', ({ params, body }) => {
    const c = one('SELECT * FROM contacts WHERE id = ?', params.id);
    if (!c) fail('Contact not found', 404);
    const f = contactFields(body, c);
    run('UPDATE contacts SET name=?, role=?, email=?, phone=?, decision_maker=?, opted_out=?, notes=? WHERE id=?',
      f.name, f.role, f.email, f.phone, f.decision_maker, f.opted_out, f.notes, c.id);
    return one('SELECT * FROM contacts WHERE id = ?', c.id);
  });

  route('DELETE', '/api/contacts/:id', ({ params }) => {
    run('DELETE FROM contacts WHERE id = ?', params.id);
    return { status: 204 };
  });

  // ----- activities -----
  route('GET', '/api/activities', ({ query }) => {
    const where = [], p = [];
    if (query.get('member')) { where.push('a.team_member_id = ?'); p.push(Number(query.get('member'))); }
    if (query.get('channel')) { where.push('a.channel = ?'); p.push(query.get('channel')); }
    if (query.get('segment')) { where.push('s.segment = ?'); p.push(query.get('segment')); }
    const limit = Math.min(500, Number(query.get('limit')) || 100);
    return all(`SELECT a.*, s.name AS stakeholder_name, s.segment, c.name AS contact_name, m.name AS member_name
                  FROM activities a JOIN stakeholders s ON s.id = a.stakeholder_id
                  LEFT JOIN contacts c ON c.id = a.contact_id LEFT JOIN team_members m ON m.id = a.team_member_id
                  ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
                 ORDER BY a.occurred_at DESC, a.id DESC LIMIT ${limit}`, ...p);
  });

  route('POST', '/api/activities', ({ body }) => {
    const s = getStakeholder(toInt(body.stakeholder_id, 'stakeholder_id', { nullable: false }));
    const channel = oneOf(body.channel, Object.keys(CHANNELS), 'channel');
    const outcome = oneOf(body.outcome, Object.keys(OUTCOMES), 'outcome');
    const direction = oneOf(body.direction, ['outbound', 'inbound'], 'direction', 'outbound');
    const who = member(body.team_member_id, 'team_member_id');
    let contact = null;
    if (body.contact_id) {
      contact = one('SELECT * FROM contacts WHERE id = ? AND stakeholder_id = ?', toInt(body.contact_id, 'contact_id'), s.id);
      if (!contact) fail('That contact does not belong to this stakeholder');
      if (contact.opted_out && direction === 'outbound' && ['email', 'letter', 'linkedin'].includes(channel)) {
        fail(`${contact.name} has opted out of campaign communications`);
      }
    }
    const occurred = toTs(body.occurred_at);
    if (parseTs(occurred) - Date.now() > 86_400_000) fail('occurred_at cannot be in the future');
    const nextAction = toText(body.next_action, 'next_action', { max: 300 });
    const nextDue = toDate(body.next_action_due, 'next_action_due');

    return tx(db, () => {
      const r = run(`INSERT INTO activities (stakeholder_id, contact_id, team_member_id, channel, direction, outcome, summary, occurred_at)
                     VALUES (?,?,?,?,?,?,?,?)`,
        s.id, contact?.id ?? null, who?.id ?? null, channel, direction, outcome, toText(body.summary, 'summary', { max: 10000 }), occurred);

      // Move the stakeholder forward when the conversation clearly has. Never backwards, never out of declined.
      let target = null;
      if (s.stage !== 'declined') {
        const track = trackFor(s.segment);
        const idx = stageIndex(s.segment, s.stage);
        const want = outcome === 'agreed' ? (track === 'adoption' ? 'committed' : 'supportive')
          : ['interested'].includes(outcome) ? 'engaged'
            : 'contacted';
        if (stageIndex(s.segment, want) > idx) target = want;
      }
      if (target) {
        run(`UPDATE stakeholders SET stage = ?, updated_at = datetime('now') WHERE id = ?`, target, s.id);
        recordStage(s.id, s.stage, target, who?.id, `Automatic: ${OUTCOMES[outcome].label.toLowerCase()} via ${CHANNELS[channel].toLowerCase()}`);
      }

      let task = null;
      if (nextAction) {
        const t = run('INSERT INTO tasks (stakeholder_id, assigned_to, created_by, title, due_date) VALUES (?,?,?,?,?)',
          s.id, who?.id ?? s.owner_id ?? null, who?.id ?? null, nextAction, nextDue);
        task = one('SELECT * FROM tasks WHERE id = ?', t.lastInsertRowid);
      }
      return { status: 201, body: { activity: one('SELECT * FROM activities WHERE id = ?', r.lastInsertRowid), stage_moved_to: target, task } };
    });
  });

  // ----- tasks -----
  route('GET', '/api/tasks', ({ query }) => {
    const where = [], p = [];
    if (query.get('assigned_to')) { where.push('t.assigned_to = ?'); p.push(Number(query.get('assigned_to'))); }
    const status = query.get('status') ?? 'open';
    if (status === 'open') where.push('t.done = 0');
    if (status === 'overdue') where.push("t.done = 0 AND t.due_date < date('now')");
    if (status === 'done') where.push('t.done = 1');
    return all(`SELECT t.*, s.name AS stakeholder_name, m.name AS assigned_name
                  FROM tasks t LEFT JOIN stakeholders s ON s.id = t.stakeholder_id LEFT JOIN team_members m ON m.id = t.assigned_to
                  ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
                 ORDER BY t.done, t.due_date IS NULL, t.due_date, t.id LIMIT 500`, ...p);
  });

  route('POST', '/api/tasks', ({ body }) => {
    const sid = body.stakeholder_id ? getStakeholder(toInt(body.stakeholder_id, 'stakeholder_id')).id : null;
    const r = run('INSERT INTO tasks (stakeholder_id, assigned_to, created_by, title, due_date) VALUES (?,?,?,?,?)',
      sid, member(body.assigned_to, 'assigned_to')?.id ?? null, member(body.created_by, 'created_by')?.id ?? null,
      toText(body.title, 'title', { required: true, max: 300 }), toDate(body.due_date, 'due_date'));
    return { status: 201, body: one('SELECT * FROM tasks WHERE id = ?', r.lastInsertRowid) };
  });

  route('PATCH', '/api/tasks/:id', ({ params, body }) => {
    const t = one('SELECT * FROM tasks WHERE id = ?', params.id);
    if (!t) fail('Task not found', 404);
    const done = body.done === undefined ? t.done : bool(body.done);
    run(`UPDATE tasks SET title = ?, due_date = ?, assigned_to = ?, done = ?, done_at = ? WHERE id = ?`,
      body.title === undefined ? t.title : toText(body.title, 'title', { required: true, max: 300 }),
      body.due_date === undefined ? t.due_date : toDate(body.due_date, 'due_date'),
      body.assigned_to === undefined ? t.assigned_to : member(body.assigned_to, 'assigned_to')?.id ?? null,
      done, done ? t.done_at ?? toTs() : null, t.id);
    return one('SELECT * FROM tasks WHERE id = ?', t.id);
  });

  // ----- dashboard -----
  route('GET', '/api/dashboard', () => {
    const stakeholders = all('SELECT * FROM stakeholders');
    const recent = all(`SELECT stakeholder_id, outcome, direction, occurred_at FROM activities WHERE occurred_at >= date('now','-90 days')`);
    const byId = new Map();
    for (const a of recent) (byId.get(a.stakeholder_id) ?? byId.set(a.stakeholder_id, []).get(a.stakeholder_id)).push(a);
    const decorated = stakeholders.map((s) => decorate(s, byId.get(s.id) ?? []));

    const funnels = {};
    for (const [track, stages] of Object.entries(TRACKS)) {
      const inTrack = decorated.filter((s) => s.track === track);
      funnels[track] = {
        total: inTrack.length,
        declined: inTrack.filter((s) => s.stage === 'declined').length,
        stages: stages.map((stage, i) => ({
          stage, label: STAGE_LABELS[stage],
          at: inTrack.filter((s) => s.stage === stage).length,
          reached: inTrack.filter((s) => s.stage !== 'declined' && stages.indexOf(s.stage) >= i).length,
        })),
      };
    }

    const segments = Object.entries(SEGMENTS).map(([key, seg]) => {
      const list = decorated.filter((s) => s.segment === key);
      const wins = list.filter((s) => SUCCESS_STAGES[seg.track].includes(s.stage)).length;
      return { segment: key, label: seg.label, track: seg.track, total: list.length, wins,
        hot: list.filter((s) => s.engagement.band === 'hot').length };
    });

    const channels = all(`SELECT channel, COUNT(*) AS touches,
                                 SUM(outcome IN ('interested','agreed')) AS positive,
                                 SUM(outcome = 'agreed') AS agreed,
                                 COUNT(DISTINCT stakeholder_id) AS reach
                            FROM activities WHERE occurred_at >= date('now','-90 days')
                           GROUP BY channel ORDER BY touches DESC`)
      .map((c) => ({ ...c, label: CHANNELS[c.channel] ?? c.channel, positive_rate: c.touches ? c.positive / c.touches : 0 }));

    const team = all(`SELECT m.id, m.name, m.role, m.weekly_target,
          (SELECT COUNT(*) FROM activities a WHERE a.team_member_id = m.id AND a.occurred_at >= date('now','-6 days','weekday 1')) AS this_week,
          (SELECT COUNT(*) FROM stakeholders s WHERE s.owner_id = m.id) AS owned,
          (SELECT COUNT(*) FROM stakeholders s WHERE s.owner_id = m.id AND s.stage IN ('in_accounts','assured','supportive','champion')) AS wins,
          (SELECT COUNT(*) FROM tasks t WHERE t.assigned_to = m.id AND t.done = 0) AS open_tasks,
          (SELECT COUNT(*) FROM tasks t WHERE t.assigned_to = m.id AND t.done = 0 AND t.due_date < date('now')) AS overdue,
          (SELECT wellbeing FROM checkins c WHERE c.team_member_id = m.id ORDER BY checkin_date DESC, id DESC LIMIT 1) AS wellbeing,
          (SELECT workload FROM checkins c WHERE c.team_member_id = m.id ORDER BY checkin_date DESC, id DESC LIMIT 1) AS workload,
          (SELECT checkin_date FROM checkins c WHERE c.team_member_id = m.id ORDER BY checkin_date DESC, id DESC LIMIT 1) AS last_checkin
        FROM team_members m WHERE m.active = 1 ORDER BY m.name`)
      .map((m) => {
        const flags = [];
        if (m.wellbeing !== null && m.wellbeing <= 2) flags.push('Low wellbeing');
        if (m.workload !== null && m.workload >= 4) flags.push('Stretched');
        if (!m.last_checkin || (Date.now() - new Date(m.last_checkin)) / 86_400_000 > 21) flags.push('Check-in due');
        if (m.overdue > 0) flags.push(`${m.overdue} overdue`);
        return { ...m, flags };
      });

    const lastTouch = new Map(all('SELECT stakeholder_id, MAX(occurred_at) AS t FROM activities GROUP BY stakeholder_id').map((r) => [r.stakeholder_id, r.t]));
    const terminal = ['declined', 'assured', 'champion'];
    const stale = decorated
      .filter((s) => !terminal.includes(s.stage))
      .map((s) => ({ id: s.id, name: s.name, segment_label: s.segment_label, stage_label: s.stage_label, influence: s.influence, last_touch: lastTouch.get(s.id) ?? null }))
      .filter((s) => !s.last_touch || (Date.now() - parseTs(s.last_touch)) / 86_400_000 > 21)
      .sort((a, b) => b.influence - a.influence || (a.last_touch ?? '').localeCompare(b.last_touch ?? ''))
      .slice(0, 8);

    const priorities = decorated
      .filter((s) => !terminal.includes(s.stage))
      .sort((a, b) => b.priority - a.priority || b.engagement.score - a.engagement.score)
      .slice(0, 8)
      .map((s) => ({ id: s.id, name: s.name, segment_label: s.segment_label, stance: s.stance, influence: s.influence, stage_label: s.stage_label, engagement: s.engagement }));

    const matrix = {};
    for (const s of decorated) {
      const k = `${s.influence}:${s.stance}`;
      matrix[k] = (matrix[k] ?? 0) + 1;
    }

    const weekly = all(`SELECT date(occurred_at, '-6 days', 'weekday 1') AS week, COUNT(*) AS touches,
                               SUM(outcome IN ('interested','agreed')) AS positive
                          FROM activities WHERE occurred_at >= date('now','-6 days','weekday 1','-77 days')
                         GROUP BY week ORDER BY week`);

    const inAccounts = decorated.filter((s) => ['in_accounts', 'assured'].includes(s.stage));
    const totals = {
      stakeholders: decorated.length,
      in_accounts: inAccounts.length,
      assured: decorated.filter((s) => s.stage === 'assured').length,
      provisions: inAccounts.reduce((sum, s) => sum + (s.provision_amount ?? 0), 0),
      supporters: decorated.filter((s) => ['supportive', 'champion'].includes(s.stage)).length,
      champions: decorated.filter((s) => s.stage === 'champion').length,
      touches_this_week: one(`SELECT COUNT(*) AS n FROM activities WHERE occurred_at >= date('now','-6 days','weekday 1')`).n,
      overdue_tasks: one(`SELECT COUNT(*) AS n FROM tasks WHERE done = 0 AND due_date < date('now')`).n,
      hot: decorated.filter((s) => s.engagement.band === 'hot').length,
    };

    const recentWins = all(`SELECT h.*, s.name, s.segment, m.name AS changed_by_name FROM stage_history h
                              JOIN stakeholders s ON s.id = h.stakeholder_id LEFT JOIN team_members m ON m.id = h.changed_by
                             WHERE h.to_stage IN ('committed','in_accounts','assured','supportive','champion')
                             ORDER BY h.changed_at DESC, h.id DESC LIMIT 6`)
      .map((h) => ({ ...h, stage_label: STAGE_LABELS[h.to_stage], segment_label: SEGMENTS[h.segment]?.label }));

    return { totals, funnels, segments, channels, team, stale, priorities, matrix, weekly, recent_wins: recentWins };
  });

  // ----- import / export -----
  route('POST', '/api/import/stakeholders', ({ body }) => {
    const rows = parseCsv(toText(body.csv, 'csv', { required: true, max: 5_000_000 }));
    if (rows.length < 2) fail('CSV needs a header row and at least one data row');
    const header = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
    if (!header.includes('name') || !header.includes('segment')) fail('CSV header must include name and segment');
    const members = new Map(all('SELECT id, lower(name) AS n, lower(email) AS e FROM team_members').flatMap((m) => [[m.n, m.id], [m.e, m.id]]));
    const segmentByLabel = new Map(Object.entries(SEGMENTS).flatMap(([k, v]) => [[k, k], [v.label.toLowerCase(), k]]));
    const errors = [];
    let created = 0;
    tx(db, () => {
      rows.slice(1).forEach((cells, i) => {
        const rec = Object.fromEntries(header.map((h, j) => [h, (cells[j] ?? '').trim()]));
        try {
          const segment = segmentByLabel.get(rec.segment.toLowerCase()) ?? rec.segment;
          const ownerId = rec.owner ? members.get(rec.owner.toLowerCase()) : undefined;
          if (rec.owner && !ownerId) fail(`owner "${rec.owner}" is not on the team`);
          const f = stakeholderFields({ ...rec, segment, owner_id: ownerId, stance: rec.stance?.toLowerCase() || undefined, kind: rec.kind?.toLowerCase() || undefined });
          const r = run(`INSERT INTO stakeholders (name,kind,segment,country,influence,stance,owner_id,ask,website,notes) VALUES (?,?,?,?,?,?,?,?,?,?)`,
            f.name, f.kind, f.segment, f.country, f.influence, f.stance, f.owner_id, f.ask ?? SEGMENTS[f.segment].ask, f.website, f.notes);
          recordStage(r.lastInsertRowid, null, 'identified', null, 'Imported');
          if (rec.contact_name) {
            run('INSERT INTO contacts (stakeholder_id, name, role, email, phone, decision_maker) VALUES (?,?,?,?,?,1)',
              r.lastInsertRowid, rec.contact_name, rec.contact_role || null, rec.contact_email || null, rec.contact_phone || null);
          }
          created++;
        } catch (e) {
          if (!(e instanceof HttpError)) throw e;
          errors.push({ row: i + 2, error: e.message });
        }
      });
    });
    return { created, errors };
  });

  route('GET', '/api/export/stakeholders.csv', () => {
    const rows = all(`SELECT s.id, s.name, s.kind, s.segment, s.country, s.influence, s.stance, s.stage, m.name AS owner,
                             s.accounts_period, s.harm_area, s.recognition_method, s.provision_amount, s.evidence_url,
                             s.in_accounts_at, v.name AS verified_by, s.verified_at, s.decline_reason
                        FROM stakeholders s LEFT JOIN team_members m ON m.id = s.owner_id LEFT JOIN team_members v ON v.id = s.verified_by
                       ORDER BY s.name`);
    const cols = ['id', 'name', 'kind', 'segment', 'country', 'influence', 'stance', 'stage', 'owner', 'accounts_period', 'harm_area',
      'recognition_method', 'provision_amount', 'evidence_url', 'in_accounts_at', 'verified_by', 'verified_at', 'decline_reason'];
    const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n');
    return { status: 200, raw: csv, type: 'text/csv; charset=utf-8', headers: { 'Content-Disposition': 'attachment; filename="true-and-fair-stakeholders.csv"' } };
  });

  // ----- dispatcher -----
  return async function handle(method, pathname, query, body) {
    for (const r of routes) {
      if (r.method !== method) continue;
      const m = pathname.match(r.re);
      if (!m) continue;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, Number(m[i + 1])]));
      const out = await r.handler({ params, query, body: body ?? {} });
      if (out && typeof out === 'object' && 'status' in out && !Array.isArray(out) && Object.keys(out).every((k) => ['status', 'body', 'raw', 'type', 'headers'].includes(k))) return out;
      return { status: 200, body: out };
    }
    throw new HttpError(404, 'Not found');
  };
}

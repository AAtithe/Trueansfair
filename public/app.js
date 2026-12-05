// True and Fair CRM front end. No build step, no framework.
import { PLAYBOOK, SURVEY, LEGAL_ARGUMENT, SURVEY_CAMPAIGN } from './playbook.js';
import { ANCHORS } from './anchors.js';
import { mountAssistant } from './assistant.js';
import { NAV_GROUPS, SCREEN_HELP, QUICK_START, DAILY, HOW_TOS, placeOf } from './help.js';
import { TOURS, startTour, resumeTour } from './tour.js';

const $ = (sel, el = document) => el.querySelector(sel);
const view = $('#view');
let META = null;
let TEAM = [];
let JURIS = [];

// ---------- utilities ----------
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Tagged template that escapes interpolated values unless they are already safe markup.
class Safe {
  constructor(s) { this.__html = String(s ?? ''); }
  toString() { return this.__html; }
}
const raw = (s) => (s instanceof Safe ? s : new Safe(s));
const piece = (v) => (v instanceof Safe ? v.__html : Array.isArray(v) ? v.map(piece).join('') : esc(v));
const html = (strings, ...vals) => new Safe(strings.reduce((out, s, i) => out + s + (i < vals.length ? piece(vals[i]) : ''), ''));
const join = (arr, fn) => raw(arr.map(fn).join(''));

const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 });
const bn = (n) => `$${new Intl.NumberFormat('en-GB', { maximumFractionDigits: n >= 100 ? 0 : 1 }).format(n ?? 0)}bn`;
const pct = (n) => `${Math.round(n * 100)}%`;
const asDate = (ts) => (ts ? new Date(ts.includes('T') || ts.length === 10 ? ts : ts.replace(' ', 'T') + 'Z') : null);
const fmtDate = (ts) => { const d = asDate(ts); return d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
const fmtShort = (ts) => { const d = asDate(ts); return d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''; };
const fmtMonth = (ts) => { const d = asDate(ts); return d ? d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : 'No date'; };
const ago = (ts) => {
  if (!ts) return 'Never';
  const days = Math.floor((Date.now() - asDate(ts)) / 86_400_000);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
};
const today = () => new Date().toISOString().slice(0, 10);
const fmtDateTime = (ts) => { const d = asDate(ts); return d ? d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''; };
// Finer than ago(): for sign-in times, where minutes and hours matter.
const seenAgo = (ts) => {
  if (!ts) return 'Never';
  const mins = Math.floor((Date.now() - asDate(ts)) / 60_000);
  if (mins < 5) return 'Active now';
  if (mins < 60) return `${mins} minutes ago`;
  if (mins < 24 * 60) return `${Math.floor(mins / 60)} hour${mins < 120 ? '' : 's'} ago`;
  if (mins < 48 * 60) return 'Yesterday';
  if (mins < 14 * 24 * 60) return `${Math.floor(mins / 1440)} days ago`;
  return fmtDate(ts);
};
const lastSeen = (m) => m.last_seen_at ?? m.last_sign_in_at;
const initials = (name) => name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
// With sign-in on, the signed-in member is who acts; the server ignores identity fields in the body.
let SESSION = { auth: false, user: null };
const actingAs = () => SESSION.user?.id ?? (Number(localStorage.getItem('actingAs')) || null);
// A "who did this" field: a picker when sign-in is off, a plain statement when it is on.
const whoField = (name, label, blank) => SESSION.user
  ? html`<div class="field">${label}<span class="signed-who">${SESSION.user.name}</span></div>`
  : html`<label class="field">${label}<select name="${name}">${memberOptions(actingAs(), blank)}</select></label>`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');

// ---------- sign-in (Neon Auth, through /api/auth on this app) ----------
let TOKEN = null;

async function authCall(path, body) {
  const res = await fetch(`/api/auth/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => null);
  return { res, data };
}

// The session cookie lives with Neon Auth's session; the API wants its short-lived JWT.
async function refreshToken() {
  TOKEN = null;
  const { res, data } = await authCall('get-session');
  if (!res.ok || !data?.session) return null;
  TOKEN = res.headers.get('set-auth-jwt') || null;
  if (!TOKEN) {
    const t = await authCall('token');
    TOKEN = t.res.ok ? t.data?.token ?? null : null;
  }
  return TOKEN;
}

async function fetchWithAuth(path, opts = {}, retry = true) {
  const headers = { ...(opts.headers ?? {}) };
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
  const res = await fetch(path, { ...opts, headers });
  if (res.status === 401 && SESSION.auth && retry) {
    if (await refreshToken()) return fetchWithAuth(path, opts, false);
    showSignIn('Your session has ended. Sign in again.');
  }
  return res;
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetchWithAuth(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function toast(msg, error = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `toast show${error ? ' error' : ''}`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.className = 'toast'; }, error ? 5000 : 2800);
}

const formData = (form) => {
  const out = {};
  for (const [k, v] of new FormData(form)) out[k] = v;
  form.querySelectorAll('input[type=checkbox]').forEach((c) => { out[c.name] = c.checked; });
  return out;
};

// ---------- shared fragments ----------
const stageChip = (stage) => html`<span class="chip stage ${stage === 'declined' ? 'declined' : stage === 'acted' ? 'acted' : ''}">${META.stage_labels[stage] ?? stage}</span>`;
const bandChip = (e) => html`<span class="band ${e.band}" title="Engagement score ${e.score} of 100">${e.band[0].toUpperCase() + e.band.slice(1)} <span class="num muted">${e.score}</span></span>`;
const dots = (n, label = 'Influence') => html`<span class="dots" title="${label} ${n} of 5">${join([1, 2, 3, 4, 5], (i) => `<i class="${i <= n ? 'on' : ''}"></i>`)}</span>`;
const segLabel = (k) => META.segments[k]?.label ?? k;
const memberOptions = (selected, blank = 'Unassigned') =>
  raw(`<option value="">${esc(blank)}</option>` + TEAM.filter((m) => m.active).map((m) => `<option value="${m.id}" ${m.id === Number(selected) ? 'selected' : ''}>${esc(m.name)}</option>`).join(''));
const jurisdictionOptions = (selected, blank = 'None') =>
  raw(`<option value="">${esc(blank)}</option>` + [...JURIS].sort((a, b) => a.name.localeCompare(b.name)).map((j) => `<option value="${j.id}" ${j.id === Number(selected) ? 'selected' : ''}>${esc(j.name)}</option>`).join(''));
const optionsFrom = (obj, selected, labelFn = (v) => v) =>
  raw(Object.entries(obj).map(([k, v]) => `<option value="${esc(k)}" ${k === selected ? 'selected' : ''}>${esc(labelFn(v, k))}</option>`).join(''));
const listOptions = (arr, selected, labelFn = (v) => v) =>
  raw(arr.map((v) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(labelFn(v))}</option>`).join(''));
const segmentOptions = (selected) => raw(Object.entries(META.workstreams).map(([wk, ws]) =>
  `<optgroup label="${esc(ws.label)}">${Object.entries(META.segments).filter(([, s]) => s.workstream === wk)
    .map(([k, s]) => `<option value="${k}" ${k === selected ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</optgroup>`).join(''));
const seats = (j) => html`${j.monitoring_board ? raw('<span class="chip ink" title="Member of the IFRS Foundation Monitoring Board">Monitoring Board</span>') : ''}
  ${j.asaf ? raw('<span class="chip brass" title="Body sits on the Accounting Standards Advisory Forum">ASAF</span>') : ''}
  ${j.iosco_board ? raw('<span class="chip" title="Regulator sits on the IOSCO Board">IOSCO Board</span>') : ''}`;
const statusChip = (m) => {
  const cls = { done: 'stage acted', in_progress: 'stage', at_risk: 'harm', not_started: '' }[m.status];
  return html`<span class="chip ${cls}">${cap(m.status)}</span>${m.overdue ? raw(' <span class="chip harm">Overdue</span>') : ''}`;
};

function pageHead(eyebrow, title, lede, actions = '') {
  return html`<header class="page-head"><div><div class="eyebrow">${eyebrow}</div><h1>${title}</h1>${lede ? raw(`<p class="lede">${esc(lede)}</p>`) : ''}</div><div class="actions">${raw(actions)}</div></header>`;
}

// ---------- modal ----------
function openModal(content, onSubmit, onOpen) {
  const dlg = $('#modal');
  const form = $('#modal-form');
  form.innerHTML = content;
  form.onsubmit = async (e) => {
    if (e.submitter?.value === 'cancel') return;
    e.preventDefault();
    try {
      await onSubmit(formData(form), form);
      dlg.close();
    } catch (err) { toast(err.message, true); }
  };
  dlg.showModal();
  onOpen?.(form);
  form.querySelector('input:not([type=hidden]), select, textarea')?.focus();
}
const modalFoot = (label) => `<div class="foot"><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn" value="ok">${esc(label)}</button></div>`;

// ---------- route map ----------
// The theory of change as a diagram, with live counts on every node.
function routeMap(d) {
  const ws = Object.fromEntries(d.workstreams.map((w) => [w.key, w]));
  const W = 1000, H = 420, nw = 210, nh = 78;
  const nodes = {
    proof: { x: 10, y: 14 }, investors: { x: 10, y: 114 }, insurers: { x: 10, y: 214 }, coalition: { x: 10, y: 314 },
    jurisdictions: { x: 330, y: 84 }, iosco: { x: 330, y: 254 },
    ifrs: { x: 620, y: 168 },
  };
  const goal = { x: 870, y: 138, w: 120, h: 138 };
  const right = (k) => [nodes[k].x + nw, nodes[k].y + nh / 2];
  const left = (k) => [nodes[k].x, nodes[k].y + nh / 2];
  const curve = ([x1, y1], [x2, y2], cls = '') => {
    const mx = (x1 + x2) / 2;
    return `<path class="flow ${cls}" d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2 - 6},${y2}" marker-end="url(#arrow)"/>`;
  };
  const edges = [
    ...['proof', 'investors', 'insurers', 'coalition'].map((k) => curve(right(k), left('jurisdictions'))),
    curve(right('investors'), left('iosco')), curve(right('insurers'), left('iosco')),
    curve(right('jurisdictions'), left('ifrs')), curve(right('iosco'), left('ifrs')),
    curve([nodes.jurisdictions.x + nw / 2, nodes.jurisdictions.y + nh], [nodes.iosco.x + nw / 2, nodes.iosco.y + 6], 'vertical'),
    curve(right('investors'), [nodes.ifrs.x, nodes.ifrs.y + 14], 'dashed'),
    curve(right('ifrs'), [goal.x, goal.y + goal.h / 2]),
  ];
  const SHORT = { ifrs: 'IASB', investors: 'Investors' };
  const node = (k) => {
    const w = ws[k];
    const { x, y } = nodes[k];
    const share = w.total ? w.acted / w.total : 0;
    return `<a href="#/pipeline?workstream=${k}"><g class="node phase-${w.phase}">
      <rect x="${x}" y="${y}" width="${nw}" height="${nh}" rx="10"/>
      <text class="n-title" x="${x + 14}" y="${y + 24}">${esc(SHORT[k] ?? w.label)}</text>
      <text class="n-sub" x="${x + 14}" y="${y + 44}">${w.total} engaged, ${w.supportive} supportive</text>
      <rect class="n-track" x="${x + 14}" y="${y + 56}" width="${nw - 28}" height="6" rx="3"/>
      <rect class="n-fill" x="${x + 14}" y="${y + 56}" width="${Math.max(0, (nw - 28) * share)}" height="6" rx="3"/>
      <text class="n-count" x="${x + nw - 14}" y="${y + 24}" text-anchor="end">${w.acted} acted</text></g></a>`;
  };
  const phaseLabel = (x, t) => `<text class="phase-label" x="${x}" y="${H - 2}">${t}</text>`;
  return `<svg class="routemap" viewBox="0 0 ${W} ${H + 14}" role="img" aria-label="Route map from evidence to the IASB decision">
    <defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="arrowhead"/></marker></defs>
    ${edges.join('')}
    ${Object.keys(nodes).map(node).join('')}
    <g class="goal-node"><rect x="${goal.x}" y="${goal.y}" width="${goal.w}" height="${goal.h}" rx="12"/>
      <text x="${goal.x + goal.w / 2}" y="${goal.y + 34}" text-anchor="middle" class="g-eyebrow">THE GOAL</text>
      <text x="${goal.x + goal.w / 2}" y="${goal.y + 62}" text-anchor="middle" class="g-title">Paragraph</text>
      <text x="${goal.x + goal.w / 2}" y="${goal.y + 86}" text-anchor="middle" class="g-title">1.3 amended</text>
      <text x="${goal.x + goal.w / 2}" y="${goal.y + 114}" text-anchor="middle" class="g-sub">${d.totals.milestones_done} of ${d.totals.milestones_total} milestones</text></g>
    ${phaseLabel(10, 'BUILD THE EVIDENCE AND THE PRESSURE')}${phaseLabel(330, 'MOVE GOVERNMENTS AND REGULATORS')}${phaseLabel(620, 'THE DECISION')}
  </svg>`;
}

// ---------- views ----------
const routes = [
  [/^\/?$/, 'overview', overview],
  [/^\/route$/, 'route', routeView],
  [/^\/jurisdictions$/, 'jurisdictions', jurisdictions],
  [/^\/jurisdictions\/(\d+)$/, 'jurisdictions', jurisdictionDetail],
  [/^\/stakeholders$/, 'stakeholders', stakeholders],
  [/^\/stakeholders\/(\d+)$/, 'stakeholders', stakeholderDetail],
  [/^\/pipeline$/, 'pipeline', pipeline],
  [/^\/activity$/, 'activity', activityLog],
  [/^\/outreach$/, 'outreach', outreachView],
  [/^\/outreach\/(\d+)$/, 'outreach', outreachDetail],
  [/^\/inbox$/, 'inbox', inboxView],
  [/^\/inbox\/(\d+)$/, 'inbox', inboxDetail],
  [/^\/meetings$/, 'meetings', meetingsView],
  [/^\/meetings\/record$/, 'meetings', meetingRecord],
  [/^\/meetings\/(\d+)$/, 'meetings', meetingDetail],
  [/^\/tasks$/, 'tasks', tasks],
  [/^\/projects$/, 'projects', projectsView],
  [/^\/projects\/(\d+)$/, 'projects', boardView],
  [/^\/team$/, 'team', team],
  [/^\/team\/(\d+)$/, 'team', memberDetail],
  [/^\/profile$/, 'profile', profileView],
  [/^\/evidence$/, 'evidence', evidenceView],
  [/^\/legal$/, 'legal', legalView],
  [/^\/notion$/, 'notion', notionView],
  [/^\/playbook$/, 'playbook', playbook],
  [/^\/import$/, 'import', importExport],
  [/^\/help$/, 'help', helpView],
];

async function router() {
  if ($('#modal').open) $('#modal').close();
  setMenu(false);
  const [path, qs] = location.hash.replace(/^#/, '').split('?');
  const params = new URLSearchParams(qs);
  for (const [re, nav, fn] of routes) {
    const m = (path || '/').match(re);
    if (!m) continue;
    document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.route === nav));
    try {
      await fn(params, ...m.slice(1));
      contextBar(nav);
      resumeTour();
    } catch (err) {
      view.innerHTML = html`<div class="card"><h2>Something went wrong</h2><p class="muted">${err.message}</p></div>`;
    }
    view.focus({ preventScroll: true });
    return;
  }
  location.hash = '#/';
}

// ----- overview -----
async function overview() {
  const d = await api('/api/dashboard');
  const t = d.totals;
  const maxWeek = Math.max(1, ...d.weekly.map((w) => w.touches));
  const next = d.milestones.filter((m) => m.status !== 'done').slice(0, 5);
  const stances = META.stances;

  view.innerHTML = html`
    ${raw(pageHead('The goal', d.goal.title, ''))}
    <section class="hero goal">
      <div>
        <div class="eyebrow">Today, in summary</div>
        <p class="current">${d.goal.current}</p>
      </div>
      <div>
        <div class="eyebrow">The change we want</div>
        <blockquote>${d.goal.proposed.split('after compensating')[0]}<em>after compensating${d.goal.proposed.split('after compensating')[1]}</em></blockquote>
        <cite>${d.goal.why}</cite>
      </div>
    </section>

    <section class="kpis">
      <div class="kpi accent"><div class="label">Proof points</div><div class="value">${t.proof_points}</div><div class="sub">Businesses that have acted</div></div>
      <div class="kpi"><div class="label">Capital behind it</div><div class="value">${bn(t.aum_bn)}</div><div class="sub">Supportive investors and insurers</div></div>
      <div class="kpi"><div class="label">Supporters</div><div class="value">${t.supporters}</div><div class="sub">${t.acted} have acted</div></div>
      <div class="kpi accent"><div class="label">Jurisdictions acting</div><div class="value">${t.jurisdictions_acted}</div><div class="sub">${t.jurisdictions_engaged} engaged</div></div>
      <div class="kpi"><div class="label">Milestones</div><div class="value">${t.milestones_done}<small> / ${t.milestones_total}</small></div><div class="sub"><a href="#/route">The route</a></div></div>
      <div class="kpi ${t.overdue_tasks ? 'harm' : ''}"><div class="label">Overdue follow-ups</div><div class="value">${t.overdue_tasks}</div><div class="sub"><a href="#/tasks?status=overdue">Review</a></div></div>
    </section>

    <section class="card">
      <div class="card-head"><div><h2>How the change happens</h2><p>Evidence and pressure move governments and regulators. They move the IASB. Counts are live. Click a box to open that pipeline.</p></div></div>
      <div class="routemap-wrap">${raw(routeMap(d))}</div>
    </section>

    <section class="grid g-main section-gap">
      <div class="card">
        <div class="card-head"><div><h2>Next milestones</h2><p>In route order</p></div><a class="btn ghost small" href="#/route">Full route</a></div>
        ${next.length ? raw(`<ul class="list-plain">${next.map((m) => html`<li><div style="flex:1;min-width:0"><div class="cell-title">${m.title}</div>
          <div class="cell-sub">${[m.workstream_label, m.owner_name, m.target_date ? `by ${fmtMonth(m.target_date)}` : null].filter(Boolean).join(', ')}</div>
          ${m.progress !== null ? raw(html`<div class="bar thin" style="margin-top:6px"><span style="width:${m.progress * 100}%"></span></div><span class="cell-sub num">${m.value} of ${m.target_value}</span>`) : ''}</div>
          <div>${statusChip(m)}</div></li>`).join('')}</ul>`) : raw('<p class="empty">All milestones complete.</p>')}
      </div>
      <div class="card">
        <div class="card-head"><div><h2>Jurisdictions to prioritise</h2><p>Governance weight times receptiveness</p></div><a class="btn ghost small" href="#/jurisdictions">All</a></div>
        <ul class="list-plain">${join(d.jurisdictions.slice(0, 7), (j) => html`<li><div><a href="#/jurisdictions/${j.id}">${j.name}</a><div class="cell-sub">${j.best_stage_label}, ${j.stakeholders} stakeholders</div></div><span class="num priority-pill" title="Priority score">${j.priority}</span></li>`)}</ul>
      </div>
    </section>

    <section class="card section-gap">
      <div class="card-head"><div><h2>Workstreams</h2><p>Where each lever stands. Bar shows the spread across stages.</p></div></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Workstream</th><th style="width:40%">Stage spread</th><th class="num">Engaged</th><th class="num">Supportive</th><th class="num">Acted</th></tr></thead>
        <tbody>${join(d.workstreams, (w) => html`<tr class="link" data-href="#/pipeline?workstream=${w.key}">
          <td><div class="cell-title">${w.label}</div><div class="cell-sub">${w.summary}</div></td>
          <td><div class="spread">${join(w.stages, (s, i) => s.at ? `<span class="s${i}" style="flex:${s.at}" title="${esc(s.label)}: ${s.at}"></span>` : '')}${w.total ? '' : raw('<span class="empty-spread"></span>')}</div></td>
          <td class="num">${w.total}</td><td class="num">${w.supportive}</td><td class="num"><b>${w.acted}</b></td></tr>`)}</tbody>
      </table></div>
      <div class="legend">${join(META.stages, (s, i) => `<span class="s${i}">${esc(META.stage_labels[s])}</span>`)}</div>
    </section>

    <section class="grid g-main section-gap">
      <div class="card">
        <div class="card-head"><div><h2>Who to move next</h2><p>Highest influence, furthest from our position</p></div><a class="btn ghost small" href="#/stakeholders">All stakeholders</a></div>
        <div class="table-wrap"><table>
          <thead><tr><th>Stakeholder</th><th>Stance</th><th>Influence</th><th>Stage</th><th>Engagement</th></tr></thead>
          <tbody>${join(d.priorities, (p) => html`<tr class="link" data-href="#/stakeholders/${p.id}">
            <td><div class="cell-title">${p.name}</div><div class="cell-sub">${p.segment_label}</div></td>
            <td>${cap(p.stance)}</td><td>${dots(p.influence)}</td><td><span class="chip stage">${p.stage_label}</span></td><td>${bandChip(p.engagement)}</td></tr>`)}</tbody>
        </table></div>
      </div>
      <div class="card">
        <div class="card-head"><div><h2>Influence and stance</h2><p>Where the field sits today</p></div></div>
        <div class="matrix">
          ${join([5, 4, 3, 2, 1], (inf) => `<div class="axis" title="Influence ${inf}">${inf}</div>` + stances.map((st) => {
            const n = d.matrix[`${inf}:${st}`] ?? 0;
            const tone = st === 'opposed' || st === 'sceptical' ? '165,57,43' : st === 'neutral' ? '169,130,63' : '31,91,70';
            return `<div class="cell ${n ? '' : 'empty'}" style="${n ? `background:rgba(${tone},${Math.min(0.15 + n * 0.18, 0.9)});color:${n > 2 ? '#fff' : 'inherit'}` : ''}">${n}</div>`;
          }).join(''))}
          <div></div>${join(stances, (s) => `<div class="axis">${esc(cap(s))}</div>`)}
        </div>
        <p class="matrix-caption">Rows are influence, 5 at the top. Top left is the work: powerful and not yet persuaded.</p>
      </div>
    </section>

    <section class="grid g-3 section-gap">
      <div class="card">
        <div class="card-head"><div><h2>How we are doing it</h2><p>Channels, last 90 days</p></div></div>
        ${d.channels.length ? raw(d.channels.map((c) => html`<div style="margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;gap:8px"><b>${c.label}</b><span class="num muted">${c.touches} touch${c.touches === 1 ? '' : 'es'}, ${pct(c.positive_rate)} positive</span></div>
          <div class="bar thin"><span style="width:${c.positive_rate * 100}%"></span></div></div>`).join('')) : raw('<p class="empty">No activity logged yet.</p>')}
      </div>
      <div class="card">
        <div class="card-head"><div><h2>Momentum</h2><p>Touches per week</p></div></div>
        <div class="spark">${join(d.weekly, (w) => html`<div class="col">
          <div class="stack" style="height:${(w.touches / maxWeek) * 100}%" title="${w.touches} touches, ${w.positive} positive">
            <i style="flex:${w.touches - w.positive}"></i><i class="pos" style="flex:${w.positive}"></i></div>
          <small>${fmtShort(w.week)}</small></div>`)}</div>
        <div class="legend"><span>All touches</span><span class="pos">Positive outcome</span></div>
      </div>
      <div class="card">
        <div class="card-head"><div><h2>Recent wins</h2><p>Support, commitments and actions</p></div></div>
        ${d.recent_wins.length ? raw(`<ul class="list-plain">${d.recent_wins.map((w) => html`<li><div><a href="#/stakeholders/${w.stakeholder_id}">${w.name}</a><div class="cell-sub">${w.segment_label}, ${fmtDate(w.changed_at)}</div></div>${stageChip(w.to_stage)}</li>`).join('')}</ul>`) : raw('<p class="empty">The first win goes here.</p>')}
      </div>
    </section>

    <section class="grid g-2 section-gap">
      <div class="card">
        <div class="card-head"><div><h2>Team pulse</h2><p>Activity against weekly target, and how people are</p></div><a class="btn ghost small" href="#/team">Team</a></div>
        <div class="table-wrap"><table>
          <thead><tr><th>Person</th><th>This week</th><th class="num">Owned</th><th class="num">Wins</th><th>Flags</th></tr></thead>
          <tbody>${join(d.team, (m) => html`<tr class="link" data-href="#/team/${m.id}">
            <td><div class="cell-title">${m.name}</div><div class="cell-sub">${m.role ?? ''}</div></td>
            <td style="min-width:120px"><div class="bar thin ${m.this_week >= m.weekly_target ? '' : 'brass'}"><span style="width:${Math.min(100, (m.this_week / Math.max(1, m.weekly_target)) * 100)}%"></span></div><span class="num cell-sub">${m.this_week} of ${m.weekly_target}</span></td>
            <td class="num">${m.owned}</td><td class="num">${m.wins}</td>
            <td><div class="flags">${join(m.flags, (f) => html`<span class="chip harm">${f}</span>`)}</div></td></tr>`)}</tbody>
        </table></div>
      </div>
      <div class="card">
        <div class="card-head"><div><h2>Going cold</h2><p>No touch in three weeks, by influence</p></div></div>
        ${d.stale.length ? raw(`<ul class="list-plain">${d.stale.map((s) => html`<li><div><a href="#/stakeholders/${s.id}">${s.name}</a><div class="cell-sub">${s.segment_label}, ${s.stage_label}</div></div><span class="muted">${ago(s.last_touch)}</span></li>`).join('')}</ul>`) : raw('<p class="empty">Nobody is going cold.</p>')}
      </div>
    </section>`;
}

// ----- route (milestones) -----
async function routeView() {
  const list = await api('/api/milestones');
  const byPhase = {};
  for (const m of list) {
    const phase = META.workstreams[m.workstream]?.phase ?? 'decision';
    (byPhase[phase] ??= []).push(m);
  }
  const phases = [['evidence', 'Build the evidence and the pressure'], ['governance', 'Move governments and regulators'], ['decision', 'The decision and the transition']];
  view.innerHTML = html`
    ${raw(pageHead('The route', 'Milestones to the amendment', 'Each milestone either moves pressure up the chain or proves the change is workable. Milestones with a metric track themselves from the data. Closing one needs an evidence link.', '<button class="btn" id="add-ms">Add milestone</button>'))}
    ${join(phases, ([key, label]) => html`<section class="phase-block">
      <h2 class="phase-title">${label}</h2>
      <ol class="milestones">${join(byPhase[key] ?? [], (m) => html`<li class="ms ${m.status}">
        <span class="ms-dot" aria-hidden="true"></span>
        <div class="ms-body card">
          <div class="ms-head"><div><span class="ms-seq num">${m.sequence}</span> <b>${m.title}</b></div><div>${statusChip(m)} <button class="btn ghost small" data-ms="${m.id}">Edit</button></div></div>
          ${m.description ? raw(html`<p class="muted" style="margin:6px 0 0">${m.description}</p>`) : ''}
          <div class="ms-meta">${[m.workstream_label, m.owner_name ? `Owner: ${m.owner_name}` : 'No owner', m.target_date ? `Target ${fmtMonth(m.target_date)}` : null].filter(Boolean).join('  /  ')}
            ${m.evidence_url ? raw(html` / <a href="${m.evidence_url}" target="_blank" rel="noopener noreferrer">Evidence</a>`) : ''}
            ${m.project_items ? raw(html` / <button class="link-btn" data-ms-items="${m.id}">${m.project_items} project item${m.project_items === 1 ? '' : 's'}, ${m.project_items_done} done</button>`) : ''}</div>
          ${m.progress !== null ? raw(html`<div class="ms-progress"><div class="bar"><span style="width:${m.progress * 100}%"></span></div><span class="num">${m.metric_label}: ${m.metric === 'aum' ? bn(m.value) : m.value} of ${m.metric === 'aum' ? bn(m.target_value) : m.target_value}</span></div>`) : ''}
        </div></li>`)}</ol>
      ${(byPhase[key] ?? []).length ? '' : raw('<p class="empty">No milestones in this phase.</p>')}
    </section>`)}`;
  $('#add-ms').onclick = () => milestoneForm(null, list.length ? Math.max(...list.map((m) => m.sequence)) + 1 : 1);
  view.querySelectorAll('[data-ms]').forEach((b) => { b.onclick = () => milestoneForm(list.find((m) => m.id === Number(b.dataset.ms))); });
  view.querySelectorAll('[data-ms-items]').forEach((b) => { b.onclick = async () => {
    const m = list.find((x) => x.id === Number(b.dataset.msItems));
    const items = await api(`/api/board-items?milestone_id=${m.id}`);
    openModal(html`<h2>${m.title}</h2><p class="cell-sub">Project items working towards this milestone. The milestone itself closes only with an evidence link.</p>
      ${projectItemsList(items)}<div class="foot"><button class="btn" value="cancel">Close</button></div>`, async () => {});
  }; });
}

function milestoneForm(m, nextSeq) {
  openModal(html`<h2>${m ? 'Edit milestone' : 'Add milestone'}</h2>
    <div class="form-grid">
      <label class="field full">Title<input name="title" required value="${m?.title ?? ''}"></label>
      <label class="field">Order<input name="sequence" type="number" min="0" value="${m?.sequence ?? nextSeq}"></label>
      <label class="field">Workstream<select name="workstream"><option value="">None</option>${optionsFrom(META.workstreams, m?.workstream, (v) => v.label)}</select></label>
      <label class="field">Status<select name="status">${listOptions(META.milestone_status, m?.status ?? 'not_started', cap)}</select></label>
      <label class="field">Target date<input name="target_date" type="date" value="${m?.target_date ?? ''}"></label>
      <label class="field">Owner<select name="owner_id">${memberOptions(m?.owner_id)}</select></label>
      <label class="field">Evidence link <small>needed to mark done</small><input name="evidence_url" type="url" value="${m?.evidence_url ?? ''}"></label>
      <label class="field">Tracks automatically<select name="metric"><option value="">Nothing, update by hand</option>${optionsFrom(META.metrics, m?.metric)}</select></label>
      <label class="field">Target value<input name="target_value" type="number" min="0" step="any" value="${m?.target_value ?? ''}"></label>
      <label class="field full">Description<textarea name="description">${m?.description ?? ''}</textarea></label>
    </div>${raw(modalFoot('Save'))}`,
  async (data) => {
    if (m) await api(`/api/milestones/${m.id}`, { method: 'PATCH', body: data });
    else await api('/api/milestones', { method: 'POST', body: data });
    toast('Saved');
    router();
  });
}

// ----- jurisdictions -----
async function jurisdictions() {
  JURIS = await api('/api/jurisdictions');
  view.innerHTML = html`
    ${raw(pageHead('Jurisdictions', 'The governance route runs through countries', 'Governments and their regulators sit on the bodies that oversee the IFRS Foundation. Priority is governance weight (Monitoring Board 3, ASAF 2, IOSCO Board 1, plus 1) multiplied by how receptive we judge them to be.', '<button class="btn" id="add-j">Add jurisdiction</button>'))}
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>Jurisdiction</th><th>Seats</th><th>Receptive</th><th>Stance</th><th>Furthest stage</th><th class="num">Stakeholders</th><th class="num">Acted</th><th>Lead</th><th class="num">Priority</th></tr></thead>
      <tbody>${JURIS.length ? join(JURIS, (j) => html`<tr class="link" data-href="#/jurisdictions/${j.id}">
        <td><div class="cell-title">${j.name}</div><div class="cell-sub">${META.ifrs_status[j.ifrs_status]}</div></td>
        <td><div class="flags">${seats(j)}</div></td><td>${dots(j.receptiveness, 'Receptiveness')}</td><td>${cap(j.stance)}</td>
        <td>${j.best_stage ? stageChip(j.best_stage) : raw('<span class="muted">No contact</span>')}</td>
        <td class="num">${j.stakeholders}</td><td class="num"><b>${j.acted}</b></td><td>${j.owner_name ?? raw('<span class="muted">None</span>')}</td>
        <td class="num"><span class="priority-pill">${j.priority}</span></td></tr>`) : raw('<tr><td colspan="9" class="empty">No jurisdictions yet.</td></tr>')}</tbody>
    </table></div></div>`;
  $('#add-j').onclick = () => jurisdictionForm();
}

function jurisdictionForm(j) {
  openModal(html`<h2>${j ? 'Edit jurisdiction' : 'Add jurisdiction'}</h2>
    <div class="form-grid">
      <label class="field">Name<input name="name" required value="${j?.name ?? ''}"></label>
      <label class="field">Code<input name="code" value="${j?.code ?? ''}" placeholder="UK, EU, JP"></label>
      <label class="field">Region<input name="region" value="${j?.region ?? ''}"></label>
      <label class="field">IFRS status<select name="ifrs_status">${optionsFrom(META.ifrs_status, j?.ifrs_status ?? 'required')}</select></label>
      <label class="check"><input type="checkbox" name="monitoring_board" ${j?.monitoring_board ? 'checked' : ''}> Monitoring Board seat</label>
      <label class="check"><input type="checkbox" name="asaf" ${j?.asaf ? 'checked' : ''}> ASAF seat</label>
      <label class="check"><input type="checkbox" name="iosco_board" ${j?.iosco_board ? 'checked' : ''}> IOSCO Board seat</label>
      <span></span>
      <label class="field">Receptiveness <small>1 hostile, 5 likely to lead</small><select name="receptiveness">${listOptions(['1', '2', '3', '4', '5'], String(j?.receptiveness ?? 3))}</select></label>
      <label class="field">Stance today<select name="stance">${listOptions(META.stances, j?.stance ?? 'neutral', cap)}</select></label>
      <label class="field">Lead<select name="owner_id">${memberOptions(j?.owner_id)}</select></label>
      <label class="field full">Key bodies<textarea name="key_bodies" placeholder="Finance ministry, securities regulator, endorsement body, standard setter">${j?.key_bodies ?? ''}</textarea></label>
      <label class="field full">Our route in<textarea name="route">${j?.route ?? ''}</textarea></label>
      <label class="field full">Notes<textarea name="notes">${j?.notes ?? ''}</textarea></label>
    </div>${raw(modalFoot('Save'))}`,
  async (data) => {
    if (j) await api(`/api/jurisdictions/${j.id}`, { method: 'PATCH', body: data });
    else await api('/api/jurisdictions', { method: 'POST', body: data });
    JURIS = await api('/api/jurisdictions');
    toast('Saved');
    router();
  });
}

async function jurisdictionDetail(_, id) {
  const j = await api(`/api/jurisdictions/${id}`);
  view.innerHTML = html`
    <div class="detail-head">
      <div><div class="eyebrow"><a href="#/jurisdictions">Jurisdictions</a> / ${j.region ?? ''}</div><h1>${j.name}</h1>
        <div class="meta-line">${seats(j)} <span class="chip">${META.ifrs_status[j.ifrs_status]}</span> ${dots(j.receptiveness, 'Receptiveness')} <span class="muted">${j.owner_name ? `Led by ${j.owner_name}` : 'No lead'}</span></div></div>
      <div class="actions"><button class="btn" id="add-s">Add stakeholder here</button><button class="btn ghost" id="edit">Edit</button></div>
    </div>
    <section class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
      <div class="kpi"><div class="label">Priority</div><div class="value">${j.priority}</div><div class="sub">Weight ${j.weight} x receptiveness ${j.receptiveness}</div></div>
      <div class="kpi"><div class="label">Stakeholders</div><div class="value">${j.stakeholders}</div><div class="sub">${j.supportive} supportive</div></div>
      <div class="kpi accent"><div class="label">Acted</div><div class="value">${j.acted}</div><div class="sub">Formal actions</div></div>
      <div class="kpi"><div class="label">Furthest stage</div><div class="value" style="font-size:22px">${j.best_stage_label}</div><div class="sub">${cap(j.stance)} today</div></div>
    </section>
    <section class="grid g-main">
      <div class="card"><div class="card-head"><h2>People and bodies</h2></div>
        <div class="table-wrap"><table><thead><tr><th>Stakeholder</th><th>Influence</th><th>Stage</th><th>Engagement</th><th>Owner</th></tr></thead>
        <tbody>${j.stakeholders_list.length ? join(j.stakeholders_list, (s) => html`<tr class="link" data-href="#/stakeholders/${s.id}">
          <td><div class="cell-title">${s.name}</div><div class="cell-sub">${s.segment_label}</div></td><td>${dots(s.influence)}</td><td>${stageChip(s.stage)}</td><td>${bandChip(s.engagement)}</td><td>${s.owner_name ?? ''}</td></tr>`)
          : raw('<tr><td colspan="5" class="empty">Nobody mapped yet. Start with the finance ministry, the securities regulator and the endorsement body.</td></tr>')}</tbody></table></div></div>
      <div class="grid" style="align-content:start">
        <div class="card"><div class="card-head"><h2>Our route in</h2></div><p style="white-space:pre-wrap;margin:0">${j.route ?? 'Not written yet.'}</p></div>
        <div class="card"><div class="card-head"><h2>Key bodies</h2></div><p style="white-space:pre-wrap;margin:0">${j.key_bodies ?? 'Not mapped yet.'}</p></div>
        ${j.notes ? raw(html`<div class="card"><div class="card-head"><h2>Notes</h2></div><p style="white-space:pre-wrap;margin:0">${j.notes}</p></div>`) : ''}
      </div>
    </section>`;
  $('#edit').onclick = () => jurisdictionForm(j);
  $('#add-s').onclick = () => stakeholderForm(null, { jurisdiction_id: j.id, segment: 'government' });
}

// ----- stakeholders list -----
async function stakeholders(params) {
  const filters = { q: params.get('q') ?? '', workstream: params.get('workstream') ?? '', segment: params.get('segment') ?? '', jurisdiction: params.get('jurisdiction') ?? '', stage: params.get('stage') ?? '', owner: params.get('owner') ?? '', band: params.get('band') ?? '' };
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
  const rows = await api(`/api/stakeholders?${qs}`);

  view.innerHTML = html`
    ${raw(pageHead('Stakeholders', 'Everyone we need to move', 'Organisations and individuals across all seven workstreams. Open a record to log a conversation or move the stage.', '<button class="btn" id="add-stakeholder">Add stakeholder</button>'))}
    <form class="filters" id="filters">
      <input type="search" name="q" placeholder="Search name, country or notes" value="${filters.q}">
      <select name="workstream"><option value="">All workstreams</option>${optionsFrom(META.workstreams, filters.workstream, (v) => v.label)}</select>
      <select name="jurisdiction">${jurisdictionOptions(filters.jurisdiction, 'All jurisdictions')}</select>
      <select name="stage"><option value="">All stages</option>${listOptions(META.all_stages, filters.stage, (s) => META.stage_labels[s])}</select>
      <select name="owner">${memberOptions(filters.owner, 'All owners')}</select>
      <select name="band"><option value="">Any engagement</option>${listOptions(['hot', 'warm', 'cold'], filters.band, cap)}</select>
    </form>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>Stakeholder</th><th>Workstream</th><th>Jurisdiction</th><th>Influence</th><th>Stance</th><th>Stage</th><th>Engagement</th><th>Owner</th><th>Last touch</th></tr></thead>
      <tbody>${rows.length ? join(rows, (s) => html`<tr class="link" data-href="#/stakeholders/${s.id}">
        <td><div class="cell-title">${s.name}</div><div class="cell-sub">${s.segment_label}${s.aum_bn ? `, ${bn(s.aum_bn)}` : ''}</div></td>
        <td>${s.workstream_label}</td><td>${s.jurisdiction_name ?? raw('<span class="muted">Global</span>')}</td><td>${dots(s.influence)}</td><td>${cap(s.stance)}</td><td>${stageChip(s.stage)}</td>
        <td>${bandChip(s.engagement)}</td><td>${s.owner_name ?? raw('<span class="muted">Unassigned</span>')}</td><td class="muted">${ago(s.last_touch)}</td></tr>`)
        : raw('<tr><td colspan="9" class="empty">No stakeholders match.</td></tr>')}</tbody>
    </table></div></div>`;

  const f = $('#filters');
  let timer;
  const apply = () => { const p = new URLSearchParams(Object.entries(formData(f)).filter(([, v]) => v)); location.hash = `#/stakeholders${p.size ? `?${p}` : ''}`; };
  f.addEventListener('change', apply);
  f.q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(apply, 350); });
  f.addEventListener('submit', (e) => { e.preventDefault(); apply(); });
  if (filters.q) { f.q.focus(); f.q.setSelectionRange(f.q.value.length, f.q.value.length); }
  $('#add-stakeholder').onclick = () => stakeholderForm(null, { segment: filters.workstream ? Object.keys(META.segments).find((k) => META.segments[k].workstream === filters.workstream) : undefined });
}

function stakeholderForm(existing, defaults = {}) {
  const s = existing ?? { kind: 'organisation', influence: 3, stance: 'neutral', segment: 'investor_institutional', owner_id: actingAs(), ...Object.fromEntries(Object.entries(defaults).filter(([, v]) => v !== undefined)) };
  openModal(html`
    <h2>${existing ? 'Edit stakeholder' : 'Add stakeholder'}</h2>
    <div class="form-grid">
      <label class="field full">Name<input name="name" required value="${s.name ?? ''}"></label>
      <label class="field">Group<select name="segment">${segmentOptions(s.segment)}</select></label>
      <label class="field">Jurisdiction<select name="jurisdiction_id">${jurisdictionOptions(s.jurisdiction_id, 'Global or none')}</select></label>
      <label class="field">Influence <small>1 low, 5 decisive</small><select name="influence">${listOptions(['1', '2', '3', '4', '5'], String(s.influence))}</select></label>
      <label class="field">Stance today<select name="stance">${listOptions(META.stances, s.stance, cap)}</select></label>
      <label class="field">Owner<select name="owner_id">${memberOptions(s.owner_id)}</select></label>
      <label class="field">Type<select name="kind">${listOptions(['organisation', 'individual'], s.kind, cap)}</select></label>
      <label class="field">Assets (USD bn) <small>investors and insurers</small><input name="aum_bn" type="number" min="0" step="any" value="${s.aum_bn ?? ''}"></label>
      <label class="field">Website<input name="website" type="url" value="${s.website ?? ''}"></label>
      ${existing ? raw(html`<label class="field full">Our ask<textarea name="ask">${s.ask ?? ''}</textarea></label>`) : ''}
      <label class="field full">Notes<textarea name="notes">${s.notes ?? ''}</textarea></label>
    </div>${raw(modalFoot(existing ? 'Save' : 'Add'))}`,
  async (data) => {
    if (existing) {
      await api(`/api/stakeholders/${existing.id}`, { method: 'PATCH', body: data });
      toast('Saved');
      router();
    } else {
      const created = await api('/api/stakeholders', { method: 'POST', body: { ...data, changed_by: actingAs() } });
      toast('Stakeholder added');
      location.hash = `#/stakeholders/${created.id}`;
    }
  });
}

// ----- stakeholder detail -----
async function stakeholderDetail(_, id) {
  const [s, projectItems] = await Promise.all([api(`/api/stakeholders/${id}`), api(`/api/board-items?stakeholder_id=${id}`)]);
  const currentIdx = META.stages.indexOf(s.stage);

  view.innerHTML = html`
    <div class="detail-head">
      <div>
        <div class="eyebrow"><a href="#/stakeholders">Stakeholders</a> / <a href="#/pipeline?workstream=${s.workstream}">${s.workstream_label}</a> / ${s.segment_label}</div>
        <h1>${s.name}</h1>
        <div class="meta-line">${stageChip(s.stage)} ${bandChip(s.engagement)} <span class="chip">${cap(s.stance)}</span> ${dots(s.influence)}
          ${s.jurisdiction ? raw(html`<a class="chip ink" href="#/jurisdictions/${s.jurisdiction.id}">${s.jurisdiction.name}</a>`) : ''}
          ${s.aum_bn ? raw(html`<span class="chip brass">${bn(s.aum_bn)} assets</span>`) : ''}
          <span class="muted">${s.owner ? `Owned by ${s.owner.name}` : 'No owner'}</span></div>
      </div>
      <div class="actions"><button class="btn" id="log">Log engagement</button><button class="btn ghost" id="edit">Edit</button><button class="btn ghost" id="del">Delete</button></div>
    </div>

    <nav class="stepper" aria-label="Campaign stage">
      ${join(META.stages, (st, i) => html`<button class="step ${i < currentIdx ? 'done' : ''} ${st === s.stage ? 'current' : ''}" data-stage="${st}"><small>Stage ${i + 1}</small><span>${META.stage_labels[st]}</span></button>`)}
      <button class="step decline ${s.stage === 'declined' ? 'current' : ''}" data-stage="declined"><small>Closed</small><span>Declined</span></button>
    </nav>

    <section class="grid g-main">
      <div class="grid" style="align-content:start">
        <div class="card"><div class="card-head"><h2>Our ask</h2></div><p class="ask">${s.ask ?? META.segments[s.segment].ask}</p>
          <p class="muted" style="margin:14px 0 0;font-size:12.5px">Counts as acted when: ${s.acted_definition}.</p></div>
        <div class="card">
          <div class="card-head"><div><h2>Engagement</h2><p>${s.activities.length} logged</p></div></div>
          ${s.activities.length ? raw(`<ul class="timeline">${s.activities.map((a) => html`<li>
            <time>${fmtDate(a.occurred_at)}</time>
            <div><div class="what"><b>${META.channels[a.channel]}</b><span class="chip ${a.outcome === 'agreed' ? 'stage' : a.outcome === 'declined' || a.outcome === 'objection' ? 'harm' : ''}">${META.outcomes[a.outcome].label}</span>
              ${a.direction === 'inbound' ? raw('<span class="chip brass">Inbound</span>') : ''}
              <span class="muted">${[a.member_name, a.contact_name ? `with ${a.contact_name}` : ''].filter(Boolean).join(' ')}</span></div>
              ${a.summary ? raw(html`<p>${a.summary}</p>`) : ''}${a.meeting_id ? raw(html`<p><a href="#/meetings/${a.meeting_id}">Meeting notes</a></p>`) : ''}</div></li>`).join('')}</ul>`) : raw('<p class="empty">No engagement logged yet. Start the conversation.</p>')}
        </div>
        <div class="card">
          <div class="card-head"><h2>Stage history</h2></div>
          <ul class="timeline">${join(s.history, (h) => html`<li><time>${fmtDate(h.changed_at)}</time><div><div class="what">${h.from_stage ? raw(`${stageChip(h.from_stage)} <span class="muted">to</span>`) : ''} ${stageChip(h.to_stage)}<span class="muted">${h.changed_by_name ?? ''}</span></div>${h.note ? raw(html`<p>${h.note}</p>`) : ''}</div></li>`)}</ul>
        </div>
      </div>

      <div class="grid" style="align-content:start">
        <div class="card ${s.stage === 'acted' ? 'acted-card' : ''}"><div class="card-head"><h2>What they did</h2></div>
          ${s.stage === 'acted' ? raw(html`<dl class="facts">
            <dt>Action</dt><dd>${META.action_types[s.action_type] ?? ''}</dd>
            <dt>Date</dt><dd>${fmtDate(s.action_date)}</dd>
            <dt>Summary</dt><dd>${s.action_summary ?? ''}</dd>
            ${s.harm_area ? raw(html`<dt>Harm</dt><dd>${s.harm_area}</dd>`) : ''}
            ${s.amount != null ? raw(html`<dt>Amount</dt><dd class="num">${gbp.format(s.amount)}</dd>`) : ''}
            <dt>Evidence</dt><dd><a href="${s.evidence_url}" target="_blank" rel="noopener noreferrer">Open source</a></dd>
            <dt>Checked by</dt><dd>${s.verifier ? `${s.verifier.name}, ${fmtDate(s.verified_at)}` : ''}</dd></dl>`)
            : raw(html`<p class="muted" style="margin:0">Not yet. Move to Acted when there is public evidence that they ${s.acted_definition.charAt(0).toLowerCase() + s.acted_definition.slice(1)}.</p>`)}</div>
        <div class="card">
          <div class="card-head"><h2>People</h2><button class="btn ghost small" id="add-contact">Add</button></div>
          ${s.contacts.length ? join(s.contacts, (c) => html`<div class="contact"><div><div class="cell-title">${c.name} ${c.decision_maker ? raw('<span class="chip brass">Decision maker</span>') : ''} ${c.opted_out ? raw('<span class="chip harm">Opted out</span>') : ''}</div>
            <div class="cell-sub">${[c.role, c.email, c.phone].filter(Boolean).join(' / ')}</div></div><button class="btn ghost small" data-contact="${c.id}">Edit</button></div>`) : raw('<p class="empty">No people recorded.</p>')}
        </div>
        <div class="card">
          <div class="card-head"><h2>Meetings</h2><a class="btn ghost small" href="#/meetings/record">Record</a></div>
          ${s.meetings.length ? html`<ul class="list-plain">${join(s.meetings, (g) => html`<li><span><a href="#/meetings/${g.id}">${g.title}</a><div class="cell-sub">${fmtDate(g.occurred_at)}, ${g.source}${g.logged ? ', logged' : g.status === 'new' ? ', to review' : ''}</div></span></li>`)}</ul>` : raw('<p class="empty">No meeting notes linked.</p>')}
        </div>
        <div class="card">
          <div class="card-head"><h2>Follow-ups</h2><button class="btn ghost small" id="add-task">Add</button></div>
          ${s.tasks.length ? raw(`<ul class="list-plain">${s.tasks.map((t) => taskRow(t)).join('')}</ul>`) : raw('<p class="empty">Nothing scheduled.</p>')}
        </div>
        ${projectItemsCard(projectItems)}
        <div class="card"><div class="card-head"><h2>Record</h2></div><dl class="facts">
          <dt>Type</dt><dd>${cap(s.kind)}</dd><dt>Jurisdiction</dt><dd>${s.jurisdiction?.name ?? 'Global'}</dd>
          <dt>Website</dt><dd>${s.website ? raw(html`<a href="${s.website}" target="_blank" rel="noopener noreferrer">${s.website}</a>`) : ''}</dd>
          <dt>Added</dt><dd>${fmtDate(s.created_at)}</dd><dt>Notes</dt><dd style="white-space:pre-wrap">${s.notes ?? ''}</dd></dl></div>
      </div>
    </section>`;

  $('#edit').onclick = () => stakeholderForm(s);
  $('#log').onclick = () => logForm(s);
  $('#add-contact').onclick = () => contactForm(s);
  $('#add-task').onclick = () => taskForm(s);
  $('#add-project-item').onclick = () => addToBoard({ name: s.name, stakeholder_id: s.id, owner_id: s.owner_id }, s.name, () => stakeholderDetail(null, s.id));
  $('#del').onclick = async () => {
    if (!confirm(`Delete ${s.name} and all of its history? This cannot be undone.`)) return;
    await api(`/api/stakeholders/${s.id}`, { method: 'DELETE' });
    toast('Deleted');
    location.hash = '#/stakeholders';
  };
  view.querySelectorAll('[data-contact]').forEach((b) => { b.onclick = () => contactForm(s, s.contacts.find((c) => c.id === Number(b.dataset.contact))); });
  view.querySelectorAll('.step').forEach((b) => { b.onclick = () => { if (b.dataset.stage !== s.stage) stageForm(s, b.dataset.stage); }; });
  bindTaskChecks();
}

function stageForm(s, to) {
  let gate = '';
  if (to === 'acted') {
    const proof = s.workstream === 'proof';
    gate = html`<div class="gate">Acted means: ${s.acted_definition}. The evidence base is only as strong as its weakest claim, so link the public source and have someone other than the owner check it.</div>
      <div class="form-grid">
        <label class="field">What they did<select name="action_type" required>${optionsFrom(META.action_types, proof ? 'provision' : 'public_statement')}</select></label>
        <label class="field">When<input name="action_date" type="date" value="${today()}"></label>
        <label class="field full">Summary<textarea name="action_summary" required placeholder="What exactly did they say or do, in one or two sentences"></textarea></label>
        <label class="field full">Evidence link<input name="evidence_url" type="url" required placeholder="Annual report note, letter, statement or minutes"></label>
        ${proof ? raw(html`<label class="field">Harm addressed<input name="harm_area" required placeholder="For example: river pollution"></label>
        <label class="field">Amount (GBP) <small>if stated</small><input name="amount" type="number" min="0" step="1"></label>`) : ''}
        ${SESSION.user ? raw(html`<div class="field">Checked by<span class="signed-who">You, ${SESSION.user.name}. You cannot check a stakeholder you own.</span></div>`) : raw(html`<label class="field">Checked by<select name="verified_by" required>${memberOptions(null, 'Choose')}</select></label>`)}
      </div>`;
  } else if (to === 'declined') {
    gate = html`<label class="field">Why did they decline or oppose?<textarea name="decline_reason" required></textarea></label>`;
  }
  openModal(html`<h2>Move to ${META.stage_labels[to]}</h2>${raw(gate)}
    <label class="field">Note <small>optional</small><input name="note"></label>${raw(modalFoot('Move'))}`,
  async (data) => {
    await api(`/api/stakeholders/${s.id}/stage`, { method: 'POST', body: { ...data, to_stage: to, changed_by: actingAs() } });
    toast(`Moved to ${META.stage_labels[to]}`);
    router();
  });
}

function logForm(s) {
  const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  openModal(html`<h2>Log engagement</h2><p class="muted" style="margin:-10px 0 0">${s.name}</p>
    <div class="form-grid">
      <label class="field">Channel<select name="channel">${optionsFrom(META.channels, 'meeting')}</select></label>
      <label class="field">Outcome<select name="outcome">${optionsFrom(META.outcomes, 'spoke', (v) => v.label)}</select></label>
      <label class="field">With<select name="contact_id"><option value="">Organisation generally</option>${join(s.contacts, (c) => html`<option value="${c.id}">${c.name}${c.opted_out ? ' (opted out)' : ''}</option>`)}</select></label>
      <label class="field">Direction<select name="direction"><option value="outbound">We reached out</option><option value="inbound">They came to us</option></select></label>
      <label class="field">When<input name="occurred_at" type="datetime-local" value="${now}" required></label>
      ${whoField('team_member_id', 'Logged by')}
      <label class="field full">What happened<textarea name="summary" placeholder="What did they say, what moved, what is the objection?"></textarea></label>
      <label class="field">Next action <small>creates a follow-up</small><input name="next_action"></label>
      <label class="field">Due<input name="next_action_due" type="date"></label>
    </div>${raw(modalFoot('Log it'))}`,
  async (data) => {
    data.occurred_at = new Date(data.occurred_at).toISOString();
    const out = await api('/api/activities', { method: 'POST', body: { ...data, stakeholder_id: s.id } });
    toast(out.stage_moved_to ? `Logged. Moved to ${META.stage_labels[out.stage_moved_to]}.` : 'Logged');
    router();
  });
}

function contactForm(s, c) {
  openModal(html`<h2>${c ? 'Edit person' : 'Add person'}</h2>
    <div class="form-grid">
      <label class="field">Name<input name="name" required value="${c?.name ?? ''}"></label>
      <label class="field">Role<input name="role" value="${c?.role ?? ''}"></label>
      <label class="field">Email<input name="email" type="email" value="${c?.email ?? ''}"></label>
      <label class="field">Phone<input name="phone" value="${c?.phone ?? ''}"></label>
      <label class="check"><input type="checkbox" name="decision_maker" ${c?.decision_maker ? 'checked' : ''}> Decision maker</label>
      <label class="check"><input type="checkbox" name="opted_out" ${c?.opted_out ? 'checked' : ''}> Opted out of campaign mail</label>
      <label class="field full">Notes<textarea name="notes">${c?.notes ?? ''}</textarea></label>
    </div>${raw(modalFoot('Save'))}`,
  async (data) => {
    if (c) await api(`/api/contacts/${c.id}`, { method: 'PATCH', body: data });
    else await api(`/api/stakeholders/${s.id}/contacts`, { method: 'POST', body: data });
    toast('Saved');
    router();
  });
}

// ----- tasks -----
const taskRow = (t) => {
  const overdue = !t.done && t.due_date && t.due_date < today();
  return html`<li><label class="check" style="flex:1"><input type="checkbox" data-task="${t.id}" ${t.done ? 'checked' : ''}>
    <span><span style="${t.done ? 'text-decoration:line-through;color:var(--muted)' : ''}">${t.title}</span>
    <span class="cell-sub" style="display:block">${[t.stakeholder_name, t.assigned_name].filter(Boolean).join(', ')}${t.board_item_id ? raw(` <a class="chip" href="#/projects/${t.board_id}?item=${t.board_item_id}">On ${esc(t.board_name)}</a>`) : ''}</span></span></label>
    <span class="${overdue ? 'overdue' : 'muted'}">${t.due_date ? fmtShort(t.due_date) : ''}</span></li>`;
};

function bindTaskChecks() {
  view.querySelectorAll('[data-task]').forEach((c) => {
    c.onchange = async () => {
      try { await api(`/api/tasks/${c.dataset.task}`, { method: 'PATCH', body: { done: c.checked } }); toast(c.checked ? 'Done' : 'Reopened'); router(); }
      catch (e) { toast(e.message, true); }
    };
  });
}

function taskForm(s) {
  openModal(html`<h2>New follow-up</h2>
    <div class="form-grid">
      <label class="field full">What needs doing<input name="title" required></label>
      <label class="field">Owner<select name="assigned_to">${memberOptions(actingAs())}</select></label>
      <label class="field">Due<input name="due_date" type="date"></label>
    </div>${raw(modalFoot('Add'))}`,
  async (data) => {
    await api('/api/tasks', { method: 'POST', body: { ...data, stakeholder_id: s?.id, created_by: actingAs() } });
    toast('Follow-up added');
    router();
  });
}

async function tasks(params) {
  const status = params.get('status') ?? 'open';
  const who = params.get('assigned_to') ?? '';
  const list = await api(`/api/tasks?status=${status}${who ? `&assigned_to=${who}` : ''}`);
  view.innerHTML = html`
    ${raw(pageHead('Follow-ups', 'What we said we would do', 'Every promise made in a conversation. Overdue items damage trust with the people we are trying to persuade.', '<button class="btn" id="new-task">New follow-up</button>'))}
    <form class="filters" id="filters">
      <select name="status">${listOptions(['open', 'overdue', 'done', 'all'], status, cap)}</select>
      <select name="assigned_to">${memberOptions(who, 'Everyone')}</select>
    </form>
    <div class="card">${list.length ? raw(`<ul class="list-plain">${list.map(taskRow).join('')}</ul>`) : raw('<p class="empty">Nothing here.</p>')}</div>`;
  $('#filters').onchange = () => { const p = new URLSearchParams(Object.entries(formData($('#filters'))).filter(([, v]) => v)); location.hash = `#/tasks?${p}`; };
  $('#new-task').onclick = () => taskForm();
  bindTaskChecks();
}

// ----- pending messages -----
// Every drafted outbound message in one queue. The text lives in docs/drafts and is loaded at deploy;
// edits made here are kept. Marking a message sent logs the engagement and drafts the next follow-up.
const msgChip = (o) => {
  const cls = { draft: '', ready: 'brass', sending: 'harm', sent: 'stage acted', cancelled: 'declined' }[o.status];
  return html`<span class="chip ${cls}">${o.status_label}</span>${o.due ? raw(' <span class="chip harm">Due</span>') : ''}`;
};
const OUTREACH_TABS = [['due', 'Due now'], ['upcoming', 'Upcoming'], ['sent', 'Sent'], ['cancelled', 'Cancelled'], ['all', 'All']];

async function outreachView(params) {
  const tab = OUTREACH_TABS.some(([k]) => k === params.get('show')) ? params.get('show') : 'due';
  const { rows, summary, today: day } = await api('/api/outreach');
  const pick = {
    due: (r) => r.due, upcoming: (r) => ['draft', 'ready'].includes(r.status) && !r.due,
    sent: (r) => ['sent', 'sending'].includes(r.status), cancelled: (r) => r.status === 'cancelled', all: () => true,
  }[tab];
  const list = rows.filter(pick);
  if (tab === 'sent') list.sort((a, b) => (b.sent_at ?? '').localeCompare(a.sent_at ?? ''));
  const groups = new Map();
  for (const r of list) {
    const key = tab === 'sent' ? fmtMonth(r.sent_at) : r.send_from ? `${fmtDate(r.send_from)}${r.wave ? `, ${r.wave}` : ''}` : 'No send date';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  view.innerHTML = html`
    ${raw(pageHead('Pending messages', 'Everything drafted and waiting to go', 'Each message is the draft in docs/drafts, loaded into the CRM. Fill the bracketed fields and the address, mark it ready, then send it from here through your own mailbox (or send it elsewhere and mark it sent). Either way the engagement is logged, the stakeholder moves to contacted and the next follow-up is drafted.', '<button class="btn" id="new-msg">New message</button>'))}
    <section class="kpis" style="grid-template-columns:repeat(5,minmax(0,1fr))">
      <div class="kpi ${summary.due ? 'harm' : ''}"><div class="label">Due now</div><div class="value">${summary.due}</div><div class="sub">Send date on or before ${fmtShort(day)}</div></div>
      <div class="kpi"><div class="label">Next 14 days</div><div class="value">${summary.next_14_days}</div><div class="sub">Not yet due</div></div>
      <div class="kpi accent"><div class="label">Ready to send</div><div class="value">${summary.ready}</div><div class="sub">Fields filled and checked</div></div>
      <div class="kpi"><div class="label">Pending</div><div class="value">${summary.pending}</div><div class="sub">${summary.with_placeholders} still have bracketed fields</div></div>
      <div class="kpi ${summary.replies_new ? 'accent' : ''}"><div class="label">Sent</div><div class="value">${summary.sent}</div><div class="sub"><a href="#/inbox">${summary.replies_new} ${summary.replies_new === 1 ? 'reply' : 'replies'} to read</a></div></div>
    </section>
    <nav class="tabs">${join(OUTREACH_TABS, ([k, l]) => html`<a class="${k === tab ? 'active' : ''}" href="#/outreach?show=${k}">${l}</a>`)}</nav>
    ${groups.size ? join([...groups], ([g, items]) => html`<div class="card" style="margin-bottom:16px"><div class="card-head"><h2>${g}</h2><span class="num muted">${items.length}</span></div>
      <div class="table-wrap"><table><thead><tr><th>To</th><th>Subject</th><th>Type</th><th>Channel</th><th>Status</th><th>Fields to fill</th></tr></thead>
      <tbody>${join(items, (r) => html`<tr class="link" data-href="#/outreach/${r.id}">
        <td><div class="cell-title">${r.recipient}</div><div class="cell-sub">${r.stakeholder_name ?? r.organisation ?? ''}${r.tier ? `, tier ${r.tier}` : ''}</div></td>
        <td style="max-width:360px">${r.subject}</td><td>${r.kind_label}</td><td>${cap(r.channel)}</td><td>${msgChip(r)}</td>
        <td class="num ${r.placeholders.length ? '' : 'muted'}">${r.status === 'sent' ? fmtDate(r.sent_at) : r.placeholders.length || 'None'}</td></tr>`)}</tbody></table></div></div>`)
      : raw(`<div class="card"><p class="empty">${tab === 'due' ? 'Nothing due today. See Upcoming for what is next.' : 'Nothing here.'}</p></div>`)}`;
  $('#new-msg').onclick = () => outreachForm();
  view.insertAdjacentHTML('beforeend', documentsCard(await api('/api/documents')).__html);
  bindDocuments();
}

function outreachForm() {
  openModal(html`<h2>New message</h2>
    <div class="form-grid">
      <label class="field">Recipient<input name="recipient" required></label>
      <label class="field">Organisation<input name="organisation"></label>
      <label class="field">Stakeholder id <small>from the stakeholder record's address</small><input name="stakeholder_id" type="number" min="1"></label>
      <label class="field">Channel<select name="channel">${listOptions(META.message_channels, 'email', cap)}</select></label>
      <label class="field">Type<select name="kind">${optionsFrom(META.message_kinds, 'note')}</select></label>
      <label class="field">Send from<input name="send_from" type="date"></label>
      <label class="field full">Subject<input name="subject" required></label>
      <label class="field full">Body<textarea name="body" required rows="10"></textarea></label>
    </div>${raw(modalFoot('Save draft'))}`,
  async (data) => {
    const m = await api('/api/outreach', { method: 'POST', body: data });
    toast('Draft saved');
    location.hash = `#/outreach/${m.id}`;
  });
}

async function outreachDetail(_, id) {
  const [o, docs, projectItems] = await Promise.all([api(`/api/outreach/${id}`), api('/api/documents'), api(`/api/board-items?outreach_id=${id}`)]);
  const open = ['draft', 'ready'].includes(o.status);
  const text = `Subject: ${o.subject}\n\n${o.body}`;
  const canApp = o.mail.enabled && o.channel === 'email';
  const ro = open ? '' : 'readonly';
  view.innerHTML = html`
    ${raw(pageHead(`${o.kind_label}${o.tier ? `, tier ${o.tier}` : ''}${o.wave && o.wave !== `Tier ${o.tier}` ? `, ${o.wave}` : ''}`, o.recipient,
      `${o.organisation ?? ''}${o.send_from ? `. Send from ${fmtDate(o.send_from)}` : ''}. ${cap(o.channel)}.`,
      `<a class="btn ghost" href="#/outreach">All messages</a><button class="btn ghost" id="copy">Copy text</button>`))}
    <section class="grid g-main">
      <div class="card">
        <div class="card-head"><div><h2>${o.subject}</h2><p>${msgChip(o)} ${o.edited ? raw('<span class="chip">Edited here</span>') : ''} ${o.sent_via === 'app' ? raw(`<span class="chip">Sent from the app, ${esc(o.mailbox)}</span>`) : ''}</p></div></div>
        ${o.placeholders.length && open ? html`<p class="notice harm">Fill before sending: ${o.placeholders.join(', ')}</p>` : ''}
        ${o.send_error && open ? html`<p class="notice harm">Last attempt failed: ${o.send_error}</p>` : ''}
        ${o.status === 'sending' ? html`<p class="notice harm">This message was handed to Microsoft 365 but the CRM did not finish recording it. Check your Sent Items. If it went, use Mark sent below; nothing was logged yet.</p>` : ''}
        ${o.in_reply_to ? html`<div class="quote"><div class="cell-sub">Replying to ${o.in_reply_to.from_name ?? o.in_reply_to.from_email}, ${fmtDate(o.in_reply_to.received_at)}</div><pre>${o.in_reply_to.body}</pre></div>` : ''}
        <form id="msg-form" class="form-grid">
          <label class="field">To <small>email address</small><input name="to_email" value="${o.to_email ?? ''}" ${ro} placeholder="name@fund.com"></label>
          <label class="field">Cc<input name="cc_email" value="${o.cc_email ?? ''}" ${ro}></label>
          <label class="field full">Subject<input name="subject" value="${o.subject}" ${ro}></label>
          <label class="field full">Body<textarea name="body" rows="22" ${ro} style="font-family:inherit;line-height:1.5">${o.body}</textarea></label>
          <fieldset class="field full attach"><legend>Attachments</legend>
            ${docs.length ? join(docs, (d) => html`<label class="check"><input type="checkbox" name="att" value="${d.id}" ${o.attachment_ids.includes(d.id) ? 'checked' : ''} ${open ? '' : 'disabled'}> ${d.name} <span class="muted">${Math.max(1, Math.round(d.size / 1024))} KB</span></label>`)
              : raw('<span class="muted">No files in the library yet. An admin adds them on the Pending messages screen.</span>')}
          </fieldset>
          <label class="field">Recipient name<input name="recipient" value="${o.recipient}" ${ro}></label>
          <label class="field">Send from<input name="send_from" type="date" value="${o.send_from ?? ''}" ${ro}></label>
          <label class="field full">Notes<textarea name="notes" rows="3">${o.notes ?? ''}</textarea></label>
          <div class="field full actions" style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn" value="save">Save</button>
            ${open && o.status === 'draft' ? raw('<button class="btn ghost" value="ready">Save and mark ready</button>') : ''}
            ${open && o.status === 'ready' ? raw('<button class="btn ghost" value="draft">Back to draft</button>') : ''}
            ${open ? raw('<button class="btn ghost" value="cancelled">Cancel message</button>') : ''}
            ${o.status === 'cancelled' ? raw('<button class="btn ghost" value="draft">Reopen as draft</button>') : ''}
          </div>
        </form>
      </div>
      <div class="grid" style="align-content:start">
        ${projectItemsCard(projectItems)}
        ${open && canApp ? html`<div class="card"><div class="card-head"><h2>Send from the app</h2></div>
          <p class="muted">Goes from your own Microsoft 365 mailbox${SESSION.user ? `, ${SESSION.user.email}` : ''}, and appears in your Sent Items. ${o.parent_id && o.subject.startsWith('Re: ') ? 'Sent as a reply on the original thread. ' : ''}Then it is logged, the stakeholder moves to contacted and the next follow-up is drafted.</p>
          ${o.status !== 'ready' ? raw('<p class="cell-sub">Mark it ready first: sending needs that second read.</p>') : ''}
          <button class="btn" id="send-now" ${o.status === 'ready' ? '' : 'disabled'}>Send now</button></div>` : ''}
        ${open && !o.mail.enabled && o.channel === 'email' ? raw('<div class="card"><p class="cell-sub">Sending from the app is not switched on yet. Send from your mailbox and use Mark sent.</p></div>') : ''}
        ${open || o.status === 'sending' ? html`<div class="card"><div class="card-head"><h2>${canApp ? 'Sent elsewhere?' : 'Mark sent'}</h2></div>
          <p class="muted">For a letter, LinkedIn, or an email you sent from your mailbox. This logs the engagement against ${o.stakeholder_name ?? 'the stakeholder'} and moves them to contacted${['note', 'advice', 'follow_up'].includes(o.kind) ? ', and drafts the next follow-up' : ''}. It is refused while bracketed fields remain.</p>
          <form id="send-form" class="form-grid"><label class="field">Sent on<input name="sent_on" type="date" value="${today()}" max="${today()}"></label>
          <div class="field" style="align-self:end"><button class="btn ghost">Mark sent</button></div></form></div>` : ''}
        <div class="card"><div class="card-head"><h2>Record</h2></div><ul class="list-plain">
          <li><span>Stakeholder</span>${o.stakeholder_id ? html`<a href="#/stakeholders/${o.stakeholder_id}">${o.stakeholder_name}</a>` : raw('<span class="muted">Not linked</span>')}</li>
          ${o.source ? html`<li><span>Source draft</span><span class="cell-sub">${o.source}</span></li>` : ''}
          ${o.sent_at ? html`<li><span>Sent</span><span>${fmtDate(o.sent_at)}${o.sent_by_name ? `, ${o.sent_by_name}` : ''}</span></li>` : ''}
          ${o.follow_up?.length ? html`<li style="display:block"><div class="cell-title">Lines kept for the follow-ups</div>${join(o.follow_up, (l, i) => html`<p class="cell-sub">${i + 1}. ${l}</p>`)}</li>` : ''}
        </ul></div>
        ${o.replies.length ? html`<div class="card"><div class="card-head"><h2>Replies</h2></div><ul class="list-plain">${join(o.replies, (r) => html`<li><a href="#/inbox/${r.id}">${r.from_name ?? r.from_email}</a><span class="cell-sub">${r.auto_reply ? 'Automatic, ' : ''}${fmtDate(r.received_at)}</span></li>`)}</ul></div>` : ''}
        ${o.thread.length > 1 ? html`<div class="card"><div class="card-head"><h2>Thread</h2></div><ul class="list-plain">${join(o.thread.filter((t) => t.id !== o.id), (t) => html`<li><a href="#/outreach/${t.id}">${t.subject}</a>${msgChip(t)}</li>`)}</ul></div>` : ''}
      </div>
    </section>`;
  $('#copy').onclick = async () => {
    try { await navigator.clipboard.writeText(text); toast('Copied. Paste into your mailbox.'); } catch { toast('Copy failed: select the text by hand', true); }
  };
  const fields = () => {
    const f = $('#msg-form');
    const data = formData(f);
    delete data.att;
    data.attachment_ids = [...f.querySelectorAll('input[name=att]:checked')].map((c) => Number(c.value));
    if (!open) { for (const k of ['subject', 'body', 'recipient', 'send_from', 'to_email', 'cc_email', 'attachment_ids']) delete data[k]; }
    return data;
  };
  $('#add-project-item').onclick = () => addToBoard({ name: o.subject, outreach_id: o.id, stakeholder_id: o.stakeholder_id }, o.subject, () => outreachDetail(null, o.id));
  $('#msg-form').onsubmit = async (e) => {
    e.preventDefault();
    const data = fields();
    const v = e.submitter?.value;
    if (v && v !== 'save') data.status = v;
    try { await api(`/api/outreach/${o.id}`, { method: 'PATCH', body: data }); toast('Saved'); router(); } catch (err) { toast(err.message, true); }
  };
  const sn = $('#send-now');
  if (sn) sn.onclick = async () => {
    const att = docs.filter((d) => o.attachment_ids.includes(d.id)).map((d) => d.name);
    if (!confirm(`Send now?\n\nTo: ${o.to_email ?? '(no address)'}${o.cc_email ? `\nCc: ${o.cc_email}` : ''}\nSubject: ${o.subject}\nAttachments: ${att.join(', ') || 'none'}\n\nIt goes from your own mailbox and cannot be recalled.`)) return;
    sn.disabled = true; sn.textContent = 'Sending...';
    try {
      const r = await api(`/api/outreach/${o.id}/send-now`, { method: 'POST', body: { team_member_id: actingAs() } });
      toast(r.follow_up ? `Sent. Follow-up drafted for ${fmtDate(r.follow_up.send_from)}.` : 'Sent and logged.');
      location.hash = r.follow_up ? `#/outreach/${r.follow_up.id}` : '#/outreach?show=sent';
    } catch (err) { toast(err.message, true); router(); }
  };
  const sf = $('#send-form');
  if (sf) sf.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await api(`/api/outreach/${o.id}/send`, { method: 'POST', body: { ...formData(sf), team_member_id: actingAs() } });
      toast(r.follow_up ? `Logged. Follow-up drafted for ${fmtDate(r.follow_up.send_from)}.` : 'Logged as sent.');
      location.hash = r.follow_up ? `#/outreach/${r.follow_up.id}` : '#/outreach?show=sent';
    } catch (err) { toast(err.message, true); }
  };
}

// ----- replies -----
// Campaign mail that came back into team mailboxes. Read it, say what it means, answer from here.
const INBOX_TABS = [['new', 'To read'], ['reviewed', 'Read'], ['auto', 'Automatic replies'], ['all', 'All']];
const REVIEW_OUTCOMES = ['interested', 'agreed', 'spoke', 'objection', 'declined'];

async function inboxView(params) {
  const show = INBOX_TABS.some(([k]) => k === params.get('show')) ? params.get('show') : 'new';
  const d = await api(`/api/inbox?show=${show}`);
  const boxes = d.mail.mailboxes;
  view.innerHTML = html`
    ${raw(pageHead('Replies', 'What came back', 'Replies to campaign mail, picked up from team mailboxes. Only campaign threads and known campaign addresses are kept; nothing else in a mailbox is stored. A reply stops that fund\'s follow-ups the same day. Read each one and record what it means.',
      d.mail.enabled ? '<button class="btn" id="check">Check for replies</button>' : ''))}
    ${d.mail.enabled ? '' : raw('<div class="card"><p class="notice harm">Reading replies is not switched on yet. It needs the Microsoft 365 connection (see docs/mail-setup.md). Until then, log replies from the stakeholder record.</p></div>')}
    <section class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">
      <div class="kpi ${d.counts.new ? 'accent' : ''}"><div class="label">To read</div><div class="value">${d.counts.new}</div><div class="sub">Real replies not yet read</div></div>
      <div class="kpi"><div class="label">Read</div><div class="value">${d.counts.reviewed}</div><div class="sub">Outcome recorded</div></div>
      <div class="kpi"><div class="label">Automatic replies</div><div class="value">${d.counts.auto}</div><div class="sub">Out of office: follow-ups carry on</div></div>
    </section>
    <nav class="tabs">${join(INBOX_TABS, ([k, l]) => html`<a class="${k === show ? 'active' : ''}" href="#/inbox?show=${k}">${l}</a>`)}</nav>
    <div class="card"><div class="table-wrap"><table><thead><tr><th>Received</th><th>From</th><th>Subject</th><th>Stakeholder</th><th>Outcome</th></tr></thead>
      <tbody>${d.rows.length ? join(d.rows, (r) => html`<tr class="link" data-href="#/inbox/${r.id}">
        <td class="num muted" style="white-space:nowrap">${fmtDate(r.received_at)}</td>
        <td><div class="cell-title">${r.from_name ?? r.from_email}</div><div class="cell-sub">${r.from_email}</div></td>
        <td style="max-width:360px">${r.subject}${r.auto_reply ? raw(' <span class="chip">Automatic</span>') : ''}</td>
        <td>${r.stakeholder_name ?? ''}</td><td>${r.status === 'reviewed' && r.outcome ? META.outcomes[r.outcome]?.label : r.status === 'new' ? raw('<span class="chip brass">To read</span>') : ''}</td></tr>`)
        : raw('<tr><td colspan="5" class="empty">Nothing here.</td></tr>')}</tbody></table></div>
      ${boxes.length ? html`<p class="reference">${join(boxes, (b) => html`${b.mailbox}: ${b.last_error ? `problem, ${b.last_error}` : b.last_checked_at ? `checked ${ago(b.last_checked_at)}` : 'not yet checked'}. `)}${d.mail.instant ? 'New replies arrive within a minute.' : 'Checked daily and whenever you press Check for replies.'}</p>` : ''}</div>`;
  const c = $('#check');
  if (c) c.onclick = async () => {
    c.disabled = true; c.textContent = 'Checking...';
    try {
      const r = await api('/api/inbox/check', { method: 'POST' });
      const n = r.results.reduce((t, x) => t + (x.replies ?? 0), 0);
      const errs = r.results.filter((x) => x.error);
      toast(errs.length ? `${n} new. ${errs.length} mailbox could not be read: ${errs[0].error}` : `${n} new ${n === 1 ? 'reply' : 'replies'}`, Boolean(errs.length));
      router();
    } catch (err) { toast(err.message, true); c.disabled = false; c.textContent = 'Check for replies'; }
  };
}

async function inboxDetail(_, id) {
  const r = await api(`/api/inbox/${id}`);
  view.innerHTML = html`
    ${raw(pageHead(r.auto_reply ? 'Automatic reply' : 'Reply', r.subject || '(no subject)', `From ${r.from_name ?? ''} <${r.from_email}>, ${fmtDate(r.received_at)}. To ${r.mailbox}.`, '<a class="btn ghost" href="#/inbox">All replies</a>'))}
    <section class="grid g-main">
      <div class="card"><pre class="mail-body">${r.body}</pre></div>
      <div class="grid" style="align-content:start">
        ${!r.auto_reply ? html`<div class="card"><div class="card-head"><h2>What does it mean?</h2></div>
          <p class="muted">Recorded against ${r.stakeholder_name ?? 'the stakeholder'}. Interested moves them to engaged, agreed to committed. A decline is recorded here; move the stage from the stakeholder record with the reason.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">${join(REVIEW_OUTCOMES, (k) => html`<button class="btn ${r.outcome === k && r.status === 'reviewed' ? '' : 'ghost'}" data-outcome="${k}">${META.outcomes[k].label}</button>`)}</div></div>`
          : html`<div class="card"><p class="muted">An automatic reply does not stop the follow-ups. If it names a return date or a colleague, note it on the message and adjust the next send date.</p><button class="btn ghost" data-outcome="">Mark read</button></div>`}
        <div class="card"><div class="card-head"><h2>Answer</h2></div><p class="muted">Drafts a reply on the same thread, from the mailbox it came to.</p><button class="btn" id="reply">Draft a reply</button></div>
        <div class="card"><ul class="list-plain">
          ${r.stakeholder_id ? html`<li><span>Stakeholder</span><a href="#/stakeholders/${r.stakeholder_id}">${r.stakeholder_name}</a></li>` : ''}
          ${r.outreach_id ? html`<li><span>In reply to</span><a href="#/outreach/${r.outreach_id}">${r.thread_subject}</a></li>` : ''}
        </ul></div>
      </div>
    </section>`;
  view.querySelectorAll('[data-outcome]').forEach((b) => { b.onclick = async () => {
    try {
      const out = await api(`/api/inbox/${r.id}/review`, { method: 'POST', body: { outcome: b.dataset.outcome || null, team_member_id: actingAs() } });
      toast(out.stage_moved_to ? `Recorded. Moved to ${META.stage_labels[out.stage_moved_to]}.` : 'Recorded');
      router();
    } catch (err) { toast(err.message, true); }
  }; });
  $('#reply').onclick = async () => {
    try { const m = await api(`/api/inbox/${r.id}/reply`, { method: 'POST' }); location.hash = `#/outreach/${m.id}`; } catch (err) { toast(err.message, true); }
  };
}

// The attachments library: the signed request, the survey summary. Admins add and remove files.
function documentsCard(docs) {
  return html`<div class="card" style="margin-top:16px"><div class="card-head"><div><h2>Attachments library</h2><p>Files that can go with any message. PDF, Word, Excel, PowerPoint or image, 3 MB each.</p></div>
      ${SESSION.user?.is_admin || !SESSION.user ? raw('<label class="btn ghost" style="cursor:pointer">Add a file<input type="file" id="doc-file" hidden accept=".pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg"></label>') : ''}</div>
    ${docs.length ? html`<ul class="list-plain">${join(docs, (d) => html`<li><span>${d.name} <span class="cell-sub">${Math.max(1, Math.round(d.size / 1024))} KB, ${fmtDate(d.created_at)}</span></span>
      ${SESSION.user?.is_admin || !SESSION.user ? html`<button class="btn ghost small" data-doc-del="${d.id}">Remove</button>` : ''}</li>`)}</ul>` : raw('<p class="empty">No files yet. Add the request for signature and the survey summary before the first send: the notes say they are attached.</p>')}</div>`;
}
function bindDocuments() {
  const input = $('#doc-file');
  if (input) input.onchange = () => {
    const f = input.files[0];
    if (!f) return;
    if (f.size > 3 * 1024 * 1024) { toast('Files are limited to 3 MB each', true); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      const types = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
      const ext = f.name.split('.').pop().toLowerCase();
      try {
        await api('/api/documents', { method: 'POST', body: { name: f.name, content_type: types[ext] ?? f.type, data_b64: String(reader.result).split(',')[1] } });
        toast('File added'); router();
      } catch (err) { toast(err.message, true); }
    };
    reader.readAsDataURL(f);
  };
  view.querySelectorAll('[data-doc-del]').forEach((b) => { b.onclick = async () => {
    if (!confirm('Remove this file from the library?')) return;
    try { await api(`/api/documents/${b.dataset.docDel}`, { method: 'DELETE' }); toast('Removed'); router(); } catch (err) { toast(err.message, true); }
  }; });
}

// ----- pipeline -----
async function pipeline(params) {
  const wk = META.workstreams[params.get('workstream')] ? params.get('workstream') : 'investors';
  const ws = META.workstreams[wk];
  const rows = await api(`/api/stakeholders?workstream=${wk}`);
  const stages = [...META.stages, 'declined'];
  view.innerHTML = html`
    ${raw(pageHead('Pipeline', ws.label, `${ws.summary} Acted means: ${ws.acted.charAt(0).toLowerCase() + ws.acted.slice(1)}.`))}
    <nav class="tabs">${join(Object.entries(META.workstreams), ([k, w]) => html`<a class="${k === wk ? 'active' : ''}" href="#/pipeline?workstream=${k}">${w.label}</a>`)}</nav>
    <div class="board">${join(stages, (st) => {
      const items = rows.filter((r) => r.stage === st);
      const cls = st === 'acted' ? 'success' : st === 'declined' ? 'declined' : '';
      return html`<div class="column ${cls}"><div class="column-head"><h3>${META.stage_labels[st]}</h3><span class="num muted">${items.length}</span></div>
        ${join(items, (s) => html`<div class="tile" data-href="#/stakeholders/${s.id}">
          <div class="cell-title">${s.name}</div>
          <div class="row"><span class="cell-sub">${s.jurisdiction_name ?? s.segment_label}</span>${dots(s.influence)}</div>
          <div class="row">${bandChip(s.engagement)}<span class="cell-sub">${s.aum_bn ? bn(s.aum_bn) : s.owner_name ?? ''}</span></div></div>`)}</div>`;
    })}</div>`;
}

// ----- activity log -----
async function activityLog(params) {
  const filters = { member: params.get('member') ?? '', channel: params.get('channel') ?? '', workstream: params.get('workstream') ?? '' };
  const list = await api(`/api/activities?${new URLSearchParams(Object.entries(filters).filter(([, v]) => v))}&limit=200`);
  view.innerHTML = html`
    ${raw(pageHead('Engagement log', 'Every conversation, in one place', 'Log from the stakeholder record so stage, engagement score and follow-ups update together.'))}
    <form class="filters" id="filters">
      <select name="member">${memberOptions(filters.member, 'Whole team')}</select>
      <select name="channel"><option value="">All channels</option>${optionsFrom(META.channels, filters.channel)}</select>
      <select name="workstream"><option value="">All workstreams</option>${optionsFrom(META.workstreams, filters.workstream, (v) => v.label)}</select>
    </form>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>When</th><th>Stakeholder</th><th>Channel</th><th>Outcome</th><th>By</th><th>Summary</th></tr></thead>
      <tbody>${list.length ? join(list, (a) => html`<tr class="link" data-href="#/stakeholders/${a.stakeholder_id}">
        <td class="num muted" style="white-space:nowrap">${fmtDate(a.occurred_at)}</td>
        <td><div class="cell-title">${a.stakeholder_name}</div><div class="cell-sub">${segLabel(a.segment)}</div></td>
        <td>${META.channels[a.channel]}</td><td>${META.outcomes[a.outcome].label}</td><td>${a.member_name ?? ''}</td>
        <td class="muted" style="max-width:380px">${a.summary ?? ''}</td></tr>`) : raw('<tr><td colspan="6" class="empty">Nothing logged.</td></tr>')}</tbody>
    </table></div></div>`;
  $('#filters').onchange = () => { const p = new URLSearchParams(Object.entries(formData($('#filters'))).filter(([, v]) => v)); location.hash = `#/activity?${p}`; };
}

// ----- team -----
async function team() {
  const isAdmin = !SESSION.auth || SESSION.user?.is_admin;
  const [d, members, log] = await Promise.all([api('/api/dashboard'), api('/api/team'), isAdmin ? api('/api/team/events') : null]);
  const statusOf = (m) => (!m.active ? html`<span class="chip">Inactive</span>`
    : m.access_until ? html`<span class="chip brass">Guest until ${fmtDate(m.access_until)}</span>`
      : m.is_admin ? html`<span class="chip ink">Admin</span>` : html`<span class="chip stage">Member</span>`);
  view.innerHTML = html`
    ${raw(pageHead('Team', 'Looking after the people doing the work', 'Output against target alongside wellbeing and workload. A stretched team loses arguments it should win. Flags show where to step in.', `<a class="btn ghost" href="#/profile">My profile</a>${isAdmin ? '<button class="btn" id="add-member">Add team member</button>' : ''}`))}
    <section class="grid g-3">${join(d.team, (m) => html`<article class="card person" data-href="#/team/${m.id}">
      <div class="person-top"><div class="avatar">${initials(m.name)}</div><div><h3>${m.name}</h3><div class="cell-sub">${m.role ?? ''}</div></div></div>
      <div class="pulse">
        <div><b>${m.this_week}<small> / ${m.weekly_target}</small></b><small>Touches this week</small></div>
        <div><b>${m.wellbeing ?? '-'}</b><small>Wellbeing</small></div>
        <div><b>${m.workload ?? '-'}</b><small>Workload</small></div>
      </div>
      <div class="bar thin ${m.this_week >= m.weekly_target ? '' : 'brass'}"><span style="width:${Math.min(100, (m.this_week / Math.max(1, m.weekly_target)) * 100)}%"></span></div>
      <div class="cell-sub">${m.owned} owned, ${m.wins} won, ${m.open_tasks} open follow-ups. Last check-in ${m.last_checkin ? fmtDate(m.last_checkin) : 'never'}.</div>
      ${SESSION.auth ? raw(html`<div class="cell-sub">Last signed in ${m.last_sign_in_at ? seenAgo(m.last_sign_in_at).toLowerCase() : 'never'}${lastSeen(m) && seenAgo(lastSeen(m)) === 'Active now' ? '; active now' : ''}.</div>`) : ''}
      <div class="flags">${join(m.flags, (f) => html`<span class="chip harm">${f}</span>`)}</div></article>`)}</section>

    <section class="card" style="margin-top:24px">
      <div class="card-head"><div><h2>Access</h2><p>Who can get in, and when they last did. Someone who has not signed in for a month is not working the campaign through the CRM: find out why before their relationships go cold.</p></div></div>
      <div class="table-wrap"><table class="access-table"><thead><tr><th>Member</th><th>Status</th><th>Last signed in</th><th>Last active</th><th class="num">Sign-ins</th></tr></thead>
      <tbody>${join(members, (m) => html`<tr class="link" data-href="#/team/${m.id}">
        <td><div class="cell-title">${m.name}</div><div class="cell-sub">${m.role ?? ''}</div></td>
        <td>${statusOf(m)}</td>
        <td>${m.last_sign_in_at ? raw(html`<span title="${fmtDateTime(m.last_sign_in_at)}">${seenAgo(m.last_sign_in_at)}</span>`) : raw('<span class="muted">Never</span>')}</td>
        <td>${lastSeen(m) ? raw(html`<span title="${fmtDateTime(lastSeen(m))}">${seenAgo(lastSeen(m))}</span>`) : raw('<span class="muted">Never</span>')}</td>
        <td class="num">${m.sign_in_count ?? 0}</td></tr>`)}</tbody></table></div>
      ${SESSION.auth ? '' : raw('<p class="reference">Sign-in is off on this copy, so nobody signs in and these columns stay empty.</p>')}
    </section>

    ${log ? raw(html`<section class="card" style="margin-top:24px">
      <div class="card-head"><div><h2>Access log</h2><p>Sign-ins, refused sign-ins, password resets and changes, and every change to a membership or profile, with who made it. Admins only: it holds IP addresses and devices, which are blanked after 12 months.</p></div></div>
      ${eventTable(log, { member: true })}</section>`) : ''}`;
  $('#add-member')?.addEventListener('click', () => memberForm());
}

// The access log as a table. member: show whose record each line is on (the team-wide log).
function eventTable(events, { member = false } = {}) {
  if (!events.length) return html`<p class="empty">Nothing logged yet.</p>`;
  return html`<div class="table-wrap"><table class="events-table"><thead><tr><th>When</th>${member ? raw('<th>Member</th>') : ''}<th>What</th><th>By</th><th>Device</th><th>IP address</th></tr></thead>
    <tbody>${join(events, (e) => html`<tr>
      <td><span title="${fmtDateTime(e.created_at)}">${fmtDateTime(e.created_at)}</span></td>
      ${member ? raw(html`<td><a href="#/team/${e.team_member_id}">${e.member_name}</a></td>`) : ''}
      <td><div class="${e.event === 'sign_in_refused' ? 'cell-title harm-text' : 'cell-title'}">${e.label}</div>${e.detail ? raw(html`<div class="cell-sub">${e.detail}</div>`) : ''}</td>
      <td>${e.actor_name ?? raw(`<span class="muted">${['sign_in_refused', 'password_reset_requested'].includes(e.event) ? 'Not signed in' : 'System'}</span>`)}</td>
      <td>${e.device ?? ''}</td><td class="mono">${e.ip ?? ''}</td></tr>`)}</tbody></table></div>`;
}

function memberForm(m) {
  openModal(html`<h2>${m ? 'Edit team member' : 'Add team member'}</h2>
    <div class="form-grid">
      <label class="field">Name<input name="name" required value="${m?.name ?? ''}"></label>
      <label class="field">Email<input name="email" type="email" value="${m?.email ?? ''}"></label>
      <label class="field">Role<input name="role" value="${m?.role ?? ''}"></label>
      <label class="field">Focus workstream<select name="focus_segment"><option value="">None</option>${optionsFrom(META.workstreams, m?.focus_segment, (v) => v.label)}</select></label>
      <label class="field">Weekly touch target<input name="weekly_target" type="number" min="0" value="${m?.weekly_target ?? 15}"></label>
      ${m ? raw(`<label class="check"><input type="checkbox" name="active" ${m.active ? 'checked' : ''}> Active</label>`) : ''}
      ${SESSION.auth ? raw(`<label class="check"><input type="checkbox" name="is_admin" ${m?.is_admin ? 'checked' : ''}> Admin <small class="muted">manages the team, imports, exports, closes milestones, raises regulators</small></label>`) : ''}
      ${m?.access_until ? raw(`<label class="check"><input type="checkbox" name="keep_after"> Keep on the team <small class="muted">guest access otherwise ends ${esc(fmtDate(m.access_until))}</small></label>`) : ''}
    </div>${raw(modalFoot('Save'))}`,
  async (data) => {
    if (data.keep_after) data.access_until = '';
    delete data.keep_after;
    if (m) await api(`/api/team/${m.id}`, { method: 'PATCH', body: data });
    else await api('/api/team', { method: 'POST', body: data });
    await loadTeam();
    toast('Saved');
    router();
  });
}

async function memberDetail(_, id) {
  const m = await api(`/api/team/${id}`);
  const isAdmin = !SESSION.auth || SESSION.user?.is_admin;
  const isSelf = SESSION.user?.id === m.id;
  const maxW = Math.max(1, m.weekly_target, ...m.weekly.map((w) => w.n));
  view.innerHTML = html`
    <div class="detail-head">
      <div><div class="eyebrow"><a href="#/team">Team</a></div><h1>${m.name}</h1>
        <div class="meta-line"><span class="chip">${m.role ?? 'No role set'}</span>${m.focus_segment ? raw(html`<span class="chip brass">${META.workstreams[m.focus_segment]?.label ?? ''}</span>`) : ''}<span class="muted">Target ${m.weekly_target} touches a week</span></div></div>
      <div class="actions"><button class="btn" id="checkin">Record check-in</button>
        ${isSelf ? raw('<a class="btn ghost" href="#/profile">Edit my profile</a>') : ''}
        ${isAdmin ? raw('<button class="btn ghost" id="edit">Edit</button>') : ''}
        ${isAdmin && SESSION.auth && m.email && m.active ? raw('<button class="btn ghost" id="reset-password">Send password reset</button>') : ''}</div>
    </div>
    <section class="grid g-main">
      <div class="grid" style="align-content:start">
        <div class="card"><div class="card-head"><div><h2>Check-ins</h2><p>Wellbeing and workload on a 1 to 5 scale. Read the trend, not the single point.</p></div></div>
          ${m.checkins.length ? raw(`<ul class="timeline">${m.checkins.map((c) => html`<li><time>${fmtDate(c.checkin_date)}</time><div>
            <div class="what"><span class="chip ${c.wellbeing <= 2 ? 'harm' : 'stage'}">Wellbeing ${c.wellbeing}</span><span class="chip ${c.workload >= 4 ? 'harm' : ''}">Workload ${c.workload}</span><span class="muted">${c.led_by_name ? `with ${c.led_by_name}` : ''}</span></div>
            ${c.wins ? raw(html`<p><b>Wins.</b> ${c.wins}</p>`) : ''}${c.blockers ? raw(html`<p><b>Blockers.</b> ${c.blockers}</p>`) : ''}
            ${c.support_needed ? raw(html`<p><b>Support needed.</b> ${c.support_needed}</p>`) : ''}${c.actions ? raw(html`<p><b>Agreed actions.</b> ${c.actions}</p>`) : ''}</div></li>`).join('')}</ul>`)
            : raw('<p class="empty">No check-ins yet. Book one this week.</p>')}</div>
        ${m.events ? raw(html`<div class="card"><div class="card-head"><div><h2>Access log</h2><p>${isSelf ? 'Your sign-ins and account changes. A sign-in you do not recognise: change your password and sign out other devices on My profile, then tell an admin.' : 'Sign-ins, password events and changes to this membership. Visible to admins and the member only.'}</p></div></div>
          ${eventTable(m.events)}</div>`) : ''}
      </div>
      <div class="grid" style="align-content:start">
        ${raw(accessCard(m))}
        <div class="card"><div class="card-head"><div><h2>Output</h2><p>Touches per week, last 12 weeks</p></div></div>
          <div class="spark">${join(m.weekly, (w) => html`<div class="col"><div class="stack" style="height:${(w.n / maxW) * 100}%"><i class="pos" style="flex:1"></i></div><small>${fmtShort(w.week)}</small></div>`)}</div></div>
        <div class="card"><div class="card-head"><h2>Open follow-ups</h2></div>${m.open_tasks.length ? raw(`<ul class="list-plain">${m.open_tasks.map((t) => taskRow(t)).join('')}</ul>`) : raw('<p class="empty">Clear.</p>')}</div>
        <div class="card"><div class="card-head"><h2>Relationships owned</h2></div>${m.owned.length ? raw(`<ul class="list-plain">${m.owned.map((s) => html`<li><a href="#/stakeholders/${s.id}">${s.name}</a>${stageChip(s.stage)}</li>`).join('')}</ul>`) : raw('<p class="empty">None.</p>')}</div>
        ${m.jurisdictions.length ? raw(html`<div class="card"><div class="card-head"><h2>Jurisdictions led</h2></div><ul class="list-plain">${join(m.jurisdictions, (j) => html`<li><a href="#/jurisdictions/${j.id}">${j.name}</a></li>`)}</ul></div>`) : ''}
      </div>
    </section>`;
  $('#edit')?.addEventListener('click', () => memberForm(m));
  $('#reset-password')?.addEventListener('click', () => resetPasswordFor(m));
  $('#checkin').onclick = () => checkinForm(m);
  bindTaskChecks();
}

// Who someone is beyond the role, and their sign-in record at a glance.
function accessCard(m) {
  const about = [m.location ? html`<li><span class="muted">Based in</span> ${m.location}</li>` : '', m.phone ? html`<li><span class="muted">Phone</span> ${m.phone}</li>` : '',
    m.email ? html`<li><span class="muted">Email</span> ${m.email}</li>` : ''].join('');
  return html`<div class="card"><div class="card-head"><div><h2>Profile and access</h2></div></div>
    ${m.bio ? raw(html`<p>${m.bio}</p>`) : ''}
    ${about ? raw(`<ul class="list-plain profile-facts">${about}</ul>`) : ''}
    <div class="pulse access-pulse">
      <div><b title="${fmtDateTime(m.last_sign_in_at)}">${m.last_sign_in_at ? seenAgo(m.last_sign_in_at) : 'Never'}</b><small>Last signed in</small></div>
      <div><b title="${fmtDateTime(lastSeen(m))}">${lastSeen(m) ? seenAgo(lastSeen(m)) : 'Never'}</b><small>Last active</small></div>
      <div><b>${m.sign_in_count ?? 0}</b><small>Sign-ins</small></div>
    </div>
    <p class="cell-sub">On the team since ${fmtDate(m.created_at)}.${m.updated_at ? ` Record last changed ${fmtDate(m.updated_at)}.` : ''}${m.access_until ? ` Guest access ends ${fmtDate(m.access_until)}.` : ''}${m.active ? '' : ' Inactive: cannot sign in.'}</p>
  </div>`.__html;
}

// An admin sends a reset code. The member types it on the sign-in screen with a new password, so
// nobody else ever knows it.
function resetPasswordFor(m) {
  openModal(html`<h2>Send ${m.name} a password reset</h2>
    <p>Neon Auth emails a one-time code to ${m.email}. ${m.name} opens the CRM, chooses "Forgot your password?", then "I have a code", and sets a new password with it. The code expires after 15 minutes.</p>
    <p class="muted">You never see or set the password. Use this when someone is locked out, or straight away if you think an account has been used by someone else; after the reset, ask them to sign out other devices from My profile.</p>
    ${raw(modalFoot('Send reset code'))}`,
  async () => {
    const r = await api(`/api/team/${m.id}/password-reset`, { method: 'POST', body: {} });
    toast(`Reset code sent to ${r.sent_to}`);
    router();
  });
}

// ----- my profile -----
async function profileView() {
  if (!SESSION.auth && !actingAs()) {
    view.innerHTML = html`${raw(pageHead('My profile', 'Choose who you are first', 'Sign-in is off on this copy. Pick yourself under Working as, then come back.'))}`;
    return;
  }
  const me = await api(SESSION.auth ? '/api/me' : `/api/me?team_member_id=${actingAs()}`);
  view.innerHTML = html`
    ${raw(pageHead('My profile', me.name, 'How the team sees you, your password, and your own sign-in record. Email, role, focus and target are set by an admin: ask one if they are wrong.', `<a class="btn ghost" href="#/team/${me.id}">View my team page</a>`))}
    <section class="grid g-2">
      <form class="card" id="profile-form">
        <div class="card-head"><div><h2>About you</h2><p>Shown to the team. Guests do not see your phone or email.</p></div></div>
        <div class="form-grid">
          <label class="field">Name<input name="name" required maxlength="120" value="${me.name}"></label>
          <label class="field">Phone<input name="phone" type="tel" maxlength="40" value="${me.phone ?? ''}"></label>
          <label class="field">Based in<input name="location" maxlength="120" placeholder="City, country" value="${me.location ?? ''}"></label>
          <div class="field">Email<span class="signed-who">${me.email ?? 'None'}</span></div>
          <div class="field">Role<span class="signed-who">${me.role ?? 'Not set'}</span></div>
          <div class="field">Access<span class="signed-who">${me.is_admin ? 'Admin' : me.access_until ? `Guest until ${fmtDate(me.access_until)}` : 'Team member'}</span></div>
          <label class="field full">What you do on the campaign<textarea name="bio" maxlength="1000" placeholder="Two lines: the relationships you hold and what you are pushing this quarter">${me.bio ?? ''}</textarea></label>
        </div>
        <div class="foot"><button class="btn" type="submit">Save profile</button></div>
      </form>
      ${SESSION.auth ? raw(html`<form class="card" id="password-form">
        <div class="card-head"><div><h2>Password</h2><p>At least 8 characters. Length beats complexity: a phrase of four unrelated words is stronger than a short string of symbols.</p></div></div>
        <div class="form-grid">
          <label class="field full">Current password<input name="current" type="password" autocomplete="current-password" required></label>
          <label class="field">New password<input name="next" type="password" autocomplete="new-password" minlength="8" required></label>
          <label class="field">New password again<input name="again" type="password" autocomplete="new-password" minlength="8" required></label>
          <label class="check full"><input type="checkbox" name="revoke" checked> Sign out my other devices</label>
        </div>
        <div class="foot"><button class="btn" type="submit">Change password</button></div>
        <p class="cell-sub">Forgotten it? Sign out and choose "Forgot your password?" on the sign-in screen.</p>
      </form>`) : raw('<div class="card"><div class="card-head"><h2>Password</h2></div><p class="muted">Sign-in is off on this copy of the CRM, so there is no password to change.</p></div>')}
    </section>
    <section class="card" style="margin-top:24px">
      <div class="card-head"><div><h2>Your sign-in record</h2><p>Last signed in ${me.last_sign_in_at ? fmtDateTime(me.last_sign_in_at) : 'never'}; ${me.sign_in_count ?? 0} sign-ins in all. A sign-in you do not recognise: change your password above with "Sign out my other devices" ticked, then tell an admin.</p></div></div>
      ${eventTable(me.events)}
    </section>`;
  $('#profile-form').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try {
      await api('/api/me', { method: 'PATCH', body: SESSION.auth ? f : { ...f, team_member_id: actingAs() } });
      await loadTeam();
      if (SESSION.user) { SESSION.user.name = f.name.trim(); const who = $('.acting strong'); if (who) who.textContent = SESSION.user.name; }
      toast('Profile saved');
      router();
    } catch (err) { toast(err.message, true); }
  };
  $('#password-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (f.next !== f.again) return toast('The new passwords do not match', true);
    if (f.next === f.current) return toast('Choose a password you have not used here before', true);
    const { res, data } = await authCall('change-password', { currentPassword: f.current, newPassword: f.next, revokeOtherSessions: Boolean(f.revoke) });
    if (!res.ok) return toast(data?.message || 'Could not change the password', true);
    e.target.reset();
    toast('Password changed');
    router();
  });
}

function checkinForm(m) {
  const scale = (name, low, high) => html`<div class="field"><span style="font-size:12px;font-weight:600">${cap(name)} <small class="muted">1 ${low}, 5 ${high}</small></span>
    <div class="scale">${join([1, 2, 3, 4, 5], (i) => `<label><input type="radio" name="${name}" value="${i}" ${i === 3 ? 'checked' : ''}><span>${i}</span></label>`)}</div></div>`;
  openModal(html`<h2>Check-in with ${m.name}</h2>
    <div class="form-grid">
      ${scale('wellbeing', 'struggling', 'thriving')}${scale('workload', 'light', 'overloaded')}
      <label class="field">Date<input name="checkin_date" type="date" value="${today()}"></label>
      ${whoField('led_by', 'Led by', 'Choose')}
      <label class="field full">Wins<textarea name="wins" placeholder="What went well, and why"></textarea></label>
      <label class="field full">Blockers<textarea name="blockers"></textarea></label>
      <label class="field full">Support needed<textarea name="support_needed"></textarea></label>
      <label class="field full">Agreed actions<textarea name="actions"></textarea></label>
    </div>${raw(modalFoot('Save check-in'))}`,
  async (data) => {
    await api(`/api/team/${m.id}/checkins`, { method: 'POST', body: data });
    toast('Check-in recorded');
    router();
  });
}

// ----- playbook -----
async function playbook() {
  const d = await api('/api/dashboard');
  const byWs = Object.fromEntries(d.workstreams.map((w) => [w.key, w]));
  const P = PLAYBOOK;
  view.innerHTML = html`
    ${raw(pageHead('Playbook', 'The argument, the route and the ask', ''))}
    <section class="hero goal" style="margin-bottom:24px">
      <div><div class="eyebrow">Today, in summary</div><p class="current">${META.goal.current}</p></div>
      <div><div class="eyebrow">The change we want</div><blockquote>${META.goal.proposed}</blockquote><cite>${META.goal.why}</cite></div>
    </section>
    <section class="card" style="margin-bottom:24px">
      <div class="card-head"><h2>The argument</h2></div>
      <div class="playbook-intro">${join(P.argument, (p) => html`<p>${p}</p>`)}</div>
    </section>
    <section class="grid g-2" style="margin-bottom:24px">
      <div class="card"><div class="card-head"><h2>How the IASB changes the framework</h2></div>
        <ol class="steps">${join(P.process, (s) => html`<li><b>${s.step}</b><span>${s.detail}</span></li>`)}</ol></div>
      <div class="card"><div class="card-head"><h2>Dates that matter</h2></div>
        <ul class="list-plain">${join(P.dates, (x) => html`<li><div><div class="cell-title">${x.what}</div><div class="cell-sub">${x.note ?? ''}</div></div><span class="chip brass">${x.when}</span></li>`)}</ul></div>
    </section>
    <section class="grid g-main" style="margin-bottom:24px">
      <div class="card"><div class="card-head"><div><h2>Where paragraph 1.3 came from</h2><p>The Trueblood Report, 1971 to 1973</p></div></div>
        <p style="margin-top:0">${P.origin.intro}</p>
        <ol class="steps">${join(P.origin.facts, (t) => html`<li><span>${t}</span></li>`)}</ol>
        <p class="ask" style="margin-top:16px">${P.origin.use}</p></div>
      <div class="card"><div class="card-head"><h2>The nine members</h2></div>
        <ul class="list-plain">${join(P.origin.members, ([n, a]) => html`<li><div><div class="cell-title">${n}</div><div class="cell-sub">${a}</div></div></li>`)}</ul></div>
    </section>
    <h2 style="margin:8px 0 14px">The ask, by audience</h2>
    <section class="grid g-3" style="margin-bottom:24px">${join(Object.entries(META.workstreams), ([k, ws]) => {
      const stat = byWs[k] ?? { total: 0, acted: 0 };
      const segs = Object.entries(META.segments).filter(([, s]) => s.workstream === k);
      return html`<article class="card segment-card">
        <div class="eyebrow">${ws.phase === 'evidence' ? 'Evidence and pressure' : ws.phase === 'governance' ? 'Governance route' : 'Decision'}</div>
        <h3>${ws.label}</h3>
        <div class="cell-sub">${stat.total} in campaign, ${stat.acted} acted</div>
        ${P.messages[k] ? raw(html`<p class="ask">${P.messages[k]}</p>`) : ''}
        <ul class="asks">${join(segs, ([, s]) => html`<li><b>${s.label}.</b> ${s.ask}</li>`)}</ul>
        <a class="btn ghost small" style="margin-top:14px" href="#/pipeline?workstream=${k}">Open pipeline</a></article>`;
    })}</section>
    <section class="card" style="margin-bottom:24px">
      <div class="card-head"><div><h2>What they will say, and our answer</h2><p>Prepare for these in every IASB, regulator and preparer meeting</p></div></div>
      <div class="table-wrap"><table><thead><tr><th style="width:40%">Objection</th><th>Response</th></tr></thead>
      <tbody>${join(P.objections, (o) => html`<tr><td><b>${o.objection}</b></td><td>${o.response}</td></tr>`)}</tbody></table></div>
    </section>
    <section class="card">
      <div class="card-head"><h2>Sources</h2></div>
      <ul class="sources">${join(P.sources, (s) => html`<li>${s.label}${s.url ? raw(html` <a href="${s.url}" target="_blank" rel="noopener noreferrer">${s.url.replace(/^https?:\/\//, '').slice(0, 70)}</a>`) : ''}</li>`)}</ul>
      <p class="reference">${P.caveat}</p>
    </section>`;
}

// ----- import / export -----
async function importExport() {
  view.innerHTML = html`
    ${raw(pageHead('Import and export', 'Bring in target lists, take out the record', ''))}
    <section class="grid g-2">
      <div class="card">
        <div class="card-head"><div><h2>Import stakeholders</h2><p>CSV with a header row. Required columns: name, segment.</p></div></div>
        <p class="muted">Optional columns: kind, jurisdiction (name or code, must exist), influence, stance, owner (name or email), aum_bn, website, notes, contact_name, contact_role, contact_email, contact_phone. Segment may be the key or the label, for example "insurer" or "Institutional investor".</p>
        <input type="file" id="file" accept=".csv,text/csv">
        <textarea id="csv" style="margin-top:12px;min-height:160px;font-family:var(--mono);font-size:12px" placeholder="name,segment,jurisdiction,influence,stance,aum_bn&#10;Example Pension Fund,Institutional investor,UK,5,neutral,80"></textarea>
        <div class="actions" style="margin-top:12px"><button class="btn" id="run-import">Import</button></div>
        <div id="import-result"></div>
      </div>
      <div class="card">
        <div class="card-head"><div><h2>Export</h2><p>Every stakeholder with stage, jurisdiction, assets and evidence of action.</p></div></div>
        <button class="btn" id="run-export">Download CSV</button>
        <p class="muted" style="margin-top:16px">Contact details are not included in the export. Personal data stays in the system.</p>
      </div>
    </section>`;
  $('#run-export').onclick = async () => {
    const res = await fetchWithAuth('/api/export/stakeholders.csv');
    if (!res.ok) return toast((await res.json().catch(() => ({}))).error || 'Export failed', true);
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(await res.blob()), download: 'true-and-fair-stakeholders.csv' });
    a.click();
    URL.revokeObjectURL(a.href);
  };
  $('#file').onchange = async (e) => { const f = e.target.files[0]; if (f) $('#csv').value = await f.text(); };
  $('#run-import').onclick = async () => {
    try {
      const r = await api('/api/import/stakeholders', { method: 'POST', body: { csv: $('#csv').value } });
      $('#import-result').innerHTML = html`<p style="margin-top:14px"><b>${r.created}</b> imported.</p>${r.errors.length ? raw(`<ul class="list-plain">${r.errors.map((e) => html`<li><span>Row ${e.row}</span><span class="overdue">${e.error}</span></li>`).join('')}</ul>`) : ''}`;
      toast(`${r.created} imported`);
    } catch (e) { toast(e.message, true); }
  };
}

// ---------- boot ----------
// ----- projects: Monday-style boards held in the CRM -----
const BOARD_VIEWS = [['table', 'Main table'], ['kanban', 'Kanban'], ['timeline', 'Timeline'], ['dashboard', 'Dashboard']];
const STATUS_ORDER = ['not_started', 'working_on_it', 'stuck', 'done'];
const PRIORITY_ORDER = ['critical', 'high', 'medium', 'low'];
const statusLabel = (s) => META.board_status?.[s] ?? cap(s);
const priorityLabel = (p) => (p ? META.board_priority?.[p] ?? cap(p) : '');
const statusPill = (s) => html`<span class="st-pill st-${s}">${statusLabel(s)}</span>`;
const battery = (items) => {
  const n = items.length || 1;
  return html`<div class="battery" title="${join(STATUS_ORDER, (s) => `${statusLabel(s)}: ${items.filter((i) => i.status === s).length}. `)}">
    ${join(STATUS_ORDER, (s) => { const c = items.filter((i) => i.status === s).length; return c ? html`<i class="st-${s}" style="width:${(c / n) * 100}%"></i>` : ''; })}</div>`;
};
const overdue = (i) => i.status !== 'done' && i.due_date && i.due_date < today();
// Monday's My work: open items bucketed by when they are due, weeks ending Sunday.
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
function dueBucket(due) {
  const t = today();
  const endWeek = addDays(t, (7 - new Date(`${t}T00:00:00Z`).getUTCDay()) % 7);
  if (!due) return 'No date';
  if (due < t) return 'Overdue';
  if (due === t) return 'Today';
  if (due <= endWeek) return 'This week';
  if (due <= addDays(endWeek, 7)) return 'Next week';
  return 'Later';
}
const DUE_BUCKETS = ['Overdue', 'Today', 'This week', 'Next week', 'Later', 'No date'];

// A stuck item needs a named blocker. Resolves with the reason, or null if cancelled.
const askBlocker = (itemName) => new Promise((resolve) => {
  let given = false;
  openModal(html`<h2>What is blocking it?</h2><p class="cell-sub">${itemName}. Stuck with no named blocker tells nobody what to fix. Name it, and who or what can clear it.</p>
    <label class="field full">Blocker<textarea name="reason" rows="3" required maxlength="2000"></textarea></label>${raw(modalFoot('Mark stuck'))}`,
  async (d) => { given = true; resolve(d.reason); });
  $('#modal').addEventListener('close', () => { if (!given) resolve(null); }, { once: true });
});

async function projectsView() {
  const [list, mine] = await Promise.all([api('/api/boards'), api(`/api/my-work${whoQuery()}`)]);
  const sum = (k) => list.boards.reduce((n, b) => n + b[k], 0);
  view.innerHTML = html`
    ${raw(pageHead('Projects', 'Boards for the work behind the campaign', 'Monday-style boards: groups, owners, status, priority and dates, viewed as a table, a kanban, a timeline or a dashboard. Link an item to a stakeholder and it shows on that stakeholder\'s page too.', '<button class="btn" id="new-board">New board</button>'))}
    <section class="grid g-2" style="margin-bottom:24px">
      <article class="card">
        <div class="card-head"><div><div class="eyebrow">My work</div><h2>${mine.length} open item${mine.length === 1 ? '' : 's'} assigned to you</h2></div></div>
        ${mine.length ? html`<div class="mywork">
          ${join(DUE_BUCKETS.filter((k) => mine.some((i) => dueBucket(i.due_date) === k)), (k) => { const rows = mine.filter((i) => dueBucket(i.due_date) === k); return html`
            <div class="mw-bucket ${k === 'Overdue' ? 'is-overdue' : ''}">${k}<span>${rows.length}</span></div>
            ${join(rows, (i) => html`<a class="mw-row" href="#/projects/${i.board_id}?item=${i.id}">
              <span class="mw-name"><span class="gdot g-${i.group_colour}"></span>${i.name}</span>
              <span class="mw-due ${overdue(i) ? 'overdue' : ''}">${i.due_date ? fmtShort(i.due_date) : ''}</span>
              <span class="mw-board cell-sub">${i.board_name}, ${i.group_name}</span>
              <span class="mw-status">${statusPill(i.status)}</span></a>`)}`; })}
        </div>` : raw('<p class="empty">Nothing assigned to you. Items you own on any board show here.</p>')}
      </article>
      <article class="card">
        <div class="eyebrow">Across all boards</div>
        <h2>${sum('items') - sum('done')} open items</h2>
        <div class="tiles">
          <div class="tile st-working_on_it"><div class="tile-num">${sum('working')}</div><div class="tile-label">Working on it</div></div>
          <div class="tile st-stuck"><div class="tile-num">${sum('stuck')}</div><div class="tile-label">Stuck</div></div>
          <div class="tile ${sum('overdue') ? 'is-overdue' : ''}"><div class="tile-num">${sum('overdue')}</div><div class="tile-label">Overdue</div></div>
          <div class="tile st-done"><div class="tile-num">${sum('done')}</div><div class="tile-label">Done</div></div>
        </div>
      </article>
    </section>
    <section class="board-cards">
      ${list.boards.length ? join(list.boards, (b) => html`
        <article class="card board-card" data-href="#/projects/${b.id}">
          <div class="board-card-top"><div><div class="eyebrow">${b.workstream ? META.workstreams[b.workstream]?.label ?? '' : 'Board'}</div><h2>${b.name}</h2></div>
            <div class="pct" title="${b.done} of ${b.items} done"><strong>${b.items ? Math.round((b.done / b.items) * 100) : 0}%</strong><span>done</span></div></div>
          ${b.description ? html`<p class="muted board-desc">${b.description}</p>` : ''}
          <div class="battery big">${b.items ? join(STATUS_ORDER, (s) => { const c = { not_started: b.items - b.done - b.working - b.stuck, working_on_it: b.working, stuck: b.stuck, done: b.done }[s]; return c ? html`<i class="st-${s}" style="width:${(c / b.items) * 100}%"></i>` : ''; }) : ''}</div>
          <div class="board-stats"><span>${b.items} item${b.items === 1 ? '' : 's'}</span><span><i class="st-dot st-working_on_it"></i>${b.working} working</span>
            <span class="${b.stuck ? 'harm-text' : ''}"><i class="st-dot st-stuck"></i>${b.stuck} stuck</span><span class="${b.overdue ? 'harm-text' : ''}">${b.overdue} overdue</span></div>
          <div class="board-foot">${b.owner_name ? raw(`<span class="kav" title="Owner ${esc(b.owner_name)}">${esc(initials(b.owner_name))}</span>`) : ''}<span class="cell-sub">${b.owner_name ? `${b.owner_name}. ` : ''}Updated ${ago(b.updated_at)}.</span></div>
        </article>`) : raw('<p class="empty card">No boards yet. Start with New board; the survey request plan template builds one from the playbook.</p>')}
    </section>`;

  $('#new-board').onclick = () => openModal(html`<h2>New board</h2><div class="form-grid">
      <label class="field full">Name<input name="name" required maxlength="120"></label>
      <label class="field full">Description<textarea name="description" rows="2"></textarea></label>
      <label class="field">Start from<select name="template">${optionsFrom(list.templates, 'blank')}</select></label>
      <label class="field">Workstream<select name="workstream"><option value="">None</option>${optionsFrom(META.workstreams, '', (w) => w.label)}</select></label>
      <label class="field">Owner<select name="owner_id">${memberOptions(actingAs())}</select></label>
    </div>${raw(modalFoot('Create board'))}`, async (d) => {
    const b = await api('/api/boards', { method: 'POST', body: { ...d, created_by: actingAs() } });
    location.hash = `#/projects/${b.id}`;
  });
}

// Filters per board, kept for the session so they survive every redraw.
const BOARD_FILTERS = {};
let BOARD_CACHE = null;
async function boardView(params, id, cached = false) {
  const tab = BOARD_VIEWS.some(([k]) => k === params.get('view')) ? params.get('view') : 'table';
  const b = cached && BOARD_CACHE?.id === Number(id) ? BOARD_CACHE : (BOARD_CACHE = await api(`/api/boards/${id}`));
  const F = (BOARD_FILTERS[id] ??= { q: '', owner: '', status: '', hideDone: false });
  const filtering = Boolean(F.q || F.owner || F.status || F.hideDone);
  const q = F.q.trim().toLowerCase();
  const shown = b.items.filter((i) => (!q || [i.name, i.notes, i.stakeholder_name, i.owner_name].some((t) => t?.toLowerCase().includes(q)))
    && (!F.owner || (F.owner === 'me' ? i.owner_id === actingAs() : F.owner === 'none' ? !i.owner_id : i.owner_id === Number(F.owner)))
    && (!F.status || (F.status === 'overdue' ? overdue(i) : i.status === F.status))
    && (!F.hideDone || i.status !== 'done'));
  const byGroup = (g) => shown.filter((i) => i.group_id === g.id);
  const patch = async (itemId, body, rerender = false) => {
    if (body.status === 'stuck' && b.items.find((x) => x.id === Number(itemId))?.status !== 'stuck') {
      const reason = await askBlocker(b.items.find((x) => x.id === Number(itemId))?.name ?? 'This item');
      if (!reason) return boardView(params, id);
      body = { ...body, reason };
      rerender = true;
    }
    try {
      await api(`/api/board-items/${itemId}`, { method: 'PATCH', body: { ...body, updated_by: actingAs() } });
      if (rerender) boardView(params, id);
      else BOARD_CACHE = null;
    } catch (err) { toast(err.message, true); boardView(params, id); }
  };

  const ownerSelect = (i) => html`<select class="cell-select" data-f="owner_id" data-id="${i.id}">${memberOptions(i.owner_id, '')}</select>`;
  const statusSelect = (i) => html`<select class="cell-select st-cell st-${i.status}" data-f="status" data-id="${i.id}">${listOptions(STATUS_ORDER, i.status, statusLabel)}</select>`;
  const prioritySelect = (i) => html`<select class="cell-select pr-cell pr-${i.priority ?? 'none'}" data-f="priority" data-id="${i.id}"><option value="">-</option>${listOptions(PRIORITY_ORDER, i.priority, priorityLabel)}</select>`;
  const dateInput = (i, f) => html`<input type="date" class="cell-date ${f === 'due_date' && overdue(i) ? 'overdue' : ''}" data-f="${f}" data-id="${i.id}" value="${i[f] ?? ''}">`;

  const tableView = () => join(b.groups, (g) => {
    const items = byGroup(g);
    return html`<section class="bgroup g-${g.colour}">
      <header class="bgroup-head"><button class="bgroup-name" data-group="${g.id}" title="Rename, recolour or delete">${g.name}</button><span class="cell-sub">${items.length} item${items.length === 1 ? '' : 's'}</span></header>
      <div class="table-wrap"><table class="btable"><colgroup><col><col style="width:130px"><col style="width:124px"><col style="width:96px"><col style="width:124px"><col style="width:124px"><col style="width:130px"><col style="width:84px"></colgroup><thead><tr><th>Item</th><th>Owner</th><th>Status</th><th>Priority</th><th>Start</th><th>Due</th><th>Stakeholder</th><th>Updates</th></tr></thead><tbody>
        ${join(items, (i) => html`<tr data-item-row="${i.id}" draggable="true">
          <td class="bname"><button class="link-btn" data-open="${i.id}">${i.name}</button></td>
          <td>${ownerSelect(i)}</td><td class="st-td">${statusSelect(i)}</td><td>${prioritySelect(i)}</td>
          <td>${dateInput(i, 'start_date')}</td><td>${dateInput(i, 'due_date')}</td>
          <td>${i.stakeholder_id ? raw(`<a class="sh-chip" href="#/stakeholders/${i.stakeholder_id}" title="${esc(i.stakeholder_name)}">${esc(i.stakeholder_name)}</a>`) : ''}</td>
          <td><button class="upd-count ${i.updates ? '' : 'none'}" data-open="${i.id}" title="${i.updates} update${i.updates === 1 ? '' : 's'}: open the item">${i.updates || 'Open'}</button></td></tr>`)}
        <tr class="add-row"><td colspan="8"><form class="add-item" data-group="${g.id}"><input name="name" placeholder="+ Add item" maxlength="300"></form></td></tr>
      </tbody></table></div>
      ${items.length ? battery(items) : ''}
    </section>`;
  });

  const kanbanView = () => html`<div class="kanban">${join(STATUS_ORDER, (s) => {
    const items = shown.filter((i) => i.status === s);
    return html`<section class="kcol" data-status="${s}"><header class="khead st-${s}">${statusLabel(s)} <span>${items.length}</span></header>
      ${join(items, (i) => { const g = b.groups.find((x) => x.id === i.group_id); return html`<article class="kcard" draggable="true" data-kitem="${i.id}" data-open="${i.id}">
        <div class="kcard-top"><span class="gdot g-${g?.colour}"></span><span class="cell-sub">${g?.name ?? ''}</span></div>
        <strong>${i.name}</strong>
        ${i.stakeholder_name ? html`<div class="kcard-sh cell-sub">${i.stakeholder_name}</div>` : ''}
        <div class="kcard-meta">${i.owner_name ? raw(`<span class="kav" title="${esc(i.owner_name)}">${esc(initials(i.owner_name))}</span>`) : ''}${i.priority ? raw(`<span class="pr-tag pr-${i.priority}">${esc(priorityLabel(i.priority))}</span>`) : ''}${i.due_date ? raw(`<span class="${overdue(i) ? 'overdue' : 'cell-sub'}">${esc(fmtShort(i.due_date))}</span>`) : ''}</div>
      </article>`; })}</section>`;
  })}</div>`;

  const timelineView = () => {
    const dated = shown.filter((i) => i.start_date || i.due_date);
    if (!dated.length) return raw('<p class="empty">No items have dates yet. Add a start or due date in the main table.</p>');
    const day = 86400000;
    const ds = dated.flatMap((i) => [i.start_date, i.due_date].filter(Boolean)).map((d) => Date.parse(d));
    const from = Math.min(...ds, Date.parse(today())) - 3 * day, to = Math.max(...ds, Date.parse(today())) + 7 * day;
    const span = to - from, x = (d) => ((Date.parse(d) - from) / span) * 100;
    const months = [];
    for (let d = new Date(from); d.getTime() <= to; d.setUTCDate(1), d.setUTCMonth(d.getUTCMonth() + 1)) months.push(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)));
    return html`<div class="timeline">
      <div class="tl-scale">${join(months.filter((m) => x(m.toISOString().slice(0, 10)) >= 0), (m) => html`<span class="tl-month" style="left:${x(m.toISOString().slice(0, 10))}%">${m.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}</span>`)}
        <span class="tl-today-label" style="left:${x(today())}%">Today</span></div>
      ${join(b.groups.filter((g) => dated.some((i) => i.group_id === g.id)), (g) => html`<div class="tl-group g-${g.colour}"><div class="tl-gname">${g.name}</div>
        ${join(dated.filter((i) => i.group_id === g.id), (i) => { const s = i.start_date ?? i.due_date, e = i.due_date ?? i.start_date; return html`<div class="tl-row">
          <button class="tl-label link-btn" data-open="${i.id}">${i.name}</button>
          <div class="tl-track"><i class="tl-today" style="left:${x(today())}%"></i><span class="tl-bar st-${i.status} ${overdue(i) ? 'is-overdue' : ''}" style="left:${x(s)}%;width:${Math.max(x(e) + (100 * day) / span - x(s), 0.8)}%" title="${fmtDate(s)} to ${fmtDate(e)}, ${statusLabel(i.status)}"></span></div></div>`; })}
      </div>`)}
      <div class="tl-legend">${join(STATUS_ORDER, (st) => html`<span><i class="st-dot st-${st}"></i>${statusLabel(st)}</span>`)}<span><i class="st-dot tl-key-overdue"></i>Overdue</span></div>
      ${shown.length > dated.length ? html`<p class="cell-sub">${shown.length - dated.length} item${shown.length - dated.length === 1 ? ' has' : 's have'} no dates and ${shown.length - dated.length === 1 ? 'is' : 'are'} not shown.</p>` : ''}
    </div>`;
  };

  const dashboardView = () => {
    const n = shown.length;
    const owners = [...new Set(shown.map((i) => i.owner_name ?? 'Unassigned'))].sort();
    const doneN = shown.filter((i) => i.status === 'done').length;
    return html`<article class="card dash-head"><div><div class="eyebrow">Progress</div><div class="dash-pct">${n ? Math.round((doneN / n) * 100) : 0}%<span>${doneN} of ${n} items done</span></div></div>${battery(shown)}</article>
      <div class="grid g-4 dash-stats">
        ${join(STATUS_ORDER, (s) => html`<article class="card stat st-${s}"><div class="eyebrow">${statusLabel(s)}</div><div class="stat-num">${shown.filter((i) => i.status === s).length}</div></article>`)}
      </div>
      <div class="grid g-2">
        <article class="card"><div class="eyebrow">By group</div>${n ? join(b.groups.filter((g) => byGroup(g).length), (g) => html`<div class="dash-row"><span><span class="gdot g-${g.colour}"></span>${g.name}</span><span class="cell-sub">${byGroup(g).filter((i) => i.status === 'done').length} of ${byGroup(g).length} done</span>${battery(byGroup(g))}</div>`) : raw('<p class="empty">No items yet.</p>')}</article>
        <article class="card"><div class="eyebrow">Workload by owner</div>${n ? join(owners, (o) => { const mine = shown.filter((i) => (i.owner_name ?? 'Unassigned') === o); return html`<div class="dash-row"><span>${o}</span><span class="cell-sub">${mine.filter((i) => i.status !== 'done').length} open, ${mine.filter(overdue).length} overdue</span>${battery(mine)}</div>`; }) : raw('<p class="empty">No items yet.</p>')}</article>
      </div>
      <article class="card" style="margin-top:18px"><div class="eyebrow">Overdue and stuck</div>
        ${shown.some((i) => overdue(i) || i.status === 'stuck') ? html`<div class="table-wrap"><table><tbody>${join(shown.filter((i) => overdue(i) || i.status === 'stuck'), (i) => html`<tr class="row-link" data-open="${i.id}"><td>${i.name}</td><td>${i.owner_name ?? 'Unassigned'}</td><td>${statusPill(i.status)}</td><td class="${overdue(i) ? 'overdue' : ''}">${i.due_date ? fmtDate(i.due_date) : ''}</td></tr>`)}</tbody></table></div>` : raw('<p class="empty">Nothing overdue or stuck.</p>')}
      </article>`;
  };

  const body = { table: tableView, kanban: kanbanView, timeline: timelineView, dashboard: dashboardView }[tab]();
  view.innerHTML = html`
    ${raw(pageHead('Projects', b.name, b.description ?? '', `<button class="btn ghost" id="board-edit">Edit board</button><button class="btn ghost" id="add-group">Add group</button><button class="btn" id="add-item">New item</button>`))}
    <div class="board-bar">
      <nav class="tabs">${join(BOARD_VIEWS, ([k, l]) => html`<a class="${k === tab ? 'active' : ''}" href="#/projects/${b.id}?view=${k}">${l}</a>`)}</nav>
      <div class="board-filters">
        <input type="search" id="bf-q" placeholder="Search items" value="${F.q}" aria-label="Search items">
        <select id="bf-owner" aria-label="Person"><option value="">Everyone</option><option value="me" ${F.owner === 'me' ? 'selected' : ''}>Me</option><option value="none" ${F.owner === 'none' ? 'selected' : ''}>Unassigned</option>
          ${raw(TEAM.filter((m) => m.active).map((m) => `<option value="${m.id}" ${String(m.id) === F.owner ? 'selected' : ''}>${esc(m.name)}</option>`).join(''))}</select>
        <select id="bf-status" aria-label="Status"><option value="">Any status</option>${listOptions(STATUS_ORDER, F.status, statusLabel)}<option value="overdue" ${F.status === 'overdue' ? 'selected' : ''}>Overdue</option></select>
        <label class="check"><input type="checkbox" id="bf-done" ${F.hideDone ? 'checked' : ''}> Hide done</label>
      </div>
    </div>
    ${filtering ? html`<p class="filter-note cell-sub">Showing ${shown.length} of ${b.items.length} items. <button class="link-btn" id="bf-clear" type="button">Clear filters</button></p>` : ''}
    <div class="board-body">${body}</div>`;

  // Filters redraw from the cached board; the search box keeps focus while typing.
  let typing;
  $('#bf-q').addEventListener('input', (e) => { clearTimeout(typing); typing = setTimeout(async () => {
    F.q = e.target.value; await boardView(params, id, true);
    const box = $('#bf-q'); box.focus(); box.setSelectionRange(box.value.length, box.value.length);
  }, 200); });
  $('#bf-owner').onchange = (e) => { F.owner = e.target.value; boardView(params, id, true); };
  $('#bf-status').onchange = (e) => { F.status = e.target.value; boardView(params, id, true); };
  $('#bf-done').onchange = (e) => { F.hideDone = e.target.checked; boardView(params, id, true); };
  $('#bf-clear')?.addEventListener('click', () => { BOARD_FILTERS[id] = { q: '', owner: '', status: '', hideDone: false }; boardView(params, id, true); });

  // Inline edits.
  view.querySelectorAll('[data-f]').forEach((el) => el.addEventListener('change', () => {
    if (el.dataset.f === 'status') el.className = `cell-select st-cell st-${el.value}`;
    if (el.dataset.f === 'priority') el.className = `cell-select pr-cell pr-${el.value || 'none'}`;
    patch(el.dataset.id, { [el.dataset.f]: el.value || null }, el.dataset.f === 'due_date' && tab !== 'table');
  }));
  view.querySelectorAll('.add-item').forEach((f) => f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = f.name.value.trim();
    if (!name) return;
    try { await api(`/api/boards/${b.id}/items`, { method: 'POST', body: { name, group_id: f.dataset.group, created_by: actingAs() } }); await boardView(params, id); view.querySelector(`.add-item[data-group="${f.dataset.group}"] input`)?.focus(); } catch (err) { toast(err.message, true); }
  }));
  view.querySelectorAll('[data-open]').forEach((el) => el.addEventListener('click', (e) => { e.stopPropagation(); itemModal(b, Number(el.dataset.open), params, id); }));

  // Drag rows between groups in the table; cards between statuses on the kanban.
  view.querySelectorAll('[data-item-row], [data-kitem]').forEach((el) => el.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/plain', el.dataset.itemRow ?? el.dataset.kitem)));
  const dropZone = (el, field, value) => {
    el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drop'); });
    el.addEventListener('dragleave', () => el.classList.remove('drop'));
    el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('drop'); const itemId = e.dataTransfer.getData('text/plain'); if (itemId) patch(itemId, { [field]: value }, true); });
  };
  view.querySelectorAll('.bgroup').forEach((el) => dropZone(el, 'group_id', el.querySelector('[data-group]').dataset.group));
  view.querySelectorAll('.kcol').forEach((el) => dropZone(el, 'status', el.dataset.status));

  view.querySelectorAll('.bgroup-name').forEach((btn) => btn.addEventListener('click', () => {
    const g = b.groups.find((x) => x.id === Number(btn.dataset.group));
    openModal(html`<h2>Group</h2><div class="form-grid">
        <label class="field">Name<input name="name" required value="${g.name}"></label>
        <label class="field">Colour<select name="colour">${listOptions(META.group_colours, g.colour, cap)}</select></label>
      </div><p class="cell-sub">To delete a group, move or delete its items first.</p>
      <div class="foot"><button class="btn danger" value="delete" type="button" id="group-delete">Delete group</button><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn" value="ok">Save</button></div>`, async (d) => {
      await api(`/api/board-groups/${g.id}`, { method: 'PATCH', body: d });
      boardView(params, id);
    }, (form) => form.querySelector('#group-delete').addEventListener('click', async () => {
      try { await api(`/api/board-groups/${g.id}`, { method: 'DELETE' }); $('#modal').close(); boardView(params, id); } catch (err) { toast(err.message, true); }
    }));
  }));

  $('#add-group').onclick = () => openModal(html`<h2>Add group</h2><div class="form-grid">
      <label class="field">Name<input name="name" required maxlength="120"></label>
      <label class="field">Colour<select name="colour">${listOptions(META.group_colours, META.group_colours[b.groups.length % META.group_colours.length], cap)}</select></label>
    </div>${raw(modalFoot('Add group'))}`, async (d) => { await api(`/api/boards/${b.id}/groups`, { method: 'POST', body: d }); boardView(params, id); });
  $('#add-item').onclick = () => itemModal(b, null, params, id);
  $('#board-edit').onclick = () => openModal(html`<h2>Edit board</h2><div class="form-grid">
      <label class="field full">Name<input name="name" required value="${b.name}"></label>
      <label class="field full">Description<textarea name="description" rows="2">${b.description ?? ''}</textarea></label>
      <label class="field">Workstream<select name="workstream"><option value="">None</option>${optionsFrom(META.workstreams, b.workstream ?? '', (w) => w.label)}</select></label>
      <label class="field">Owner<select name="owner_id">${memberOptions(b.owner_id)}</select></label>
    </div>
    <div class="foot">${raw(!SESSION.auth || SESSION.user?.is_admin ? '<button class="btn danger" type="button" id="board-archive">Archive board</button>' : '')}<button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn" value="ok">Save</button></div>`,
  async (d) => { await api(`/api/boards/${b.id}`, { method: 'PATCH', body: d }); boardView(params, id); },
  (form) => form.querySelector('#board-archive')?.addEventListener('click', async () => {
    if (!confirm('Archive this board? It leaves Projects; its items and updates are kept.')) return;
    await api(`/api/boards/${b.id}`, { method: 'DELETE' }); $('#modal').close(); location.hash = '#/projects';
  }));

  if (params.get('item')) { const itemId = Number(params.get('item')); history.replaceState(null, '', `#/projects/${b.id}`); itemModal(b, itemId, new URLSearchParams(), id); }
}

// Project items linked to a CRM record, and adding one from that record's screen.
const projectItemsList = (items) => (items.length ? html`<ul class="proj-list">${join(items, (p) => html`<li><a class="proj-link" href="#/projects/${p.board_id}?item=${p.id}"><div class="proj-top"><span><span class="gdot g-${p.group_colour}"></span>${p.name}</span>${statusPill(p.status)}</div>
  <div class="cell-sub">${p.board_name}${p.owner_name ? `, ${p.owner_name}` : ''}${p.due_date ? `, due ${fmtShort(p.due_date)}` : ''}</div></a></li>`)}</ul>` : raw('<p class="empty">Not on any board.</p>'));
const projectItemsCard = (items) => html`<div class="card"><div class="card-head"><h2>Project items</h2><button class="btn ghost small" id="add-project-item" type="button">Add to a board</button></div>${projectItemsList(items)}</div>`;
async function addToBoard(defaults, label, after) {
  const { boards } = await api('/api/boards');
  if (!boards.length) { toast('Create a board on Projects first', true); return; }
  openModal(html`<h2>Add to a board</h2><p class="cell-sub">Linked to ${label}.</p><div class="form-grid">
      <label class="field full">Item<input name="name" required maxlength="300" value="${defaults.name ?? ''}"></label>
      <label class="field">Board<select name="board_id">${raw(boards.map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join(''))}</select></label>
      <label class="field">Owner<select name="owner_id">${memberOptions(defaults.owner_id ?? actingAs())}</select></label>
      <label class="field">Due<input type="date" name="due_date"></label>
      <label class="field">Priority<select name="priority"><option value="">None</option>${listOptions(PRIORITY_ORDER, '', priorityLabel)}</select></label>
    </div>${raw(modalFoot('Add item'))}`, async ({ board_id, ...d }) => {
    const { name, owner_id, ...links } = defaults;
    await api(`/api/boards/${board_id}/items`, { method: 'POST', body: { ...d, ...links, created_by: actingAs() } });
    toast('Added to the board');
    after?.();
  });
}

let STAKEHOLDER_LIST = null;
async function itemModal(b, itemId, params, boardId) {
  const i = itemId ? await api(`/api/board-items/${itemId}`) : { name: '', status: 'not_started', group_id: b.groups[0]?.id, updates_list: [] };
  STAKEHOLDER_LIST ??= (await api('/api/stakeholders')).map((s) => ({ id: s.id, name: s.name })).sort((a, c) => a.name.localeCompare(c.name));
  // Lists for the links: open follow-ups (plus the linked one), messages not cancelled, all milestones.
  const [taskList, outreachList, msList] = await Promise.all([api('/api/tasks?status=all'), api('/api/outreach'), api('/api/milestones')]);
  const pickList = (rows, current, label) => raw(`<option value="">None</option>` + rows.map((r) => `<option value="${r.id}" ${r.id === current ? 'selected' : ''}>${esc(label(r))}</option>`).join(''));
  const tasksShown = taskList.filter((t) => !t.done || t.id === i.task_id);
  const msgsShown = outreachList.rows.filter((m) => m.status !== 'cancelled' || m.id === i.outreach_id);
  const linkTo = (href, text) => raw(`<a href="${href}" class="sh-chip">${esc(text)}</a>`);
  openModal(html`<div class="item-layout ${itemId ? '' : 'single'}"><div class="item-main"><h2>${itemId ? 'Item' : 'New item'}</h2>
    <div class="form-grid">
      <label class="field full">Name<input name="name" required maxlength="300" value="${i.name}"></label>
      <label class="field">Group<select name="group_id">${raw(b.groups.map((g) => `<option value="${g.id}" ${g.id === i.group_id ? 'selected' : ''}>${esc(g.name)}</option>`).join(''))}</select></label>
      <label class="field">Status<select name="status">${listOptions(STATUS_ORDER, i.status, statusLabel)}</select></label>
      <label class="field full" id="reason-field" hidden>What is blocking it?<textarea name="reason" rows="2" maxlength="2000" placeholder="Name the blocker, and who or what can clear it."></textarea></label>
      <label class="field">Owner<select name="owner_id">${memberOptions(i.owner_id)}</select></label>
      <label class="field">Priority<select name="priority"><option value="">None</option>${listOptions(PRIORITY_ORDER, i.priority, priorityLabel)}</select></label>
      <label class="field">Start<input type="date" name="start_date" value="${i.start_date ?? ''}"></label>
      <label class="field">Due<input type="date" name="due_date" value="${i.due_date ?? ''}"></label>
      <label class="field full">Stakeholder<select name="stakeholder_id"><option value="">None</option>${raw(STAKEHOLDER_LIST.map((s) => `<option value="${s.id}" ${s.id === i.stakeholder_id ? 'selected' : ''}>${esc(s.name)}</option>`).join(''))}</select></label>
      <label class="field full">Follow-up<select name="task_id">${pickList(tasksShown, i.task_id, (t) => `${t.title}${t.stakeholder_name ? `, ${t.stakeholder_name}` : ''}${t.done ? ' (done)' : ''}`)}</select></label>
      <label class="field full">Outreach message<select name="outreach_id">${pickList(msgsShown, i.outreach_id, (m) => `${m.recipient}: ${m.subject} (${cap(m.status)})`)}</select></label>
      <label class="field full">Milestone<select name="milestone_id">${pickList(msList, i.milestone_id, (m) => `${m.sequence}. ${m.title}`)}</select></label>
      ${itemId && (i.task_id || i.outreach_id || i.milestone_id || i.stakeholder_id) ? html`<div class="full link-row">
        ${i.stakeholder_id ? linkTo(`#/stakeholders/${i.stakeholder_id}`, `Stakeholder: ${i.stakeholder_name}`) : ''}
        ${i.task_id ? linkTo('#/tasks', `Follow-up: ${i.task_done ? 'done' : 'open'}`) : ''}
        ${i.outreach_id ? linkTo(`#/outreach/${i.outreach_id}`, `Message: ${cap(i.outreach_status)}`) : ''}
        ${i.milestone_id ? linkTo('#/route', `Milestone: ${cap(i.milestone_status)}`) : ''}</div>` : ''}
      <label class="field full">Notes<textarea name="notes" rows="3">${i.notes ?? ''}</textarea></label>
    </div></div>
    ${itemId ? html`<aside class="updates">
      <div class="eyebrow">Updates and activity</div>
      <div class="update-new"><textarea id="update-body" rows="3" placeholder="Write an update. ${SESSION.user ? `Posted as ${SESSION.user.name}.` : ''}"></textarea><button class="btn small" type="button" id="update-post">Post</button></div>
      ${i.updates_list.length ? join(i.updates_list, (u) => html`<div class="update"><span class="kav ${u.member_name ? '' : 'sys'}">${u.member_name ? initials(u.member_name) : 'CRM'}</span><div><div class="update-who"><strong>${u.member_name ?? 'System'}</strong> <span class="cell-sub">${ago(u.created_at)}</span></div><div class="update-body">${u.body}</div></div></div>`) : raw('<p class="cell-sub">No updates yet. Changes to status, owner, dates and group are logged here.</p>')}
    </aside>` : ''}</div>
    <div class="foot">${itemId ? raw('<button class="btn danger" type="button" id="item-delete">Delete</button>') : ''}<button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn" value="ok">${itemId ? 'Save' : 'Add item'}</button></div>`,
  async (d) => {
    if (itemId) await api(`/api/board-items/${itemId}`, { method: 'PATCH', body: { ...d, updated_by: actingAs() } });
    else await api(`/api/boards/${b.id}/items`, { method: 'POST', body: { ...d, created_by: actingAs() } });
    boardView(params, boardId);
  }, (form) => {
    const statusSel = form.querySelector('[name=status]');
    const showReason = () => { const need = statusSel.value === 'stuck' && i.status !== 'stuck'; form.querySelector('#reason-field').hidden = !need; form.querySelector('[name=reason]').required = need; };
    statusSel.addEventListener('change', showReason);
    showReason();
    form.querySelector('#update-post')?.addEventListener('click', async () => {
      const text = form.querySelector('#update-body').value.trim();
      if (!text) return;
      try { await api(`/api/board-items/${itemId}/updates`, { method: 'POST', body: whoBody({ body: text }) }); $('#modal').close(); itemModal(b, itemId, params, boardId); } catch (err) { toast(err.message, true); }
    });
    form.querySelector('#item-delete')?.addEventListener('click', async () => {
      if (!confirm(`Delete "${i.name}"?`)) return;
      try { await api(`/api/board-items/${itemId}`, { method: 'DELETE' }); $('#modal').close(); boardView(params, boardId); } catch (err) { toast(err.message, true); }
    });
  });
}

async function loadTeam() {
  TEAM = await api('/api/team');
  if (SESSION.user) return;
  const sel = $('#acting-as');
  if (!actingAs() && TEAM[0]) localStorage.setItem('actingAs', TEAM[0].id);
  sel.innerHTML = memberOptions(actingAs(), 'Choose yourself').__html;
}

// The sign-in screen: sign in, create an account, or enter the emailed verification code.
let signinMode = 'in';
let pending = null; // { email, password } kept in memory only, to sign in after verification

function showSignIn(message = '', mode = signinMode) {
  signinMode = mode;
  TOKEN = null;
  $('.shell').hidden = true;
  const box = $('#signin');
  box.hidden = false;
  const title = { in: 'Sign in', up: 'Create your account', verify: 'Check your email', forgot: 'Reset your password', reset: 'Set a new password' }[mode];
  box.innerHTML = html`<form class="signin-card" id="signin-form" novalidate>
      <div class="eyebrow">True and Fair campaign</div>
      <h1>${title}</h1>
      ${message ? raw(html`<p class="signin-msg">${message}</p>`) : ''}
      ${mode === 'forgot' ? raw(html`
        <p class="muted">Enter the email you sign in with. If it has an account, we send a code to set a new password.</p>
        <label class="field">Email<input name="email" type="email" autocomplete="email" required value="${pending?.email ?? ''}"></label>
        <button class="btn" type="submit">Send reset code</button>
        <button class="btn ghost" type="button" data-mode="reset">I have a code</button>`) : mode === 'reset' ? raw(html`
        <p class="muted">Enter the code from the email (from you or from an admin) and choose a new password. Codes expire after 15 minutes.</p>
        <label class="field">Email<input name="email" type="email" autocomplete="email" required value="${pending?.email ?? ''}"></label>
        <label class="field">Code<input name="otp" inputmode="numeric" autocomplete="one-time-code" required></label>
        <label class="field">New password<input name="password" type="password" autocomplete="new-password" minlength="8" required></label>
        <label class="field">New password again<input name="again" type="password" autocomplete="new-password" minlength="8" required></label>
        <button class="btn" type="submit">Set password and sign in</button>`) : mode === 'verify' ? raw(html`
        <p class="muted">We sent a code to ${pending?.email ?? 'your email'}. It expires after 15 minutes.</p>
        <label class="field">Code<input name="otp" inputmode="numeric" autocomplete="one-time-code" required></label>
        <button class="btn" type="submit">Verify and sign in</button>
        <button class="btn ghost" type="button" id="resend">Send a new code</button>`) : raw(html`
        ${mode === 'up' ? raw('<label class="field">Name<input name="name" autocomplete="name" required></label>') : ''}
        <label class="field">Email<input name="email" type="email" autocomplete="email" required value="${pending?.email ?? ''}"></label>
        <label class="field">Password<input name="password" type="password" autocomplete="${mode === 'up' ? 'new-password' : 'current-password'}" minlength="8" required></label>
        <button class="btn" type="submit">${mode === 'up' ? 'Create account' : 'Sign in'}</button>`)}
      ${mode === 'in' ? raw('<p class="signin-switch"><a href="#" data-mode="forgot">Forgot your password?</a></p>') : ''}
      <p class="signin-switch">${mode === 'in' ? raw('New to the team? <a href="#" data-mode="up">Create your account</a>') : mode === 'up' ? raw('Already have an account? <a href="#" data-mode="in">Sign in</a>') : raw('<a href="#" data-mode="in">Back to sign in</a>')}</p>
      <p class="muted signin-note">${HEALTH.open_signup_until
        ? `Sign-up is open until ${fmtDate(HEALTH.open_signup_until)}: anyone with a verified email can sign in as a guest until then.`
        : 'Access is for the campaign team. An admin adds your email to the team first.'}</p>
    </form>`;
  box.querySelectorAll('[data-mode]').forEach((a) => {
    a.onclick = (e) => {
      e.preventDefault();
      const typed = box.querySelector('input[name=email]')?.value.trim();
      if (typed) pending = { ...pending, email: typed };
      showSignIn('', a.dataset.mode);
    };
  });
  $('#resend')?.addEventListener('click', async () => {
    const { res, data } = await authCall('email-otp/send-verification-otp', { email: pending?.email, type: 'email-verification' });
    showSignIn(res.ok ? 'A new code is on its way.' : data?.message || 'Could not send a code', 'verify');
  });
  $('#signin-form').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const button = e.target.querySelector('button[type=submit]');
    button.disabled = true;
    try { await signinStep(mode, f); } finally { button.disabled = false; }
  };
  (mode === 'reset' && pending?.email ? box.querySelector('input[name=otp]') : box.querySelector('input'))?.focus();
}

const needsVerification = (res, data) => res.status === 403 && /verif/i.test(`${data?.code} ${data?.message}`);

async function signinStep(mode, f) {
  if (mode === 'forgot') {
    pending = { email: f.email.trim() };
    // Neon Auth answers the same whether or not the email has an account, so this reveals nothing.
    const { res, data } = await authCall('email-otp/send-verification-otp', { email: pending.email, type: 'forget-password' });
    if (!res.ok) return showSignIn(data?.message || 'Could not send a code. Try again in a minute.', 'forgot');
    return showSignIn('If that email has an account, a code is on its way. Check spam if it has not arrived in two minutes.', 'reset');
  }
  if (mode === 'reset') {
    pending = { email: f.email.trim() };
    if (f.password !== f.again) return showSignIn('The new passwords do not match.', 'reset');
    const { res, data } = await authCall('email-otp/reset-password', { email: pending.email, otp: f.otp.trim(), password: f.password });
    if (!res.ok) return showSignIn(data?.message || 'That code did not work. Ask for a new one.', 'reset');
    return passwordSignIn(pending.email, f.password);
  }
  if (mode === 'verify') {
    const { res, data } = await authCall('email-otp/verify-email', { email: pending.email, otp: f.otp.trim() });
    if (!res.ok) return showSignIn(data?.message || 'That code did not work', 'verify');
    return passwordSignIn(pending.email, pending.password);
  }
  pending = { email: f.email.trim(), password: f.password };
  if (mode === 'up') {
    const { res, data } = await authCall('sign-up/email', { email: pending.email, password: pending.password, name: f.name.trim() });
    if (!res.ok) return showSignIn(data?.message || 'Could not create the account', 'up');
    if (!data?.user?.emailVerified) {
      // With "Verify at sign-up" on, Neon Auth has already sent the code and returned no session.
      // With it off, the account is live but unverified, and this app still requires verification.
      if (data?.token) await authCall('email-otp/send-verification-otp', { email: pending.email, type: 'email-verification' });
      return showSignIn('', 'verify');
    }
  }
  return passwordSignIn(pending.email, pending.password);
}

async function passwordSignIn(email, password) {
  const { res, data } = await authCall('sign-in/email', { email, password });
  if (needsVerification(res, data)) {
    await authCall('email-otp/send-verification-otp', { email, type: 'email-verification' });
    return showSignIn('Verify your email to finish signing in.', 'verify');
  }
  if (!res.ok) return showSignIn(data?.message || 'Email or password not recognised', 'in');
  pending = null;
  await start();
}

async function signOut() {
  await api('/api/session/sign-out', { method: 'POST', body: {} }).catch(() => {});
  await authCall('sign-out', {}).catch(() => {});
  TOKEN = null;
  SESSION.user = null;
  showSignIn('Signed out.', 'in');
}

async function start() {
  if (SESSION.auth) {
    if (!(await refreshToken())) return showSignIn('', 'in');
    const res = await fetchWithAuth('/api/session', {}, false);
    const data = await res.json().catch(() => ({}));
    if (res.status === 403 && /verif/i.test(data.error ?? '')) {
      const { data: s } = await authCall('get-session');
      pending = { email: s?.user?.email, password: pending?.password };
      await authCall('email-otp/send-verification-otp', { email: pending.email, type: 'email-verification' });
      return showSignIn(data.error, 'verify');
    }
    if (!res.ok) {
      await authCall('sign-out', {}).catch(() => {});
      return showSignIn(data.error || 'Sign-in failed', 'in');
    }
    SESSION.user = data.user;
    const box = $('.acting');
    box.innerHTML = html`<span class="acting-label">Signed in as</span><strong>${data.user.name}</strong>
      <span class="acting-sub">${data.user.is_admin ? 'Admin' : 'Team member'}</span>
      <span class="acting-buttons"><a class="btn ghost small" href="#/profile">My profile</a><button class="btn ghost small" id="sign-out" type="button">Sign out</button></span>`;
    $('#sign-out').onclick = signOut;
  }
  $('#signin').hidden = true;
  $('.shell').hidden = false;
  META = await api('/api/meta');
  [JURIS] = await Promise.all([api('/api/jurisdictions'), loadTeam()]);
  router();
}

view.addEventListener('click', (e) => {
  if (e.target.closest('a, button, input, label, select')) return;
  const target = e.target.closest('[data-href]');
  if (target) location.hash = target.dataset.href;
});
$('#acting-as')?.addEventListener('change', (e) => { localStorage.setItem('actingAs', e.target.value); toast('Working as ' + (TEAM.find((m) => m.id === Number(e.target.value))?.name ?? 'nobody')); });
window.addEventListener('hashchange', router);

// Phones: the sidebar is a top bar; Menu opens the navigation over the page.
function setMenu(open) {
  if (open) document.documentElement.style.setProperty('--topbar', `${Math.round($('.sidebar-top').getBoundingClientRect().bottom + 10)}px`);
  document.body.classList.toggle('menu-open', open);
  $('#menu-toggle')?.setAttribute('aria-expanded', String(open));
  if ($('#menu-toggle')) $('#menu-toggle').textContent = open ? 'Close' : 'Menu';
}
$('#menu-toggle')?.addEventListener('click', () => setMenu(!document.body.classList.contains('menu-open')));
$('#nav')?.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('menu-open')) setMenu(false); });

buildNav();
const HEALTH = await (await fetch('/api/health')).json().catch(() => ({}));
SESSION.auth = Boolean(HEALTH.sign_in);
mountAssistant({ fetchWithAuth });
await start();

// ----- user evidence (paragraph 1.8) -----
async function evidenceView() {
  const S = SURVEY;
  const C = SURVEY_CAMPAIGN;
  const R = await api('/api/survey-request');
  const loc = Object.entries(S.location).map(([country, c]) => {
    const total = c.reduce((a, b) => a + b, 0);
    return { country, total, shares: c.map((n) => n / total), include: (c[0] + c[1] + c[2]) / total };
  }).sort((a, b) => b.include - a.include);
  const pro = S.professionals_location;
  const proTotal = pro.reduce((a, b) => a + b, 0);
  const stack = (shares) => html`<div class="stack">${join(shares, (v, i) => html`<span class="seg s${i}" style="width:${(v * 100).toFixed(2)}%" title="${S.location_labels[i]}: ${pct(v)}">${v >= 0.08 ? pct(v) : ''}</span>`)}</div>`;
  view.innerHTML = html`
    ${raw(pageHead('User evidence', 'Nobody has asked users at scale since 1973. We did.', `${S.by} ${S.respondents.toLocaleString('en-GB')} adults, ${S.investors.toLocaleString('en-GB')} of them investors, plus ${S.professionals} investment professionals.`))}
    <section class="hero goal" style="margin-bottom:24px">
      <div><div class="eyebrow">Conceptual Framework, paragraph 1.8</div><p class="current">${S.para18}</p></div>
      <div><div class="eyebrow">What the evidence says</div><blockquote>70% of investors want the cost of harm in the accounts. <em>The information set the Board provides leaves it out.</em></blockquote>
        <cite>On the Board's own test, the maximum number of primary users is not being served.</cite></div>
    </section>
    <section class="card ask-card" style="margin-bottom:24px">
      <div class="card-head"><div><div class="eyebrow">The headline ask</div><h2>Rerun the survey across every IOSCO member</h2></div><a class="btn" href="#/stakeholders?workstream=investors">Open investor pipeline</a></div>
      <blockquote class="ask-text">${C.ask}</blockquote>
      <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr));margin:18px 0">
        <div class="kpi accent"><div class="label">Signatories</div><div class="value">${R.totals.signatories}</div><div class="sub">Target 25 by March 2027</div></div>
        <div class="kpi accent"><div class="label">Assets behind it</div><div class="value">${bn(R.totals.aum_bn)}</div><div class="sub">Target $2,000bn</div></div>
        <div class="kpi"><div class="label">Countries signed</div><div class="value">${R.totals.countries}</div><div class="sub">Spread beats size</div></div>
        <div class="kpi"><div class="label">Supportive, not yet signed</div><div class="value">${bn(R.totals.pipeline_aum_bn)}</div><div class="sub">Convert these first</div></div>
      </div>
      <div class="grid g-3">
        <div><h3>Why they sign</h3><ol class="steps">${join(C.why_sign, (t) => html`<li><span>${t}</span></li>`)}</ol></div>
        <div><h3>How we get there</h3><ol class="steps">${join(C.plan, (p) => html`<li><b>${p.h}</b><span>${p.t}</span></li>`)}</ol></div>
        <div><h3>Signed</h3><ul class="list-plain">${R.signatories.length ? join(R.signatories, (x) => html`<li><a href="#/stakeholders/${x.id}">${x.name}</a><span class="num muted">${x.aum_bn ? bn(x.aum_bn) : ''}</span></li>`) : raw('<li class="muted">No signatories yet.</li>')}</ul>
          <h3 style="margin-top:18px">Networks to carry it</h3><ul class="list-plain">${join(R.networks, (x) => html`<li><a href="#/stakeholders/${x.id}">${x.name}</a>${stageChip(x.stage)}</li>`)}</ul>
          <p class="reference">${C.bodies}</p></div>
      </div>
    </section>
    ${anchorTable(R)}
    <section class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">${join(S.headlines, (h, i) => html`<div class="kpi ${i === 1 ? 'harm' : 'accent'}"><div class="label">${h.t}</div><div class="value">${h.n}</div><div class="sub">${h.s}</div></div>`)}</section>
    <section class="grid g-2" style="margin-bottom:24px">
      <div class="card"><div class="card-head"><div><h2>What investors expect from their investment</h2><p>${S.investors.toLocaleString('en-GB')} investors, one answer each. Paragraph 1.3 allows only the first.</p></div></div>
        <div class="hbars">${join(S.expectation, (e) => html`<div class="hbar"><span class="hb-label">${e.label}</span><div class="bar ${e.key === 'returns' ? 'harm' : e.key === 'comp' ? '' : 'muted'}"><span style="width:${e.v / 50 * 100}%"></span></div><span class="num">${e.v}%</span></div>`)}</div>
        <p class="reference">Table 4.1. Compensation-related answers total 31% here (32% in the paper, rounding).</p></div>
      <div class="card"><div class="card-head"><div><h2>Should harm be in the accounts, and where?</h2><p>Investors by country, sorted by support for inclusion</p></div></div>
        <div class="legend key">${join(S.location_labels, (l, i) => html`<span><i class="seg s${i}"></i>${l}</span>`)}</div>
        <div class="stacks">${join(loc, (r) => html`<div class="stack-row"><span class="hb-label">${r.country}</span>${stack(r.shares)}<span class="num"><b>${pct(r.include)}</b></span></div>`)}
          <div class="stack-row pro"><span class="hb-label">Investment professionals</span>${stack(pro.map((n) => n / proTotal))}<span class="num"><b>${pct((pro[0] + pro[1] + pro[2]) / proTotal)}</b></span></div></div>
        <p class="reference">Tables 4.18 and 4.24. Right-hand figure is the share wanting harm included, in profit, notes or both.</p></div>
    </section>
    <section class="grid g-main" style="margin-bottom:24px">
      <div class="card"><div class="card-head"><h2>How we use it</h2></div><ol class="steps">${join(S.implication, (t) => html`<li><span>${t}</span></li>`)}</ol></div>
      <div class="card"><div class="card-head"><h2>Government as a primary user</h2></div>
        <div class="kpi" style="border:0;padding:0"><div class="value">${S.government.total}%</div><div class="sub">of investors say yes. Highest ${S.government.high[0]} (${S.government.high[1]}%), lowest ${S.government.low[0]} (${S.government.low[1]}%).</div></div>
        <p class="muted" style="margin-top:14px">Government is already an "other creditor" for tax. This is a second front, not the main ask. Keep it out of paragraph 1.3 conversations.</p>
        <p class="reference">${S.caveat}</p></div>
    </section>`;
}

// ----- legal route (public interest remits) -----
async function legalView(params) {
  const { rows, summary } = await api('/api/legal');
  const types = Object.keys(META.legal_body_types);
  const order = Object.keys(META.legal_status);
  const byJ = new Map();
  for (const r of rows) {
    if (!byJ.has(r.jurisdiction_id)) byJ.set(r.jurisdiction_id, { name: r.jurisdiction_name, id: r.jurisdiction_id, cells: {} });
    (byJ.get(r.jurisdiction_id).cells[r.body_type] ??= []).push(r);
  }
  const ladder = (r) => html`<span class="ladder" title="${r.status_label}">${join(order.slice(1), (k, i) => html`<i class="${i < r.status_index ? 'on' : ''}"></i>`)}</span>`;
  const cell = (list) => list?.length ? join(list, (r) => html`<button class="legal-cell ${r.status}" data-legal="${r.id}">
      <span class="lc-name">${r.body_name}</span>${ladder(r)}
      <span class="lc-status">${r.status_label}${r.conclusion_label ? `, ${r.conclusion_label.toLowerCase()}` : ''}${r.overdue ? ', overdue' : ''}</span></button>`)
    : raw('<span class="muted">None tracked</span>');
  const funnel = [['Tracked', summary.reviews], ['Remit mapped', summary.remits_mapped], ['Counsel instructed', summary.counsel_instructed], ['Opinion final', summary.opinions_final], ['Put on notice', summary.raised]];
  view.innerHTML = html`
    ${raw(pageHead('Legal route', 'Regulators are breaching their own public interest remit', 'Market regulators and audit regulators must serve efficient, fair and transparent markets. Accepting accounts that leave out the cost of harm works against that. Counsel tests the argument jurisdiction by jurisdiction.', '<button class="btn" id="add-legal">Track a regulator</button>'))}
    <section class="chain">${join(LEGAL_ARGUMENT.chain, (c, i) => html`<div class="chain-step"><span class="num">${i + 1}</span><b>${c.h}</b><p>${c.t}</p></div>`)}</section>
    <section class="kpis" style="grid-template-columns:repeat(5,minmax(0,1fr))">${join(funnel, ([l, v], i) => html`<div class="kpi ${i >= 3 ? 'accent' : ''}"><div class="label">${l}</div><div class="value">${v}</div><div class="sub">${i === 0 ? `${summary.jurisdictions} jurisdictions` : pct(summary.reviews ? v / summary.reviews : 0) + ' of regulators'}</div></div>`)}</section>
    <section class="grid g-main">
      <div class="card"><div class="card-head"><div><h2>Every jurisdiction, both regulators</h2><p>The bar shows progress from remit mapped to regulator response. Click a regulator to update it.</p></div></div>
        <div class="table-wrap"><table class="legal-grid"><thead><tr><th>Jurisdiction</th>${join(types, (t) => html`<th>${META.legal_body_types[t]}</th>`)}</tr></thead>
        <tbody>${byJ.size ? join([...byJ.values()], (j) => html`<tr><td><a class="cell-title" href="#/jurisdictions/${j.id}">${j.name}</a></td>${join(types, (t) => html`<td>${cell(j.cells[t])}</td>`)}</tr>`)
          : raw('<tr><td colspan="3" class="empty">No regulators tracked yet.</td></tr>')}</tbody></table></div>
        <p class="reference">${summary.jurisdictions} jurisdictions loaded. Replace or add to them so the list matches the 20 the legal team is working on.</p></div>
      <div class="grid" style="align-content:start">
        <div class="card"><div class="card-head"><h2>Rules of the route</h2></div><ol class="steps">${join(LEGAL_ARGUMENT.rules, (t) => html`<li><span>${t}</span></li>`)}</ol></div>
        <div class="card"><div class="card-head"><h2>Next steps due</h2></div>
          <ul class="list-plain">${join(rows.filter((r) => r.next_step && r.status !== 'responded').sort((a, b) => (a.next_date ?? '9999').localeCompare(b.next_date ?? '9999') || b.status_index - a.status_index).slice(0, 8),
            (r) => html`<li><div><div class="cell-title">${r.body_name}</div><div class="cell-sub">${r.next_step}</div></div><span class="chip ${r.overdue ? 'harm' : 'brass'}">${r.next_date ? fmtShort(r.next_date) : 'No date'}</span></li>`)}</ul></div>
      </div>
    </section>`;
  $('#add-legal').onclick = () => legalForm(null);
  view.querySelectorAll('[data-legal]').forEach((b) => { b.onclick = () => legalForm(rows.find((r) => r.id === Number(b.dataset.legal))); });
}

function legalForm(l) {
  openModal(html`<h2>${l ? l.body_name : 'Track a regulator'}</h2>
    <div class="form-grid">
      <label class="field">Jurisdiction<select name="jurisdiction_id" required>${jurisdictionOptions(l?.jurisdiction_id, 'Choose')}</select></label>
      <label class="field">Type<select name="body_type">${optionsFrom(META.legal_body_types, l?.body_type ?? 'market')}</select></label>
      <label class="field full">Regulator<input name="body_name" required value="${l?.body_name ?? ''}"></label>
      <label class="field full">Statutory public interest remit <small>the wording, needed to mark the remit mapped</small><textarea name="remit_text">${l?.remit_text ?? ''}</textarea></label>
      <label class="field full">Source of the remit<input name="remit_source_url" type="url" value="${l?.remit_source_url ?? ''}"></label>
      <label class="field">Status<select name="status">${optionsFrom(META.legal_status, l?.status ?? 'not_started')}</select></label>
      <label class="field">Counsel<input name="counsel" value="${l?.counsel ?? ''}"></label>
      <label class="field">Opinion link <small>needed for a final opinion</small><input name="opinion_url" type="url" value="${l?.opinion_url ?? ''}"></label>
      <label class="field">Counsel's conclusion<select name="conclusion"><option value="">Not yet</option>${optionsFrom(META.legal_conclusions, l?.conclusion)}</select></label>
      <label class="field">Next step<input name="next_step" value="${l?.next_step ?? ''}"></label>
      <label class="field">Due<input name="next_date" type="date" value="${l?.next_date ?? ''}"></label>
      <label class="field">Lead<select name="owner_id">${memberOptions(l?.owner_id)}</select></label>
      <label class="field full">Notes<textarea name="notes">${l?.notes ?? ''}</textarea></label>
    </div>${raw(modalFoot('Save'))}`,
  async (data) => {
    if (l) await api(`/api/legal/${l.id}`, { method: 'PATCH', body: data });
    else await api('/api/legal', { method: 'POST', body: data });
    toast('Saved');
    router();
  });
}

// ----- anchor long list (ranked asset owners for the survey request) -----
function anchorTable(R) {
  const A = ANCHORS;
  const crm = new Map([...R.signatories, ...R.pipeline].map((x) => [x.name, x]));
  const ranked = A.list.map((a) => ({ ...a, score: 2 * a.fit + a.access + a.weight }))
    .sort((a, b) => a.tier - b.tier || b.score - a.score || (b.aum_bn ?? 0) - (a.aum_bn ?? 0));
  const tierLabel = (t) => A.tiers[t];
  return html`<section class="card" style="margin-bottom:24px">
    <div class="card-head"><div><div class="eyebrow">Finding the anchor five</div><h2>Long list: ${ranked.length} asset owners, ranked</h2><p>${A.method}</p></div></div>
    <div class="table-wrap"><table class="anchors">
      <thead><tr><th class="num">#</th><th>Asset owner</th><th>Tier</th><th class="num">Assets</th><th class="num" title="Fit, scored 1 to 5, counts double">Fit</th><th class="num" title="Access, 1 to 5">Access</th><th class="num" title="Jurisdiction weight, 1 to 5">Weight</th><th class="num">Score</th><th>Why them</th><th>Stage</th></tr></thead>
      <tbody>${join(ranked, (a, i) => {
        const c = crm.get(a.name);
        return html`<tr class="tier-${a.tier}">
          <td class="num">${i + 1}</td>
          <td><div class="cell-title">${c ? raw(html`<a href="#/stakeholders/${c.id}">${a.name}</a>`) : a.name}</div><div class="cell-sub">${a.country}, ${a.type}</div></td>
          <td><span class="chip ${a.tier === 1 ? 'stage acted' : a.tier === 2 ? 'brass' : ''}">${tierLabel(a.tier)}</span></td>
          <td class="num">${a.aum_bn ? bn(a.aum_bn) : ''}</td>
          <td class="num">${a.fit}</td><td class="num">${a.access}</td><td class="num">${a.weight}</td><td class="num"><span class="priority-pill">${a.score}</span></td>
          <td class="why">${a.why}${a.source ? raw(html` <a href="${a.source}" target="_blank" rel="noopener noreferrer">Source</a>`) : ''}${a.caution ? raw(html`<div class="caution">${a.caution}</div>`) : ''}</td>
          <td>${c ? stageChip(c.stage) : raw('<span class="muted">Not in CRM</span>')}</td></tr>`;
      })}</tbody></table></div>
    <p class="reference">${A.caveat}</p>
  </section>`;
}

// ----- Notion: link your own Notion, pull it into the team library -----
// Function declarations, not consts: the app starts (top-level await above) before later consts exist.
function whoQuery() { return SESSION.user ? '' : `?team_member_id=${actingAs() ?? ''}`; }
function whoBody(b = {}) { return SESSION.user ? b : { ...b, team_member_id: actingAs() }; }

async function notionSync(button) {
  const status = $('#notion-sync-status');
  if (button) button.disabled = true;
  let pulled = 0;
  try {
    for (let i = 0; i < 80; i++) {
      const r = await api('/api/notion/sync', { method: 'POST', body: whoBody() });
      pulled += r.updated;
      if (status) status.textContent = `${r.visible} pages visible to your link. ${pulled} pulled in${r.remaining ? `, ${r.remaining} to go...` : '. Up to date.'}`;
      if (!r.remaining) break;
    }
    toast(pulled ? `Pulled ${pulled} pages from Notion` : 'Notion library is up to date');
  } catch (err) {
    toast(err.message, true);
  }
  if (button) button.disabled = false;
  await notionView(new URLSearchParams(), { keepStatus: true });
}

async function notionView(params, { keepStatus = false } = {}) {
  if (params.get('error')) { toast(params.get('error'), true); history.replaceState(null, '', '#/notion'); }
  const justLinked = params.get('linked') === '1';
  if (justLinked) history.replaceState(null, '', '#/notion');
  const keep = keepStatus ? $('#notion-sync-status')?.textContent : '';
  const n = await api(`/api/notion${whoQuery()}`);
  const q = params.get('q') ?? '';
  const pages = await api(`/api/notion/pages?q=${encodeURIComponent(q)}`);
  const isAdmin = !SESSION.auth || SESSION.user?.is_admin;
  const L = n.link;
  const callback = `${location.origin}/api/notion/callback`;

  view.innerHTML = html`
    ${raw(pageHead('Notion', 'Link your Notion and pull it into the CRM', 'Each member links their own Notion. Sync copies every page you share with the link into the team library, where everyone and the assistant can search it. Linking is done here; nothing is set up in Vercel.'))}
    <section class="grid g-2" style="margin-bottom:24px">
      <article class="card">
        <div class="eyebrow">Your link</div>
        ${L ? html`
          <h2>Linked to ${L.workspace_name ?? 'Notion'}</h2>
          <p class="muted">${L.method === 'oauth' ? 'Connected with Notion' : 'Integration secret'}, linked ${fmtDate(L.linked_at)}. Last sync: ${L.last_sync_at ? `${fmtDate(L.last_sync_at)}, ${L.last_sync_status ?? ''}` : 'never'}.</p>
          <p id="notion-sync-status" class="muted">${keep}</p>
          <div class="actions" style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0">
            <button class="btn" id="notion-sync">Sync now</button>
            <button class="btn ghost" id="notion-unlink">Unlink</button>
          </div>
          <form id="notion-parent" class="form-grid" style="grid-template-columns:1fr auto;align-items:end">
            <label class="field">Default page for new pages the assistant creates<input name="default_parent" placeholder="Notion page link or id" value="${L.default_parent ?? ''}"></label>
            <button class="btn ghost">Save</button>
          </form>
          <p class="cell-sub">To add pages: open the page in Notion, menu, Connections, add the link. Sub-pages come with it. Then Sync now.</p>`
        : html`
          <h2>Not linked</h2>
          ${n.app.configured
            ? html`<p class="muted">Choose which pages to share on Notion's screen. You can change them later in Notion.</p><button class="btn" id="notion-connect">Connect Notion</button>`
            : html`<p class="muted">Connect Notion needs a one-off set-up by an admin (below). Until then, link with an integration secret.</p>`}
          <details style="margin-top:16px" ${n.app.configured ? '' : 'open'}>
            <summary>Link with an integration secret</summary>
            <ol class="cell-sub">
              <li>Go to notion.so/profile/integrations, New integration, type Internal, pick your workspace.</li>
              <li>Copy the Internal Integration Secret.</li>
              <li>In Notion, on each page to share: menu, Connections, add the integration.</li>
            </ol>
            <form id="notion-token" class="form-grid">
              <label class="field">Integration secret<input name="token" type="password" autocomplete="off" required placeholder="ntn_..."></label>
              <label class="field">Default page for new pages (optional)<input name="default_parent" placeholder="Notion page link or id"></label>
              <div><button class="btn">Link Notion</button></div>
            </form>
            <p class="cell-sub">The secret is stored in the CRM database and never shown again. Unlink to remove it.</p>
          </details>`}
      </article>
      <article class="card">
        <div class="eyebrow">Team library</div>
        <h2>${n.library.pages} pages pulled in</h2>
        <p class="muted">${n.library.last_synced ? `Last updated ${fmtDate(n.library.last_synced)}.` : 'Nothing pulled in yet.'} Pages stay in the library after a member unlinks; re-sync to refresh them.</p>
        ${n.links.length ? html`<div class="table-wrap"><table><thead><tr><th>Member</th><th>Workspace</th><th>Last sync</th></tr></thead><tbody>
          ${join(n.links, (l) => html`<tr><td>${l.name}</td><td>${l.workspace_name ?? '-'}</td><td>${l.last_sync_at ? fmtDate(l.last_sync_at) : 'never'}</td></tr>`)}
        </tbody></table></div>` : raw('<p class="empty">Nobody has linked Notion yet.</p>')}
      </article>
    </section>
    ${isAdmin ? html`<section class="card" style="margin-bottom:24px">
      <details ${n.app.configured ? '' : 'open'}>
        <summary><span class="eyebrow">Admin</span> Connect Notion set-up ${n.app.configured ? '(done)' : '(one-off)'}</summary>
        <ol class="cell-sub">
          <li>Go to notion.so/profile/integrations, New integration, type Public. Name it True and Fair CRM.</li>
          <li>Under redirect URIs add exactly: <span class="mono">${callback}</span></li>
          <li>Capabilities: read content, update content, insert content. User information is not needed.</li>
          <li>Copy the OAuth client ID and client secret here.</li>
        </ol>
        <form id="notion-app" class="form-grid">
          <label class="field">OAuth client ID<input name="client_id" required value="${n.app.client_id ?? ''}"></label>
          <label class="field">OAuth client secret<input name="client_secret" type="password" autocomplete="off" placeholder="${n.app.configured ? 'Saved. Leave blank to keep it.' : ''}"></label>
          <div><button class="btn">Save</button></div>
        </form>
      </details>
    </section>` : ''}
    <section class="card">
      <div class="card-head"><div><div class="eyebrow">Library</div><h2>Search what has been pulled in</h2></div></div>
      <form id="notion-search" style="margin:12px 0"><input name="q" placeholder="Search titles and text" value="${q}"></form>
      ${pages.length ? html`<div class="table-wrap"><table><thead><tr><th>Page</th><th>Workspace</th><th>Edited</th></tr></thead><tbody>
        ${join(pages, (p) => html`<tr class="row-link" data-notion="${p.id}"><td><strong>${p.title}</strong><div class="cell-sub">${p.snippet}</div></td><td>${p.workspace_name ?? '-'}</td><td>${p.last_edited ? fmtDate(p.last_edited) : ''}</td></tr>`)}
      </tbody></table></div>` : raw(`<p class="empty">${q ? 'No pages match.' : 'Link Notion and sync to fill the library.'}</p>`)}
    </section>`;

  $('#notion-sync')?.addEventListener('click', (e) => notionSync(e.currentTarget));
  $('#notion-unlink')?.addEventListener('click', async () => {
    if (!confirm('Unlink your Notion? Pages already in the library stay.')) return;
    await api(`/api/notion/link${whoQuery()}`, { method: 'DELETE' });
    toast('Notion unlinked');
    notionView(new URLSearchParams());
  });
  $('#notion-connect')?.addEventListener('click', async () => {
    try {
      const r = await api('/api/notion/connect', { method: 'POST', body: whoBody({ redirect_uri: callback }) });
      location.href = r.url;
    } catch (err) { toast(err.message, true); }
  });
  $('#notion-token')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/notion/token', { method: 'POST', body: whoBody(formData(e.target)) });
      toast('Notion linked. Pulling your pages in.');
      await notionView(new URLSearchParams());
      notionSync($('#notion-sync'));
    } catch (err) { toast(err.message, true); }
  });
  $('#notion-parent')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('/api/notion/link', { method: 'PATCH', body: whoBody(formData(e.target)) }); toast('Default page saved'); } catch (err) { toast(err.message, true); }
  });
  $('#notion-app')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('/api/notion/app', { method: 'POST', body: formData(e.target) }); toast('Connect Notion is set up'); notionView(new URLSearchParams()); } catch (err) { toast(err.message, true); }
  });
  $('#notion-search')?.addEventListener('submit', (e) => { e.preventDefault(); location.hash = `#/notion?q=${encodeURIComponent(new FormData(e.target).get('q'))}`; });
  view.querySelectorAll('[data-notion]').forEach((row) => row.addEventListener('click', async () => {
    const p = await api(`/api/notion/page?id=${encodeURIComponent(row.dataset.notion)}`);
    openModal(html`<h2>${p.title}</h2><p class="cell-sub">${p.workspace_name ?? ''}${p.last_edited ? `, edited ${fmtDate(p.last_edited)}` : ''}. ${p.url ? raw(`<a href="${esc(p.url)}" target="_blank" rel="noopener">Open in Notion</a>`) : ''}</p>
      <div class="notion-body">${p.body || 'This page has no text.'}</div><div class="foot"><button class="btn" value="cancel">Close</button></div>`, async () => {});
  }));
  if (justLinked) { toast('Notion linked. Pulling your pages in.'); notionSync($('#notion-sync')); }
}

// ----- Meetings: notes from Fireflies, Granola, Zoom, Teams, Google Meet, a webhook, pasted notes and
// our own notetaker, in one register, linked to stakeholders, logged and turned into follow-ups -----
// Function declarations only: the app starts before later consts exist.
function meetingTabs() { return [['new', 'To review'], ['reviewed', 'Reviewed'], ['ignored', 'Not campaign'], ['all', 'All']]; }
function meetingTools() {
  return [
    ['fireflies', 'Fireflies', 'key', 'Fireflies, Integrations, Fireflies API: copy your API key.'],
    ['granola', 'Granola', 'key', 'Granola, Settings, API: create a key (grn_...). Needs a Business or Enterprise plan.'],
    ['zoom', 'Zoom', 'account', 'Cloud recording transcripts and AI Companion summaries for your Zoom account. Uses the campaign\'s Zoom app.'],
    ['teams', 'Microsoft Teams', 'account', 'Transcripts of Teams meetings you organise. Uses the campaign\'s Microsoft 365 app.'],
    ['google', 'Google Meet', 'oauth', 'Transcripts and Gemini notes from Google Meet calls you join. You approve access on Google\'s own screen.'],
  ];
}
function meetingSourceChip(src, sources) { return html`<span class="chip">${sources?.[src] ?? src}</span>`; }

async function meetingSync(provider, button) {
  if (button) button.disabled = true;
  let kept = 0, skipped = 0;
  try {
    for (let i = 0; i < 40; i++) {
      const r = await api('/api/meetings/sync', { method: 'POST', body: whoBody({ provider }) });
      kept += r.kept; skipped += r.skipped;
      const s = $(`#sync-${provider}`);
      if (s) s.textContent = `${kept} campaign meetings kept, ${skipped} other meetings left out${r.remaining ? `, ${r.remaining} to go...` : '. Up to date.'}`;
      if (!r.remaining) break;
    }
    toast(kept ? `${kept} campaign meetings pulled in` : 'No new campaign meetings');
  } catch (err) { toast(err.message, true); }
  if (button) button.disabled = false;
  router();
}

async function meetingsView(params) {
  if (params.get('error')) { toast(params.get('error'), true); history.replaceState(null, '', '#/meetings'); }
  if (params.get('linked')) { toast('Google linked. Pulling your campaign meetings in.'); history.replaceState(null, '', '#/meetings'); meetingSync(params.get('linked')); }
  const show = meetingTabs().some(([k]) => k === params.get('show')) ? params.get('show') : 'new';
  const q = params.get('q') ?? '';
  const [setup, rows] = await Promise.all([api(`/api/meetings/setup${whoQuery()}`), api(`/api/meetings?status=${show}&q=${encodeURIComponent(q)}`)]);
  const mine = Object.fromEntries(setup.links.map((l) => [l.provider, l]));
  const isAdmin = !SESSION.auth || SESSION.user?.is_admin;
  const appReady = (p) => (p === 'zoom' ? setup.apps.zoom.configured : p === 'teams' ? setup.apps.teams.configured : p === 'google' ? setup.apps.google.configured : true);
  const callback = `${location.origin}/api/meetings/callback`;

  view.innerHTML = html`
    ${raw(pageHead('Meetings', 'Every campaign meeting, in one place', 'Notes from Fireflies, Granola, Zoom, Teams and Google Meet, from any other tool through a webhook, pasted notes, and our own notetaker. Only campaign meetings are kept: a campaign contact or stakeholder domain among the attendees, a stakeholder named in the title, or a campaign keyword. Each meeting is linked to its stakeholders; review it, log it to the engagement log and turn its action items into follow-ups.',
      '<a class="btn" href="#/meetings/record">Record a meeting</a><button class="btn ghost" id="send-bot">Send the notetaker bot</button><button class="btn ghost" id="add-notes">Add notes</button>'))}
    <section class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">
      <div class="kpi ${setup.counts.to_review ? 'accent' : ''}"><div class="label">To review</div><div class="value">${setup.counts.to_review}</div><div class="sub">Not yet logged or dismissed</div></div>
      <div class="kpi"><div class="label">In the register</div><div class="value">${setup.counts.total}</div><div class="sub">Campaign meetings, all sources</div></div>
      <div class="kpi"><div class="label">Your links</div><div class="value">${setup.links.filter((l) => l.provider !== 'webhook').length}</div><div class="sub">${setup.team.length} links across the team</div></div>
    </section>
    <nav class="tabs">${join(meetingTabs(), ([k, l]) => html`<a class="${k === show ? 'active' : ''}" href="#/meetings?show=${k}">${l}</a>`)}</nav>
    <section class="card" style="margin-bottom:24px">
      <form id="meeting-search" style="margin:0 0 12px"><input name="q" placeholder="Search titles, notes, transcripts and attendees" value="${q}"></form>
      <div class="table-wrap"><table><thead><tr><th>When</th><th>Meeting</th><th>Source</th><th>Stakeholders</th><th>Logged</th></tr></thead>
      <tbody>${rows.length ? join(rows, (m) => html`<tr class="link" data-href="#/meetings/${m.id}">
        <td class="num muted" style="white-space:nowrap">${fmtDate(m.occurred_at)}</td>
        <td><div class="cell-title">${m.title}</div><div class="cell-sub">${m.summary_start.slice(0, 160)}</div></td>
        <td>${meetingSourceChip(m.source, setup.sources)}</td>
        <td>${m.stakeholders.length ? join(m.stakeholders, (s) => html`<span class="chip ink">${s.name}</span> `) : raw('<span class="muted">None linked</span>')}</td>
        <td class="num">${m.logged ? `${m.logged} logged` : ''}${m.follow_ups ? `, ${m.follow_ups} follow-ups` : ''}</td></tr>`)
        : raw(`<tr><td colspan="5" class="empty">${q ? 'No meetings match.' : show === 'new' ? 'Nothing to review. Link a tool below, record a meeting or add notes.' : 'Nothing here.'}</td></tr>`)}</tbody></table></div>
    </section>

    <section class="card" style="margin-bottom:24px">
      <div class="card-head"><div><div class="eyebrow">Your links</div><h2>Connect your note-taking tools</h2><p>Each member links their own. Sync reads your meetings since the last sync (the first sync looks back 60 days) and keeps only campaign meetings; the rest are read in passing and never stored. Linked tools also sync daily.</p></div></div>
      <div class="grid g-2">
        ${join(meetingTools(), ([p, label, how, help]) => {
          const l = mine[p];
          if (l) return html`<article class="card"><div class="eyebrow">${label}</div><h3>Linked${l.account ? `: ${l.account}` : ''}</h3>
            <p class="cell-sub">Linked ${fmtDate(l.linked_at)}. Last sync: ${l.last_sync_at ? `${fmtDate(l.last_sync_at)}, ${l.last_sync_status ?? ''}` : 'never'}.</p>
            <p class="cell-sub" id="sync-${p}"></p>
            <div style="display:flex;gap:8px"><button class="btn small" data-sync="${p}">Sync now</button><button class="btn ghost small" data-unlink="${p}">Unlink</button></div></article>`;
          if (!appReady(p)) return html`<article class="card"><div class="eyebrow">${label}</div><h3>Not available yet</h3><p class="cell-sub">${help}</p><p class="cell-sub">${p === 'teams' ? 'Needs the Microsoft 365 connection with transcript permissions (docs/meetings-setup.md).' : 'An admin needs to complete the one-off set-up below.'}</p></article>`;
          return html`<article class="card"><div class="eyebrow">${label}</div><h3>Not linked</h3><p class="cell-sub">${help}</p>
            ${how === 'oauth' ? html`<button class="btn small" data-connect="${p}">Connect Google</button>`
            : html`<form class="form-grid row-form" data-link="${p}">
              ${how === 'key' ? html`<label class="field">API key<input name="api_key" type="password" autocomplete="off" required></label>`
                : html`<label class="field">Your ${label} sign-in email<input name="account" type="email" value="${SESSION.user?.email ?? ''}" required></label>`}
              <button class="btn small">Link</button></form>`}</article>`;
        })}
        <article class="card"><div class="eyebrow">Any other tool</div><h3>${mine.webhook ? 'Webhook on' : 'Webhook'}</h3>
          <p class="cell-sub">Otter, Fathom, tl;dv, Read.ai, Fellow, Avoma, Claude Meetings or anything Zapier or Make can reach: send each finished meeting to your own address. JSON fields: title, date, attendees (names or emails), summary, action_items, transcript, url, id.</p>
          ${mine.webhook ? html`<p class="cell-sub">Last received: ${mine.webhook.last_sync_at ? `${fmtDate(mine.webhook.last_sync_at)}, ${mine.webhook.last_sync_status ?? ''}` : 'nothing yet'}.</p>` : ''}
          <p class="cell-sub" id="webhook-out"></p>
          <div style="display:flex;gap:8px"><button class="btn small" id="webhook-key">${mine.webhook ? 'Replace my webhook key' : 'Create my webhook address'}</button>${mine.webhook ? raw('<button class="btn ghost small" data-unlink="webhook">Turn off</button>') : ''}</div></article>
      </div>
      ${setup.team.length ? html`<p class="reference">Team links: ${join(setup.team, (t) => html`${t.name} (${setup.sources[t.provider] ?? t.provider}${t.last_sync_at ? `, synced ${ago(t.last_sync_at)}` : ''}). `)}</p>` : ''}
    </section>

    ${setup.bots.length ? html`<section class="card" style="margin-bottom:24px"><div class="card-head"><div><div class="eyebrow">Our notetaker bot</div><h2>Calls the bot was sent to</h2></div></div>
      <div class="table-wrap"><table><thead><tr><th>Sent</th><th>Call</th><th>By</th><th>Status</th><th></th></tr></thead><tbody>
      ${join(setup.bots, (b) => html`<tr><td class="num muted">${fmtDate(b.created_at)}</td><td><div class="cell-title">${b.title ?? 'Untitled call'}</div><div class="cell-sub mono">${b.meeting_url.slice(0, 60)}</div></td>
        <td>${b.requested_by_name ?? ''}</td><td>${b.meeting_id ? raw(html`<a href="#/meetings/${b.meeting_id}">Notes ready</a>`) : cap(b.status)}${b.error ? raw(html`<div class="cell-sub">${b.error}</div>`) : ''}</td>
        <td>${b.meeting_id ? '' : raw(html`<button class="btn ghost small" data-bot="${b.id}">Check</button>`)}</td></tr>`)}</tbody></table></div></section>` : ''}

    ${isAdmin ? html`<section class="card" style="margin-bottom:24px"><details>
      <summary><span class="eyebrow">Admin</span> One-off set-up: Zoom, Google Meet and the notetaker bot</summary>
      <p class="cell-sub">Secrets are stored in the CRM database and never shown again. Leave a secret blank to keep the saved one. Full steps: docs/meetings-setup.md.</p>
      <h3>Zoom ${setup.apps.zoom.configured ? '(done)' : ''}</h3>
      <ol class="cell-sub"><li>Zoom App Marketplace, Develop, Build App, Server-to-Server OAuth.</li><li>Scopes: cloud_recording:read:list_user_recordings:admin, cloud_recording:read:recording:admin, meeting:read:summary:admin, meeting:read:list_past_participants:admin.</li><li>Activate, then copy the account ID, client ID and client secret here.</li></ol>
      <form class="form-grid" data-app="zoom">
        <label class="field">Account ID<input name="zoom_account_id" value="${setup.apps.zoom.account_id ?? ''}" required></label>
        <label class="field">Client ID<input name="zoom_client_id" value="${setup.apps.zoom.client_id ?? ''}" required></label>
        <label class="field">Client secret<input name="zoom_client_secret" type="password" autocomplete="off" placeholder="${setup.apps.zoom.configured ? 'Saved' : ''}"></label>
        <div><button class="btn small">Save Zoom</button></div></form>
      <h3>Google Meet ${setup.apps.google.configured ? '(done)' : ''}</h3>
      <ol class="cell-sub"><li>Google Cloud console: enable the Google Meet REST API. OAuth consent screen: internal (Workspace) or add testers.</li><li>Credentials, OAuth client ID, Web application. Authorised redirect URI: <span class="mono" style="overflow-wrap:anywhere">${callback}</span></li><li>Copy the client ID and secret here.</li></ol>
      <form class="form-grid" data-app="google">
        <label class="field">Client ID<input name="google_client_id" value="${setup.apps.google.client_id ?? ''}" required></label>
        <label class="field">Client secret<input name="google_client_secret" type="password" autocomplete="off" placeholder="${setup.apps.google.configured ? 'Saved' : ''}"></label>
        <div><button class="btn small">Save Google</button></div></form>
      <h3>Notetaker bot ${setup.apps.recall.configured ? '(done)' : ''}</h3>
      <p class="cell-sub">The bot joins Zoom, Teams and Google Meet calls as "True and Fair notetaker", records and transcribes, and the CRM writes the notes. It runs on Recall.ai: create an API key in the Recall.ai dashboard for the region your workspace is in.</p>
      <form class="form-grid" data-app="recall">
        <label class="field">Recall.ai API key<input name="recall_api_key" type="password" autocomplete="off" placeholder="${setup.apps.recall.configured ? 'Saved' : ''}"></label>
        <label class="field">Region<select name="recall_region">${listOptions(['eu-central-1', 'us-east-1', 'us-west-2', 'ap-northeast-1'], setup.apps.recall.region)}</select></label>
        <div><button class="btn small">Save bot</button></div></form>
      <p class="cell-sub">Summaries for transcripts that arrive without one use the assistant's key: ${setup.apps.summariser ? 'on' : 'off (ANTHROPIC_API_KEY not set), so transcripts are stored without a summary'}.</p>
    </details></section>` : ''}`;

  $('#meeting-search').addEventListener('submit', (e) => { e.preventDefault(); location.hash = `#/meetings?show=${show}&q=${encodeURIComponent(new FormData(e.target).get('q'))}`; });
  view.querySelectorAll('[data-sync]').forEach((b) => b.addEventListener('click', () => meetingSync(b.dataset.sync, b)));
  view.querySelectorAll('[data-unlink]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Unlink this tool? Meetings already in the register stay.')) return;
    await api(`/api/meetings/link?provider=${b.dataset.unlink}${SESSION.user ? '' : `&team_member_id=${actingAs() ?? ''}`}`, { method: 'DELETE' });
    toast('Unlinked'); router();
  }));
  view.querySelectorAll('[data-link]').forEach((f) => f.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/meetings/link', { method: 'POST', body: whoBody({ ...formData(f), provider: f.dataset.link }) });
      toast('Linked. Pulling your campaign meetings in.');
      meetingSync(f.dataset.link);
    } catch (err) { toast(err.message, true); }
  }));
  view.querySelectorAll('[data-connect]').forEach((b) => b.addEventListener('click', async () => {
    try { location.href = (await api('/api/meetings/connect', { method: 'POST', body: whoBody({ redirect_uri: callback }) })).url; } catch (err) { toast(err.message, true); }
  }));
  view.querySelectorAll('[data-app]').forEach((f) => f.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('/api/meetings/apps', { method: 'POST', body: { ...formData(f), app: f.dataset.app } }); toast('Saved'); router(); } catch (err) { toast(err.message, true); }
  }));
  view.querySelectorAll('[data-bot]').forEach((b) => b.addEventListener('click', async () => {
    try { const r = await api(`/api/meetings/bots/${b.dataset.bot}/refresh`, { method: 'POST' }); toast(r.meeting_id ? 'Notes are ready' : `Status: ${r.status}`); router(); } catch (err) { toast(err.message, true); }
  }));
  $('#webhook-key').addEventListener('click', async () => {
    if (mine.webhook && !confirm('Replace your webhook key? Tools using the old address stop working until you update them.')) return;
    try {
      const r = await api('/api/meetings/webhook-key', { method: 'POST', body: whoBody() });
      $('#webhook-out').innerHTML = html`Copy now, it is shown once. POST JSON to <span class="mono">${location.origin}${r.path}</span> with the header <span class="mono">Authorization: Bearer ${r.key}</span>. Keep the key private: anyone with it can add meetings in your name.`.__html;
    } catch (err) { toast(err.message, true); }
  });
  $('#add-notes').addEventListener('click', () => meetingNotesForm());
  $('#send-bot').addEventListener('click', () => {
    if (!setup.apps.recall.configured) return toast('An admin needs to set up the notetaker bot first (Admin section below).', true);
    openModal(html`<h2>Send the notetaker bot</h2><p class="muted" style="margin:-10px 0 0">It joins as "True and Fair notetaker". Tell the other side it is recording; in some calls the host must admit it.</p>
      <div class="form-grid">
        <label class="field full">Meeting link <small>Zoom, Teams or Google Meet</small><input name="meeting_url" type="url" required></label>
        <label class="field">Title<input name="title" placeholder="For example: call with the fund's CIO"></label>
        <label class="field">Join at <small>blank: now</small><input name="join_at" type="datetime-local"></label>
      </div>${raw(modalFoot('Send the bot'))}`, async (data) => {
      if (data.join_at) data.join_at = new Date(data.join_at).toISOString();
      await api('/api/meetings/bots', { method: 'POST', body: whoBody(data) });
      toast('Bot sent. The notes arrive here when the call ends.');
      router();
    });
  });
}

async function stakeholderPicker(name = 'stakeholder_ids', multiple = true) {
  const list = await api('/api/stakeholders');
  return html`<select name="${name}" ${multiple ? 'multiple size="6"' : ''}>${multiple ? '' : raw('<option value="">Choose</option>')}${join(list.sort((a, b) => a.name.localeCompare(b.name)), (s) => html`<option value="${s.id}">${s.name}</option>`)}</select>`;
}
function selectedIds(form, name) { return [...form.querySelectorAll(`select[name="${name}"] option:checked`)].map((o) => Number(o.value)).filter(Boolean); }

async function meetingNotesForm() {
  const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const picker = await stakeholderPicker();
  openModal(html`<h2>Add meeting notes</h2><p class="muted" style="margin:-10px 0 0">From any tool, or your own notes. Paste a transcript and the notes are written for you if there is no summary.</p>
    <div class="form-grid">
      <label class="field">Title<input name="title" required></label>
      <label class="field">When<input name="occurred_at" type="datetime-local" value="${now}" required></label>
      <label class="field full">Attendees <small>names or emails, comma separated</small><input name="attendees"></label>
      <label class="field full">Notes or summary<textarea name="summary" rows="6"></textarea></label>
      <label class="field full">Action items <small>one per line</small><textarea name="action_items" rows="3"></textarea></label>
      <label class="field full">Transcript <small>optional</small><textarea name="transcript" rows="4"></textarea></label>
      <label class="field">Link to the recording or notes<input name="url" type="url"></label>
      <label class="field">Stakeholders <small>Ctrl or Cmd to pick several</small>${picker}</label>
    </div>${raw(modalFoot('Add'))}`, async (data, form) => {
    data.occurred_at = new Date(data.occurred_at).toISOString();
    const m = await api('/api/meetings', { method: 'POST', body: whoBody({ ...data, stakeholder_ids: selectedIds(form, 'stakeholder_ids') }) });
    toast('Added');
    location.hash = `#/meetings/${m.id}`;
  });
}

async function meetingDetail(_, id) {
  const m = await api(`/api/meetings/${id}`);
  const logged = new Set(m.activities.map((a) => a.stakeholder_id));
  const toLog = m.stakeholders.filter((s) => !logged.has(s.id));
  const madeTasks = new Set(m.tasks.map((t) => t.title));
  const picker = await stakeholderPicker('stakeholder_id', false);
  view.innerHTML = html`
    ${raw(pageHead(`Meeting, ${m.source_label}`, m.title, `${fmtDate(m.occurred_at)}${m.duration_min ? `, ${m.duration_min} minutes` : ''}${m.organiser ? `. Organiser: ${m.organiser}` : ''}. Added by ${m.imported_by_name ?? 'a tool'}${m.matched_on ? `; kept because: ${m.matched_on}` : ''}.`,
      `<a class="btn ghost" href="#/meetings">All meetings</a>${m.url ? `<a class="btn ghost" href="${esc(m.url)}" target="_blank" rel="noopener noreferrer">Open in ${esc(m.source_label)}</a>` : ''}`))}
    <section class="grid g-main">
      <div class="grid" style="align-content:start">
        <div class="card"><div class="card-head"><h2>Summary</h2><button class="btn ghost small" id="edit-meeting">Edit</button></div>
          <div class="notion-body">${m.summary || 'No summary. Add one with Edit, or read the transcript.'}</div></div>
        <div class="card"><div class="card-head"><div><h2>Action items</h2><p>Tick the ones to put on the Follow-ups screen. Each follow-up links back here.</p></div></div>
          ${m.action_list.length ? html`<form id="make-tasks"><div style="display:grid;gap:8px;margin-bottom:14px">${join(m.action_list, (a, i) => html`<label style="display:grid;grid-template-columns:18px 1fr;gap:10px;align-items:start;font-weight:400"><input type="checkbox" name="item" value="${i}" style="width:auto;margin-top:3px" ${madeTasks.has(a) ? 'disabled' : ''}><span>${a}${madeTasks.has(a) ? raw(' <span class="chip stage">Follow-up made</span>') : ''}</span></label>`)}</div>
            <div class="form-grid row-form cols-4">
              <label class="field">Due<input name="due_date" type="date"></label>
              <label class="field">Assign to<select name="assigned_to">${memberOptions(actingAs())}</select></label>
              <label class="field">Stakeholder<select name="stakeholder_id"><option value="">None</option>${join(m.stakeholders, (s) => html`<option value="${s.id}">${s.name}</option>`)}</select></label>
              <button class="btn small">Create follow-ups</button></div></form>` : raw('<p class="empty">No action items recorded. Add them with Edit.</p>')}
          ${m.tasks.length ? html`<h3>Follow-ups from this meeting</h3><ul class="list-plain">${raw(m.tasks.map((t) => taskRow(t)).join(''))}</ul>` : ''}</div>
        ${m.transcript ? html`<div class="card"><details><summary><strong>Transcript</strong> <span class="muted">${Math.round(m.transcript.length / 1000)}k characters</span></summary><pre class="mail-body">${m.transcript}</pre></details></div>` : ''}
      </div>
      <div class="grid" style="align-content:start">
        <div class="card"><div class="card-head"><h2>Stakeholders</h2></div>
          ${m.stakeholders.length ? html`<ul class="list-plain">${join(m.stakeholders, (s) => html`<li><span><a href="#/stakeholders/${s.id}">${s.name}</a> ${stageChip(s.stage)}<div class="cell-sub">${s.matched_by === 'auto' ? `Matched: ${s.reason}` : s.reason ?? 'Linked by hand'}${logged.has(s.id) ? '. Logged.' : ''}</div></span>
            ${logged.has(s.id) ? '' : raw(html`<button class="btn ghost small" data-unlink-s="${s.id}">Remove</button>`)}</li>`)}</ul>` : raw('<p class="empty">No stakeholder matched. Link one below.</p>')}
          <form id="link-s" class="form-grid row-form"><label class="field">Link a stakeholder${picker}</label><button class="btn ghost small">Link</button></form></div>
        <div class="card"><div class="card-head"><div><h2>Log to the engagement log</h2><p>${toLog.length ? 'One entry per stakeholder, dated the day of the meeting. Same rules as Log engagement: interested moves to engaged, agreed to committed.' : m.stakeholders.length ? 'Logged for every linked stakeholder.' : 'Link a stakeholder first.'}</p></div></div>
          ${toLog.length ? html`<form id="log-meeting" class="form-grid">
            <label class="field">Outcome<select name="outcome">${optionsFrom(META.outcomes, 'spoke', (v) => v.label)}</select></label>
            <label class="field">Direction<select name="direction"><option value="outbound">We set it up</option><option value="inbound">They came to us</option></select></label>
            ${join(toLog, (s) => html`<label class="field">${s.name}: with<select name="contact_${s.id}"><option value="">Organisation generally</option>${join(s.contacts, (c) => html`<option value="${c.id}">${c.name}</option>`)}</select></label>`)}
            <label class="field full">Summary for the log<textarea name="summary" rows="5">${[m.title, m.summary].filter(Boolean).join('\n\n').slice(0, 9000)}</textarea></label>
            <div><button class="btn">Log for ${toLog.length} ${toLog.length === 1 ? 'stakeholder' : 'stakeholders'}</button></div></form>` : ''}
          ${m.activities.length ? html`<ul class="list-plain">${join(m.activities, (a) => html`<li><span><a href="#/stakeholders/${a.stakeholder_id}">${a.stakeholder_name}</a>: ${META.outcomes[a.outcome]?.label} <span class="cell-sub">${a.member_name ?? ''}</span></span></li>`)}</ul>` : ''}</div>
        <div class="card"><div class="card-head"><h2>Review</h2></div>
          <p class="muted">${m.status === 'new' ? 'To review.' : `${META_MEETING_STATUS(m.status)}${m.reviewed_by_name ? ` by ${m.reviewed_by_name}` : ''}${m.reviewed_at ? `, ${fmtDate(m.reviewed_at)}` : ''}.`}</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${m.status !== 'reviewed' ? raw('<button class="btn ghost small" data-status="reviewed">Mark reviewed</button>') : ''}
            ${m.status !== 'ignored' ? raw('<button class="btn ghost small" data-status="ignored">Not a campaign meeting</button>') : ''}
            ${m.status !== 'new' ? raw('<button class="btn ghost small" data-status="new">Back to review</button>') : ''}
            ${(!SESSION.auth || SESSION.user?.is_admin) && !m.activities.length ? raw('<button class="btn ghost small" id="del-meeting">Delete</button>') : ''}</div></div>
        <div class="card"><div class="card-head"><h2>Attendees</h2></div>
          ${m.attendees.length ? html`<ul class="list-plain">${join(m.attendees, (a) => html`<li><span>${a.name ?? a.email}${a.name && a.email ? raw(html` <span class="cell-sub">${a.email}</span>`) : ''}</span></li>`)}</ul>` : raw('<p class="empty">Not recorded.</p>')}
          ${m.notes ? html`<h3>Our notes</h3><p style="white-space:pre-wrap">${m.notes}</p>` : ''}</div>
      </div>
    </section>`;

  bindTaskChecks();
  $('#edit-meeting').onclick = () => openModal(html`<h2>Edit meeting</h2><div class="form-grid">
      <label class="field full">Title<input name="title" required value="${m.title}"></label>
      <label class="field full">Summary<textarea name="summary" rows="8">${m.summary ?? ''}</textarea></label>
      <label class="field full">Action items <small>one per line</small><textarea name="action_items" rows="5">${m.action_items ?? ''}</textarea></label>
      <label class="field full">Our notes <small>context the tool missed</small><textarea name="notes" rows="3">${m.notes ?? ''}</textarea></label>
    </div>${raw(modalFoot('Save'))}`, async (data) => { await api(`/api/meetings/${m.id}`, { method: 'PATCH', body: data }); toast('Saved'); router(); });
  $('#make-tasks')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const picked = [...f.querySelectorAll('input[name=item]:checked')].map((c) => m.action_list[Number(c.value)]);
    if (!picked.length) return toast('Tick at least one action item', true);
    const d = formData(f);
    try {
      await api(`/api/meetings/${m.id}/tasks`, { method: 'POST', body: whoBody({ items: picked.map((title) => ({ title: title.slice(0, 300), due_date: d.due_date || null, assigned_to: d.assigned_to || null, stakeholder_id: d.stakeholder_id || null })) }) });
      toast(`${picked.length} ${picked.length === 1 ? 'follow-up' : 'follow-ups'} created`); router();
    } catch (err) { toast(err.message, true); }
  });
  $('#link-s').addEventListener('submit', async (e) => {
    e.preventDefault();
    const sid = formData(e.target).stakeholder_id;
    if (!sid) return toast('Choose a stakeholder', true);
    try { await api(`/api/meetings/${m.id}/stakeholders`, { method: 'POST', body: { stakeholder_id: Number(sid) } }); toast('Linked'); router(); } catch (err) { toast(err.message, true); }
  });
  view.querySelectorAll('[data-unlink-s]').forEach((b) => b.addEventListener('click', async () => {
    try { await api(`/api/meetings/${m.id}/stakeholders/${b.dataset.unlinkS}`, { method: 'DELETE' }); router(); } catch (err) { toast(err.message, true); }
  }));
  $('#log-meeting')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = formData(e.target);
    const contacts = Object.fromEntries(toLog.map((s) => [s.id, d[`contact_${s.id}`] ? Number(d[`contact_${s.id}`]) : null]));
    try {
      const r = await api(`/api/meetings/${m.id}/log`, { method: 'POST', body: whoBody({ outcome: d.outcome, direction: d.direction, summary: d.summary, contacts }) });
      const moved = r.logged.filter((x) => x.stage_moved_to);
      toast(`Logged for ${r.logged.length}.${moved.length ? ` ${moved.length} moved stage.` : ''}`); router();
    } catch (err) { toast(err.message, true); }
  });
  view.querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', async () => {
    try { await api(`/api/meetings/${m.id}`, { method: 'PATCH', body: { status: b.dataset.status } }); toast('Saved'); router(); } catch (err) { toast(err.message, true); }
  }));
  $('#del-meeting')?.addEventListener('click', async () => {
    if (!confirm('Delete this meeting from the register? Follow-ups made from it stay.')) return;
    try { await api(`/api/meetings/${m.id}`, { method: 'DELETE' }); toast('Deleted'); location.hash = '#/meetings'; } catch (err) { toast(err.message, true); }
  });
}
function META_MEETING_STATUS(s) { return { new: 'To review', reviewed: 'Reviewed', ignored: 'Marked not a campaign meeting' }[s] ?? s; }

// Our notetaker, in the browser: live transcription through the browser's speech recognition (Chrome
// and Edge), then the CRM writes the summary and action items. For a meeting in a room, or a call on
// speaker. To capture both sides of an online call reliably, send the notetaker bot instead.
async function meetingRecord() {
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const picker = await stakeholderPicker();
  view.innerHTML = html`
    ${raw(pageHead('Meetings', 'Record a meeting', 'Our own notetaker. It transcribes what the microphone hears as you go; you can correct the text at any point. When you finish, the CRM writes the summary and action items and puts the meeting in the register. Tell everyone in the room it is recording before you start.', '<a class="btn ghost" href="#/meetings">All meetings</a>'))}
    ${Rec ? '' : raw('<div class="card"><p class="notice harm">This browser cannot transcribe. Use Chrome or Edge, or type the notes below and save them; or send the notetaker bot to an online call.</p></div>')}
    <section class="grid g-main">
      <div class="card">
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:12px">
          <button class="btn" id="rec-start" ${Rec ? '' : 'disabled'}>Start recording</button>
          <button class="btn ghost" id="rec-stop" disabled>Pause</button>
          <span class="muted" id="rec-state">Not recording</span>
        </div>
        <label class="field">Transcript<textarea id="rec-text" rows="18" placeholder="The transcript appears here."></textarea></label>
        <p class="cell-sub" id="rec-interim"></p>
      </div>
      <div class="card"><form id="rec-form" class="form-grid">
        <label class="field full">Title<input name="title" required placeholder="For example: meeting with the fund's head of stewardship"></label>
        <label class="field full">Attendees <small>names or emails, comma separated</small><input name="attendees"></label>
        <label class="field full">Stakeholders <small>Ctrl or Cmd to pick several</small>${picker}</label>
        <label class="field full">Your notes <small>optional, added to the summary</small><textarea name="notes" rows="4"></textarea></label>
        <div><button class="btn">Finish and save</button></div>
      </form></div>
    </section>`;

  const text = $('#rec-text'), state = $('#rec-state'), interim = $('#rec-interim');
  const startedAt = new Date();
  let rec = null, on = false;
  const begin = () => {
    rec = new Rec();
    rec.lang = 'en-GB';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let live = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) text.value += (text.value && !text.value.endsWith('\n') ? ' ' : '') + r[0].transcript.trim();
        else live += r[0].transcript;
      }
      interim.textContent = live;
      text.scrollTop = text.scrollHeight;
    };
    rec.onerror = (e) => { if (e.error === 'not-allowed') { on = false; toast('Microphone access was refused', true); state.textContent = 'Not recording'; } };
    rec.onend = () => { if (on) { text.value += '\n'; begin(); } };
    rec.start();
  };
  $('#rec-start').onclick = () => { on = true; begin(); state.textContent = 'Recording'; $('#rec-start').disabled = true; $('#rec-stop').disabled = false; };
  $('#rec-stop').onclick = () => { on = false; rec?.stop(); state.textContent = 'Paused'; $('#rec-start').disabled = false; $('#rec-start').textContent = 'Resume'; $('#rec-stop').disabled = true; };
  $('#rec-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    on = false; rec?.stop();
    const d = formData(e.target);
    if (!text.value.trim() && !d.notes) return toast('Nothing recorded and no notes', true);
    const btn = e.target.querySelector('button');
    btn.disabled = true; btn.textContent = 'Writing the notes...';
    try {
      const m = await api('/api/meetings', { method: 'POST', body: whoBody({
        source: 'notetaker', title: d.title, attendees: d.attendees, transcript: text.value.trim() || null, summary: text.value.trim() ? null : d.notes,
        occurred_at: startedAt.toISOString(), duration_min: Math.round((Date.now() - startedAt) / 60000), stakeholder_ids: selectedIds(e.target, 'stakeholder_ids'),
      }) });
      if (d.notes && text.value.trim()) await api(`/api/meetings/${m.id}`, { method: 'PATCH', body: { notes: d.notes } });
      toast('Saved'); location.hash = `#/meetings/${m.id}`;
    } catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = 'Finish and save'; }
  });
}

// ---------- navigation and the How to helper ----------
// Function declarations, not consts: they run before later consts exist (see the Notion note above).
var CURRENT_NAV = 'overview'; // var, not let: the first screen is drawn before this line runs

// The sidebar, built from the groups in help.js so the menu and the guides never drift apart.
function buildNav() {
  const nav = $('#nav');
  if (!nav) return;
  nav.innerHTML = NAV_GROUPS.map((g) => html`<div class="nav-group" role="group" aria-labelledby="nav-h-${g.key}">
    <p class="nav-heading" id="nav-h-${g.key}" title="${g.blurb}">${g.label}</p>
    ${join(g.items, ([key, href, label]) => html`<a href="${href}" data-route="${key}" title="${SCREEN_HELP[key]?.purpose ?? ''}">${label}</a>`)}
  </div>`).join('');
}

// A slim bar at the top of every screen: where you are in the menu, and the guide for this screen.
function contextBar(nav) {
  CURRENT_NAV = nav;
  const place = placeOf(nav);
  if (!place || nav === 'help') return;
  view.insertAdjacentHTML('afterbegin', html`<div class="context-bar">
    <span class="crumb"><span class="crumb-group">${place.group.label}</span><span aria-hidden="true"> / </span><a href="${place.href}">${place.label}</a></span>
    <button type="button" class="link-btn" id="screen-help">How this screen works <kbd>?</kbd></button></div>`.__html);
  $('#screen-help').onclick = () => screenHelp(nav);
}

function guideSteps(steps) {
  return html`<ol class="steps">${join(steps, (t) => html`<li><span>${t}</span></li>`)}</ol>`;
}

function screenHelp(nav) {
  const h = SCREEN_HELP[nav];
  const place = placeOf(nav);
  if (!h || !place) return;
  const related = HOW_TOS.filter((t) => t.screen === nav);
  openModal(html`<div class="eyebrow">${place.group.label}</div><h2>${place.label}</h2>
    <p>${h.purpose}</p>
    <p class="muted">Use it ${h.when.charAt(0).toLowerCase() + h.when.slice(1)}</p>
    <h3>How it works</h3>${guideSteps(h.steps)}
    ${h.rules.length ? html`<h3>Rules the CRM enforces</h3><ul class="help-rules">${join(h.rules, (r) => html`<li>${r}</li>`)}</ul>` : ''}
    ${related.some((t) => t.tour) ? html`<h3>Click-through demo</h3><div class="actions">${join(related.filter((t) => t.tour), (t) => html`<button type="button" class="btn small" data-tour-start="${t.tour}">Show me: ${TOURS[t.tour].title}</button>`)}</div>` : ''}
    ${related.length ? html`<h3>Guides for this screen</h3><ul class="list-plain">${join(related, (t) => html`<li><a href="#/help?guide=${t.id}">${t.q}</a></li>`)}</ul>` : ''}
    <div class="foot"><a class="btn ghost" href="#/help">All guides</a><button class="btn" value="cancel">Close</button></div>`, async () => {},
  (form) => {
    form.querySelector('.foot .btn:not(.ghost)')?.focus({ preventScroll: true }); form.scrollTop = 0; $('#modal').scrollTop = 0;
    form.querySelectorAll('[data-tour-start]').forEach((b) => { b.onclick = () => startTour(b.dataset.tourStart); });
  });
}

// ? opens the guide for the screen you are on, unless you are typing or a pop-up is open.
document.addEventListener('keydown', (e) => {
  if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return;
  e.preventDefault();
  if (CURRENT_NAV === 'help') $('#help-q')?.focus();
  else screenHelp(CURRENT_NAV);
});

// ----- How to -----
async function helpView(params) {
  const open = params.get('guide') ?? '';
  const q = params.get('q') ?? '';
  const card = (t) => html`<details class="card howto" id="guide-${t.id}" data-text="${[t.q, ...t.steps, t.why ?? ''].join(' ').toLowerCase()}" ${t.id === open ? 'open' : ''}>
    <summary><span class="howto-q">${t.q}</span>${t.screen ? html`<span class="chip">${placeOf(t.screen)?.label ?? ''}</span>` : html`<span class="chip">Assistant</span>`}</summary>
    ${guideSteps(t.steps)}
    ${t.why ? html`<p class="howto-why">${t.why}</p>` : ''}
    <div class="actions">${t.tour ? html`<button type="button" class="btn small" data-tour-start="${t.tour}">Show me</button>` : ''}
    ${t.screen ? html`<a class="btn ghost small" href="${placeOf(t.screen)?.href ?? '#/'}">Go to ${placeOf(t.screen)?.label ?? ''}</a>` : ''}</div>
  </details>`;
  view.innerHTML = html`
    ${raw(pageHead('How to', 'Find the screen, then follow the steps', 'Every screen has a guide: press How this screen works at the top of it, or press ? on a keyboard. The assistant at the bottom of the screen will also do most of these for you.'))}
    <section class="card tour-picks"><div class="card-head"><div><h2>Click-through demos</h2><p>The demo outlines each control on the real screen and moves on as you press it. It never presses anything for you: nothing is sent, moved or logged unless you do it.</p></div></div>
      <div class="actions">${join(Object.entries(TOURS), ([id, t]) => html`<button type="button" class="btn" data-tour-start="${id}">${t.title}</button>`)}</div></section>
    <input type="search" id="help-q" class="help-search" placeholder="What do you want to do? For example: send, meeting, milestone" value="${q}" aria-label="Search the guides">
    <section class="howtos" id="howtos">${join(HOW_TOS, card)}<p class="empty card" id="howto-none" hidden>No guide matches. Try one word, or ask the assistant.</p></section>
    <section class="grid g-2" style="margin-top:24px">
      <div class="card"><div class="card-head"><div><h2>Your first week</h2><p>In this order. Each step builds on the one before.</p></div></div>
        <ol class="steps">${join(QUICK_START, ([h, href, t]) => html`<li><span><a class="step-link" href="${href}">${h}.</a> ${t}</span></li>`)}</ol></div>
      <div class="card"><div class="card-head"><div><h2>Every day</h2><p>Fifteen minutes, first thing. Promises before new work.</p></div></div>
        <ol class="steps">${join(DAILY, ([h, href, t]) => html`<li><span><a class="step-link" href="${href}">${h}.</a> ${t}</span></li>`)}</ol></div>
    </section>
    <h2 class="help-map-title">Where things are</h2>
    <section class="grid g-2 help-map">${join(NAV_GROUPS, (g) => html`<div class="card">
      <div class="card-head"><div><h2>${g.label}</h2><p>${g.blurb}</p></div></div>
      <dl class="help-screens">${join(g.items, ([key, href, label]) => html`<dt><a href="${href}">${label}</a> <button type="button" class="link-btn" data-screen-help="${key}">Guide</button></dt><dd>${SCREEN_HELP[key]?.purpose ?? ''}</dd>`)}</dl>
    </div>`)}</section>`;
  const filter = () => {
    const words = $('#help-q').value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    view.querySelectorAll('.howto').forEach((d) => {
      const hit = words.every((w) => d.dataset.text.includes(w));
      d.hidden = !hit;
      if (hit) shown++;
      if (words.length && hit && shown <= 3) d.open = true;
    });
    $('#howto-none').hidden = shown > 0;
  };
  $('#help-q').oninput = filter;
  if (q) filter();
  view.querySelectorAll('[data-tour-start]').forEach((b) => { b.onclick = (e) => { e.preventDefault(); startTour(b.dataset.tourStart); }; });
  view.querySelectorAll('[data-screen-help]').forEach((b) => { b.onclick = () => screenHelp(b.dataset.screenHelp); });
  if (open) $(`#guide-${CSS.escape(open)}`)?.scrollIntoView({ block: 'start' });
}

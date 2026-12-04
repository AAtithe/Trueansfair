// True and Fair CRM front end. No build step, no framework.

const $ = (sel, el = document) => el.querySelector(sel);
const view = $('#view');
let META = null;
let TEAM = [];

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
const pct = (n) => `${Math.round(n * 100)}%`;
const asDate = (ts) => (ts ? new Date(ts.includes('T') ? ts : ts.replace(' ', 'T') + 'Z') : null);
const fmtDate = (ts) => { const d = asDate(ts); return d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
const fmtShort = (ts) => { const d = asDate(ts); return d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''; };
const ago = (ts) => {
  if (!ts) return 'Never';
  const days = Math.floor((Date.now() - asDate(ts)) / 86_400_000);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
};
const today = () => new Date().toISOString().slice(0, 10);
const initials = (name) => name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
const actingAs = () => Number(localStorage.getItem('actingAs')) || null;

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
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
const stageChip = (stage) => html`<span class="chip stage ${stage === 'declined' ? 'declined' : ''}">${META.stage_labels[stage] ?? stage}</span>`;
const bandChip = (e) => html`<span class="band ${e.band}" title="Engagement score ${e.score} of 100">${e.band[0].toUpperCase() + e.band.slice(1)} <span class="num muted">${e.score}</span></span>`;
const dots = (n) => html`<span class="dots" title="Influence ${n} of 5">${join([1, 2, 3, 4, 5], (i) => `<i class="${i <= n ? 'on' : ''}"></i>`)}</span>`;
const segLabel = (k) => META.segments[k]?.label ?? k;
const memberOptions = (selected, blank = 'Unassigned') =>
  raw(`<option value="">${esc(blank)}</option>` + TEAM.filter((m) => m.active).map((m) => `<option value="${m.id}" ${m.id === Number(selected) ? 'selected' : ''}>${esc(m.name)}</option>`).join(''));
const optionsFrom = (obj, selected, labelFn = (v) => v) =>
  raw(Object.entries(obj).map(([k, v]) => `<option value="${esc(k)}" ${k === selected ? 'selected' : ''}>${esc(labelFn(v, k))}</option>`).join(''));
const listOptions = (arr, selected, labelFn = (v) => v) =>
  raw(arr.map((v) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(labelFn(v))}</option>`).join(''));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');

function pageHead(eyebrow, title, lede, actions = '') {
  return html`<header class="page-head"><div><div class="eyebrow">${eyebrow}</div><h1>${title}</h1>${lede ? raw(`<p class="lede">${esc(lede)}</p>`) : ''}</div><div class="actions">${raw(actions)}</div></header>`;
}

// ---------- modal ----------
function openModal(content, onSubmit) {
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
  form.querySelector('input:not([type=hidden]), select, textarea')?.focus();
}
const modalFoot = (label) => `<div class="foot"><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn" value="ok">${esc(label)}</button></div>`;

// ---------- views ----------
const routes = [
  [/^\/?$/, 'overview', overview],
  [/^\/stakeholders$/, 'stakeholders', stakeholders],
  [/^\/stakeholders\/(\d+)$/, 'stakeholders', stakeholderDetail],
  [/^\/pipeline$/, 'pipeline', pipeline],
  [/^\/activity$/, 'activity', activityLog],
  [/^\/tasks$/, 'tasks', tasks],
  [/^\/team$/, 'team', team],
  [/^\/team\/(\d+)$/, 'team', memberDetail],
  [/^\/playbook$/, 'playbook', playbook],
  [/^\/import$/, 'import', importExport],
];

async function router() {
  const [path, qs] = location.hash.replace(/^#/, '').split('?');
  for (const [re, nav, fn] of routes) {
    const m = (path || '/').match(re);
    if (!m) continue;
    document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.route === nav));
    try {
      await fn(...m.slice(1), new URLSearchParams(qs));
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
  const funnel = (f, cls = '') => {
    const max = Math.max(1, f.total - f.declined);
    return html`<div class="funnel">${join(f.stages, (s) => html`
      <div class="funnel-row"><span class="name">${s.label}</span>
        <div class="bar ${cls}"><span style="width:${(s.reached / max) * 100}%"></span></div>
        <span class="figure">${s.reached} <span class="muted">/ ${s.at}</span></span></div>`)}</div>
      <p class="funnel-foot">Bars show how many have reached each stage. Second figure is how many sit there now. ${f.declined} declined.</p>`;
  };
  const maxWeek = Math.max(1, ...d.weekly.map((w) => w.touches));
  const stances = META.stances;

  view.innerHTML = html`
    ${raw(pageHead('Campaign overview', 'Bringing the cost of harm into the accounts', ''))}
    <section class="hero">
      <div>
        <blockquote>Profit is only <em>true and fair</em> when it is stated after the costs a business imposes on everyone else.</blockquote>
        <cite>The campaign case, drawing on Jeremy Nicholls, The Accounting Paradox (2026). See the Playbook.</cite>
      </div>
      <div>
        <div class="ledger">
          <div><span>Reported profit</span><span>10,000</span></div>
          <div class="harm"><span>Cost of harm left to society</span><span>(3,400)</span></div>
          <div class="total"><span>Profit after harm</span><span>6,600</span></div>
        </div>
        <div class="ledger-caption">Illustrative. The gap is what taxpayers, communities and the planet currently absorb.</div>
      </div>
    </section>

    <section class="kpis">
      <div class="kpi"><div class="label">Stakeholders</div><div class="value">${t.stakeholders}</div><div class="sub">${t.hot} running hot</div></div>
      <div class="kpi accent"><div class="label">In the accounts</div><div class="value">${t.in_accounts}</div><div class="sub">${t.assured} assured</div></div>
      <div class="kpi harm"><div class="label">Harm recognised</div><div class="value">${gbp.format(t.provisions)}</div><div class="sub">Provisions reported</div></div>
      <div class="kpi"><div class="label">Supporters</div><div class="value">${t.supporters}</div><div class="sub">${t.champions} champions</div></div>
      <div class="kpi"><div class="label">Touches this week</div><div class="value">${t.touches_this_week}</div><div class="sub">Monday to date</div></div>
      <div class="kpi ${t.overdue_tasks ? 'harm' : ''}"><div class="label">Overdue follow-ups</div><div class="value">${t.overdue_tasks}</div><div class="sub"><a href="#/tasks?status=overdue">Review</a></div></div>
    </section>

    <section class="grid g-2">
      <div class="card"><div class="card-head"><div><h2>Adoption</h2><p>Reporting entities putting the cost of harm in their accounts</p></div></div>${funnel(d.funnels.adoption)}</div>
      <div class="card"><div class="card-head"><div><h2>Advocacy</h2><p>Regulators, investors, politicians, civil society and the public</p></div></div>${funnel(d.funnels.advocacy, 'brass')}</div>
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
          <div style="display:flex;justify-content:space-between"><b>${c.label}</b><span class="num muted">${c.touches} touch${c.touches === 1 ? '' : 'es'}, ${pct(c.positive_rate)} positive</span></div>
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
        <div class="card-head"><div><h2>Recent wins</h2><p>Commitments and adoptions</p></div></div>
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
            <td style="min-width:140px"><div class="bar thin ${m.this_week >= m.weekly_target ? '' : 'brass'}"><span style="width:${Math.min(100, (m.this_week / Math.max(1, m.weekly_target)) * 100)}%"></span></div><span class="num cell-sub">${m.this_week} of ${m.weekly_target}</span></td>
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

// ----- stakeholders list -----
async function stakeholders(params) {
  const filters = { q: params.get('q') ?? '', segment: params.get('segment') ?? '', stage: params.get('stage') ?? '', owner: params.get('owner') ?? '', band: params.get('band') ?? '' };
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
  const rows = await api(`/api/stakeholders?${qs}`);
  const allStages = [...new Set(Object.values(META.tracks).flat()), 'declined'];

  view.innerHTML = html`
    ${raw(pageHead('Stakeholders', 'Everyone we need to move', 'Organisations and individuals across both tracks. Click a row to open the record, log a conversation or move the stage.', '<button class="btn" id="add-stakeholder">Add stakeholder</button>'))}
    <form class="filters" id="filters">
      <input type="search" name="q" placeholder="Search name, country or notes" value="${filters.q}">
      <select name="segment"><option value="">All groups</option>${optionsFrom(META.segments, filters.segment, (v) => v.label)}</select>
      <select name="stage"><option value="">All stages</option>${listOptions(allStages, filters.stage, (s) => META.stage_labels[s])}</select>
      <select name="owner">${memberOptions(filters.owner, 'All owners')}</select>
      <select name="band"><option value="">Any engagement</option>${listOptions(['hot', 'warm', 'cold'], filters.band, cap)}</select>
    </form>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>Stakeholder</th><th>Group</th><th>Influence</th><th>Stance</th><th>Stage</th><th>Engagement</th><th>Owner</th><th>Last touch</th></tr></thead>
      <tbody>${rows.length ? join(rows, (s) => html`<tr class="link" data-href="#/stakeholders/${s.id}">
        <td><div class="cell-title">${s.name}</div><div class="cell-sub">${s.country ?? ''}${s.contact_count ? `, ${s.contact_count} contact${s.contact_count > 1 ? 's' : ''}` : ''}</div></td>
        <td>${s.segment_label}</td><td>${dots(s.influence)}</td><td>${cap(s.stance)}</td><td>${stageChip(s.stage)}</td>
        <td>${bandChip(s.engagement)}</td><td>${s.owner_name ?? raw('<span class="muted">Unassigned</span>')}</td><td class="muted">${ago(s.last_touch)}</td></tr>`)
        : raw('<tr><td colspan="8" class="empty">No stakeholders match.</td></tr>')}</tbody>
    </table></div></div>`;

  const f = $('#filters');
  let timer;
  const apply = () => { const p = new URLSearchParams(Object.entries(formData(f)).filter(([, v]) => v)); location.hash = `#/stakeholders${p.size ? `?${p}` : ''}`; };
  f.addEventListener('change', apply);
  f.q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(apply, 350); });
  f.addEventListener('submit', (e) => { e.preventDefault(); apply(); });
  if (filters.q) { f.q.focus(); f.q.setSelectionRange(f.q.value.length, f.q.value.length); }
  $('#add-stakeholder').onclick = () => stakeholderForm();
}

function stakeholderForm(existing) {
  const s = existing ?? { kind: 'organisation', influence: 3, stance: 'neutral', segment: 'company', owner_id: actingAs() };
  openModal(html`
    <h2>${existing ? 'Edit stakeholder' : 'Add stakeholder'}</h2>
    <div class="form-grid">
      <label class="field full">Name<input name="name" required value="${s.name ?? ''}"></label>
      <label class="field">Group<select name="segment">${optionsFrom(META.segments, s.segment, (v) => v.label)}</select></label>
      <label class="field">Type<select name="kind">${listOptions(['organisation', 'individual'], s.kind, cap)}</select></label>
      <label class="field">Influence <small>1 low, 5 decisive</small><select name="influence">${listOptions(['1', '2', '3', '4', '5'], String(s.influence))}</select></label>
      <label class="field">Stance today<select name="stance">${listOptions(META.stances, s.stance, cap)}</select></label>
      <label class="field">Owner<select name="owner_id">${memberOptions(s.owner_id)}</select></label>
      <label class="field">Country<input name="country" value="${s.country ?? ''}"></label>
      <label class="field full">Website<input name="website" type="url" value="${s.website ?? ''}"></label>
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
async function stakeholderDetail(id) {
  const s = await api(`/api/stakeholders/${id}`);
  const trackStages = META.tracks[s.track];
  const currentIdx = trackStages.indexOf(s.stage);
  const isAdoption = s.track === 'adoption';

  view.innerHTML = html`
    <div class="detail-head">
      <div>
        <div class="eyebrow"><a href="#/stakeholders">Stakeholders</a> / ${s.segment_label}</div>
        <h1>${s.name}</h1>
        <div class="meta-line">${stageChip(s.stage)} ${bandChip(s.engagement)} <span class="chip">${cap(s.stance)}</span> ${dots(s.influence)}
          <span class="muted">${s.owner ? `Owned by ${s.owner.name}` : 'No owner'}</span></div>
      </div>
      <div class="actions"><button class="btn" id="log">Log engagement</button><button class="btn ghost" id="edit">Edit</button><button class="btn ghost" id="del">Delete</button></div>
    </div>

    <nav class="stepper" aria-label="Campaign stage">
      ${join(trackStages, (st, i) => html`<button class="step ${i < currentIdx ? 'done' : ''} ${st === s.stage ? 'current' : ''}" data-stage="${st}"><small>Stage ${i + 1}</small><span>${META.stage_labels[st]}</span></button>`)}
      <button class="step decline ${s.stage === 'declined' ? 'current' : ''}" data-stage="declined"><small>Closed</small><span>Declined</span></button>
    </nav>

    <section class="grid g-main">
      <div class="grid" style="align-content:start">
        <div class="card"><div class="card-head"><h2>Our ask</h2></div><p class="ask">${s.ask ?? META.segments[s.segment].ask}</p></div>
        <div class="card">
          <div class="card-head"><div><h2>Engagement</h2><p>${s.activities.length} logged</p></div></div>
          ${s.activities.length ? raw(`<ul class="timeline">${s.activities.map((a) => html`<li>
            <time>${fmtDate(a.occurred_at)}</time>
            <div><div class="what"><b>${META.channels[a.channel]}</b><span class="chip ${a.outcome === 'agreed' ? 'stage' : a.outcome === 'declined' || a.outcome === 'objection' ? 'harm' : ''}">${META.outcomes[a.outcome].label}</span>
              ${a.direction === 'inbound' ? raw('<span class="chip brass">Inbound</span>') : ''}
              <span class="muted">${[a.member_name, a.contact_name ? `with ${a.contact_name}` : ''].filter(Boolean).join(' ')}</span></div>
              ${a.summary ? raw(html`<p>${a.summary}</p>`) : ''}</div></li>`).join('')}</ul>`) : raw('<p class="empty">No engagement logged yet. Start the conversation.</p>')}
        </div>
        <div class="card">
          <div class="card-head"><h2>Stage history</h2></div>
          <ul class="timeline">${join(s.history, (h) => html`<li><time>${fmtDate(h.changed_at)}</time><div><div class="what">${h.from_stage ? raw(`${stageChip(h.from_stage)} <span class="muted">to</span>`) : ''} ${stageChip(h.to_stage)}<span class="muted">${h.changed_by_name ?? ''}</span></div>${h.note ? raw(html`<p>${h.note}</p>`) : ''}</div></li>`)}</ul>
        </div>
      </div>

      <div class="grid" style="align-content:start">
        ${isAdoption ? raw(html`<div class="card"><div class="card-head"><h2>In the accounts</h2></div>
          ${s.accounts_period ? raw(html`<dl class="facts">
            <dt>Period</dt><dd>${s.accounts_period}</dd>
            <dt>Harm recognised</dt><dd>${s.harm_area ?? ''}</dd>
            <dt>Method</dt><dd>${META.recognition_methods[s.recognition_method] ?? ''}</dd>
            <dt>Amount</dt><dd class="num">${s.provision_amount != null ? gbp.format(s.provision_amount) : 'Not stated'}</dd>
            <dt>Evidence</dt><dd>${s.evidence_url ? raw(html`<a href="${s.evidence_url}" target="_blank" rel="noopener noreferrer">Open source</a>`) : 'Not yet linked'}</dd>
            <dt>Assured</dt><dd>${s.verifier ? `${s.verifier.name}, ${fmtDate(s.verified_at)}` : 'Not yet'}</dd></dl>`)
            : raw('<p class="muted">Nothing recognised yet. Move to "In the accounts" when the financial statements carry the cost of harm.</p>')}</div>`) : ''}
        <div class="card">
          <div class="card-head"><h2>People</h2><button class="btn ghost small" id="add-contact">Add</button></div>
          ${s.contacts.length ? join(s.contacts, (c) => html`<div class="contact"><div><div class="cell-title">${c.name} ${c.decision_maker ? raw('<span class="chip brass">Decision maker</span>') : ''} ${c.opted_out ? raw('<span class="chip harm">Opted out</span>') : ''}</div>
            <div class="cell-sub">${[c.role, c.email, c.phone].filter(Boolean).join(' / ')}</div></div><button class="btn ghost small" data-contact="${c.id}">Edit</button></div>`) : raw('<p class="empty">No people recorded.</p>')}
        </div>
        <div class="card">
          <div class="card-head"><h2>Follow-ups</h2><button class="btn ghost small" id="add-task">Add</button></div>
          ${s.tasks.length ? raw(`<ul class="list-plain">${s.tasks.map((t) => taskRow(t)).join('')}</ul>`) : raw('<p class="empty">Nothing scheduled.</p>')}
        </div>
        <div class="card"><div class="card-head"><h2>Record</h2></div><dl class="facts">
          <dt>Type</dt><dd>${cap(s.kind)}</dd><dt>Country</dt><dd>${s.country ?? ''}</dd>
          <dt>Website</dt><dd>${s.website ? raw(html`<a href="${s.website}" target="_blank" rel="noopener noreferrer">${s.website}</a>`) : ''}</dd>
          <dt>Added</dt><dd>${fmtDate(s.created_at)}</dd><dt>Notes</dt><dd style="white-space:pre-wrap">${s.notes ?? ''}</dd></dl></div>
      </div>
    </section>`;

  $('#edit').onclick = () => stakeholderForm(s);
  $('#log').onclick = () => logForm(s);
  $('#add-contact').onclick = () => contactForm(s);
  $('#add-task').onclick = () => taskForm(s);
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
  if (to === 'in_accounts') {
    gate = html`<div class="gate">Record what the financial statements now carry. This is the campaign's core result, so be specific.</div>
      <div class="form-grid">
        <label class="field">Accounts period<input name="accounts_period" required placeholder="FY2026" value="${s.accounts_period ?? ''}"></label>
        <label class="field">Recognition method<select name="recognition_method" required>${optionsFrom(META.recognition_methods, s.recognition_method)}</select></label>
        <label class="field full">Harm recognised<input name="harm_area" required placeholder="For example: river pollution remediation" value="${s.harm_area ?? ''}"></label>
        <label class="field">Amount (GBP)<input name="provision_amount" type="number" min="0" step="1" value="${s.provision_amount ?? ''}"></label>
        <label class="field">Evidence link<input name="evidence_url" type="url" placeholder="Link to the published note" value="${s.evidence_url ?? ''}"></label>
      </div>`;
  } else if (to === 'assured') {
    gate = html`<div class="gate">Assurance needs a second pair of eyes. The verifier must not be the relationship owner and must have read the published accounts.</div>
      <div class="form-grid">
        <label class="field">Verified by<select name="verified_by" required>${memberOptions(null, 'Choose')}</select></label>
        <label class="field">Evidence link<input name="evidence_url" type="url" required value="${s.evidence_url ?? ''}"></label>
      </div>`;
  } else if (to === 'declined') {
    gate = html`<label class="field">Why did they decline?<textarea name="decline_reason" required></textarea></label>`;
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
      <label class="field">Logged by<select name="team_member_id">${memberOptions(actingAs())}</select></label>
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
    <span class="cell-sub" style="display:block">${[t.stakeholder_name, t.assigned_name].filter(Boolean).join(', ')}</span></span></label>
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

// ----- pipeline -----
async function pipeline(params) {
  const track = params.get('track') ?? 'adoption';
  const rows = await api(`/api/stakeholders?track=${track}`);
  const stages = [...META.tracks[track], 'declined'];
  view.innerHTML = html`
    ${raw(pageHead('Pipeline', track === 'adoption' ? 'From first contact to assured accounts' : 'From first contact to public champion', track === 'adoption' ? 'Reporting entities. Success is the cost of harm recognised in published financial statements and checked by a second person.' : 'Everyone whose voice makes adoption normal. Success is public support.',
      `<a class="btn ${track === 'adoption' ? '' : 'ghost'}" href="#/pipeline?track=adoption">Adoption</a><a class="btn ${track === 'advocacy' ? '' : 'ghost'}" href="#/pipeline?track=advocacy">Advocacy</a>`))}
    <div class="board">${join(stages, (st) => {
      const items = rows.filter((r) => r.stage === st);
      const cls = META.success_stages[track].includes(st) ? 'success' : st === 'declined' ? 'declined' : '';
      return html`<div class="column ${cls}"><div class="column-head"><h3>${META.stage_labels[st]}</h3><span class="num muted">${items.length}</span></div>
        ${join(items, (s) => html`<div class="tile" data-href="#/stakeholders/${s.id}">
          <div class="cell-title">${s.name}</div>
          <div class="row"><span class="cell-sub">${s.segment_label}</span>${dots(s.influence)}</div>
          <div class="row">${bandChip(s.engagement)}<span class="cell-sub">${s.owner_name ?? ''}</span></div></div>`)}</div>`;
    })}</div>`;
}

// ----- activity log -----
async function activityLog(params) {
  const filters = { member: params.get('member') ?? '', channel: params.get('channel') ?? '', segment: params.get('segment') ?? '' };
  const list = await api(`/api/activities?${new URLSearchParams(Object.entries(filters).filter(([, v]) => v))}&limit=200`);
  view.innerHTML = html`
    ${raw(pageHead('Engagement log', 'Every conversation, in one place', 'Log from the stakeholder record so stage, engagement score and follow-ups update together.'))}
    <form class="filters" id="filters">
      <select name="member">${memberOptions(filters.member, 'Whole team')}</select>
      <select name="channel"><option value="">All channels</option>${optionsFrom(META.channels, filters.channel)}</select>
      <select name="segment"><option value="">All groups</option>${optionsFrom(META.segments, filters.segment, (v) => v.label)}</select>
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
  const d = await api('/api/dashboard');
  view.innerHTML = html`
    ${raw(pageHead('Team', 'Looking after the people doing the work', 'Output against target alongside wellbeing and workload. A stretched team loses arguments it should win. Flags show where to step in.', '<button class="btn" id="add-member">Add team member</button>'))}
    <section class="grid g-3">${join(d.team, (m) => html`<article class="card person" data-href="#/team/${m.id}">
      <div class="person-top"><div class="avatar">${initials(m.name)}</div><div><h3>${m.name}</h3><div class="cell-sub">${m.role ?? ''}</div></div></div>
      <div class="pulse">
        <div><b>${m.this_week}<small> / ${m.weekly_target}</small></b><small>Touches this week</small></div>
        <div><b>${m.wellbeing ?? '-'}</b><small>Wellbeing</small></div>
        <div><b>${m.workload ?? '-'}</b><small>Workload</small></div>
      </div>
      <div class="bar thin ${m.this_week >= m.weekly_target ? '' : 'brass'}"><span style="width:${Math.min(100, (m.this_week / Math.max(1, m.weekly_target)) * 100)}%"></span></div>
      <div class="cell-sub">${m.owned} owned, ${m.wins} won, ${m.open_tasks} open follow-ups. Last check-in ${m.last_checkin ? fmtDate(m.last_checkin) : 'never'}.</div>
      <div class="flags">${join(m.flags, (f) => html`<span class="chip harm">${f}</span>`)}</div></article>`)}</section>`;
  $('#add-member').onclick = () => memberForm();
}

function memberForm(m) {
  openModal(html`<h2>${m ? 'Edit team member' : 'Add team member'}</h2>
    <div class="form-grid">
      <label class="field">Name<input name="name" required value="${m?.name ?? ''}"></label>
      <label class="field">Email<input name="email" type="email" value="${m?.email ?? ''}"></label>
      <label class="field">Role<input name="role" value="${m?.role ?? ''}"></label>
      <label class="field">Focus group<select name="focus_segment"><option value="">None</option>${optionsFrom(META.segments, m?.focus_segment, (v) => v.label)}</select></label>
      <label class="field">Weekly touch target<input name="weekly_target" type="number" min="0" value="${m?.weekly_target ?? 15}"></label>
      ${m ? raw(`<label class="check"><input type="checkbox" name="active" ${m.active ? 'checked' : ''}> Active</label>`) : ''}
    </div>${raw(modalFoot('Save'))}`,
  async (data) => {
    if (m) await api(`/api/team/${m.id}`, { method: 'PATCH', body: data });
    else await api('/api/team', { method: 'POST', body: data });
    await loadTeam();
    toast('Saved');
    router();
  });
}

async function memberDetail(id) {
  const m = await api(`/api/team/${id}`);
  const maxW = Math.max(1, m.weekly_target, ...m.weekly.map((w) => w.n));
  view.innerHTML = html`
    <div class="detail-head">
      <div><div class="eyebrow"><a href="#/team">Team</a></div><h1>${m.name}</h1>
        <div class="meta-line"><span class="chip">${m.role ?? 'No role set'}</span>${m.focus_segment ? raw(html`<span class="chip brass">${segLabel(m.focus_segment)}</span>`) : ''}<span class="muted">Target ${m.weekly_target} touches a week</span></div></div>
      <div class="actions"><button class="btn" id="checkin">Record check-in</button><button class="btn ghost" id="edit">Edit</button></div>
    </div>
    <section class="grid g-main">
      <div class="grid" style="align-content:start">
        <div class="card"><div class="card-head"><div><h2>Check-ins</h2><p>Wellbeing and workload on a 1 to 5 scale. Read the trend, not the single point.</p></div></div>
          ${m.checkins.length ? raw(`<ul class="timeline">${m.checkins.map((c) => html`<li><time>${fmtDate(c.checkin_date)}</time><div>
            <div class="what"><span class="chip ${c.wellbeing <= 2 ? 'harm' : 'stage'}">Wellbeing ${c.wellbeing}</span><span class="chip ${c.workload >= 4 ? 'harm' : ''}">Workload ${c.workload}</span><span class="muted">${c.led_by_name ? `with ${c.led_by_name}` : ''}</span></div>
            ${c.wins ? raw(html`<p><b>Wins.</b> ${c.wins}</p>`) : ''}${c.blockers ? raw(html`<p><b>Blockers.</b> ${c.blockers}</p>`) : ''}
            ${c.support_needed ? raw(html`<p><b>Support needed.</b> ${c.support_needed}</p>`) : ''}${c.actions ? raw(html`<p><b>Agreed actions.</b> ${c.actions}</p>`) : ''}</div></li>`).join('')}</ul>`)
            : raw('<p class="empty">No check-ins yet. Book one this week.</p>')}</div>
      </div>
      <div class="grid" style="align-content:start">
        <div class="card"><div class="card-head"><div><h2>Output</h2><p>Touches per week, last 12 weeks. Line is target.</p></div></div>
          <div class="spark" style="position:relative">${join(m.weekly, (w) => html`<div class="col"><div class="stack" style="height:${(w.n / maxW) * 100}%"><i class="pos" style="flex:1"></i></div><small>${fmtShort(w.week)}</small></div>`)}
          <div style="position:absolute;left:0;right:0;bottom:calc(${(m.weekly_target / maxW) * 100}% * .82 + 18px);border-top:1px dashed var(--brass)"></div></div></div>
        <div class="card"><div class="card-head"><h2>Open follow-ups</h2></div>${m.open_tasks.length ? raw(`<ul class="list-plain">${m.open_tasks.map((t) => taskRow(t)).join('')}</ul>`) : raw('<p class="empty">Clear.</p>')}</div>
        <div class="card"><div class="card-head"><h2>Relationships owned</h2></div>${m.owned.length ? raw(`<ul class="list-plain">${m.owned.map((s) => html`<li><a href="#/stakeholders/${s.id}">${s.name}</a>${stageChip(s.stage)}</li>`).join('')}</ul>`) : raw('<p class="empty">None.</p>')}</div>
      </div>
    </section>`;
  $('#edit').onclick = () => memberForm(m);
  $('#checkin').onclick = () => checkinForm(m);
  bindTaskChecks();
}

function checkinForm(m) {
  const scale = (name, low, high) => html`<div class="field"><span style="font-size:12px;font-weight:600">${cap(name)} <small class="muted">1 ${low}, 5 ${high}</small></span>
    <div class="scale">${join([1, 2, 3, 4, 5], (i) => `<label><input type="radio" name="${name}" value="${i}" ${i === 3 ? 'checked' : ''}><span>${i}</span></label>`)}</div></div>`;
  openModal(html`<h2>Check-in with ${m.name}</h2>
    <div class="form-grid">
      ${scale('wellbeing', 'struggling', 'thriving')}${scale('workload', 'light', 'overloaded')}
      <label class="field">Date<input name="checkin_date" type="date" value="${today()}"></label>
      <label class="field">Led by<select name="led_by">${memberOptions(actingAs(), 'Choose')}</select></label>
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
  const bySeg = Object.fromEntries(d.segments.map((s) => [s.segment, s]));
  view.innerHTML = html`
    ${raw(pageHead('Playbook', 'The argument, and the ask for each audience', ''))}
    <section class="card" style="margin-bottom:24px">
      <div class="playbook-intro">
        <p>Financial accounting decides what counts as profit. Costs a business imposes on people and the environment that it is not made to carry fall outside reported profit and are absorbed by society instead: by communities, by public services and ultimately by taxpayers. Capital then flows towards activity that looks profitable only because part of its cost sits elsewhere.</p>
        <p>The paradox is that accounting also holds part of the remedy. Company law already requires accounts to give a true and fair view, and existing standards such as IAS 37 already require provisions for constructive obligations. Read properly, these tools can bring material costs of harm into the accounts without waiting for new legislation.</p>
        <p>That is why the campaign runs on two tracks. Adoption asks reporting entities to recognise the cost of harm in their financial statements now. Advocacy builds the coalition that makes adoption normal: regulators and standard setters who interpret the rules, investors and auditors who apply pressure at the point of reporting, and politicians, civil society, human rights advocates and the public who create the demand.</p>
        <p>The prize is wider than better accounts. Prices that reflect real costs make markets allocate capital more efficiently, reduce the bill that falls to the public purse, and give every stakeholder a clearer view of who is creating value and who is extracting it.</p>
      </div>
      <p class="reference">Reference: Jeremy Nicholls, The Accounting Paradox: How financial accounting is damaging the world (but can help repair it), Practical Inspiration Publishing, 2026. Nicholls is a co-founder of Social Value International and its True and Fair Project. The summary above is the campaign's own framing; check wording against the book before quoting it externally.</p>
    </section>
    <section class="grid g-3">${join(Object.entries(META.segments), ([k, seg]) => {
      const stat = bySeg[k] ?? { total: 0, wins: 0 };
      return html`<article class="card segment-card">
        <div class="eyebrow">${seg.track === 'adoption' ? 'Adoption track' : 'Advocacy track'}</div>
        <h3>${seg.label}</h3>
        <div class="cell-sub">${stat.total} in campaign, ${stat.wins} won</div>
        <p class="ask">${seg.ask}</p>
        <a class="btn ghost small" style="margin-top:14px" href="#/stakeholders?segment=${k}">View stakeholders</a></article>`;
    })}</section>`;
}

// ----- import / export -----
async function importExport() {
  view.innerHTML = html`
    ${raw(pageHead('Import and export', 'Bring in target lists, take out the record', ''))}
    <section class="grid g-2">
      <div class="card">
        <div class="card-head"><div><h2>Import stakeholders</h2><p>CSV with a header row. Required columns: name, segment.</p></div></div>
        <p class="muted">Optional columns: kind, country, influence, stance, owner (name or email), website, notes, contact_name, contact_role, contact_email, contact_phone. Segment may be the key or the label, for example "investor" or "Institutional investor".</p>
        <input type="file" id="file" accept=".csv,text/csv">
        <textarea id="csv" style="margin-top:12px;min-height:160px;font-family:var(--mono);font-size:12px" placeholder="name,segment,influence,stance,owner&#10;Example Pension Fund,investor,5,neutral,Sam Okafor"></textarea>
        <div class="actions" style="margin-top:12px"><button class="btn" id="run-import">Import</button></div>
        <div id="import-result"></div>
      </div>
      <div class="card">
        <div class="card-head"><div><h2>Export</h2><p>Every stakeholder with stage, adoption detail and assurance.</p></div></div>
        <a class="btn" href="/api/export/stakeholders.csv">Download CSV</a>
        <p class="muted" style="margin-top:16px">Contact details are not included in the export. Personal data stays in the system.</p>
      </div>
    </section>`;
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
async function loadTeam() {
  TEAM = await api('/api/team');
  const sel = $('#acting-as');
  if (!actingAs() && TEAM[0]) localStorage.setItem('actingAs', TEAM[0].id);
  sel.innerHTML = memberOptions(actingAs(), 'Choose yourself').__html;
}

view.addEventListener('click', (e) => {
  if (e.target.closest('a, button, input, label, select')) return;
  const target = e.target.closest('[data-href]');
  if (target) location.hash = target.dataset.href;
});
$('#acting-as').addEventListener('change', (e) => { localStorage.setItem('actingAs', e.target.value); toast('Working as ' + (TEAM.find((m) => m.id === Number(e.target.value))?.name ?? 'nobody')); });
window.addEventListener('hashchange', router);

META = await api('/api/meta');
await loadTeam();
router();

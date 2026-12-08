import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, migrate, numbered, SCHEMA_VERSION, MIN_UPGRADABLE } from '../src/db.js';
import { makeHandler } from '../src/server.js';
import { createApi, parseCsv } from '../src/api.js';
import { engagementScore, governanceWeight } from '../src/domain.js';

let api, db;
const call = async (method, path, body, query = '') => api(method, path, new URLSearchParams(query), body);
const ok = async (...a) => (await call(...a)).body;
const rejects = (p, re) => assert.rejects(p, (e) => { assert.match(e.message, re); return true; });

let owner, other, uk;
const evidence = (extra = {}) => ({ to_stage: 'acted', action_type: 'public_statement', action_summary: 'Said it', evidence_url: 'https://example.com/e', verified_by: other.id, ...extra });

before(async () => {
  db = await openDb({ memory: true });
  api = createApi(db);
  owner = await ok('POST', '/api/team', { name: 'Owner', email: 'o@example.com' });
  other = await ok('POST', '/api/team', { name: 'Checker', email: 'c@example.com' });
  uk = await ok('POST', '/api/jurisdictions', { name: 'Testland', code: 'TL', monitoring_board: true, receptiveness: 4 });
});

test('new stakeholder starts identified, inherits workstream and ask', async () => {
  const s = await ok('POST', '/api/stakeholders', { name: 'Pension', segment: 'investor_institutional', owner_id: owner.id, aum_bn: 120 });
  assert.equal(s.stage, 'identified');
  assert.equal(s.workstream, 'investors');
  assert.match(s.ask, /IOSCO member/);
  const detail = await ok('GET', `/api/stakeholders/${s.id}`);
  assert.equal(detail.history.length, 1);
  assert.match(detail.acted_definition, /investor letter/);
});

test('rejects unknown segment, bad URLs and stage set by patch', async () => {
  await rejects(call('POST', '/api/stakeholders', { name: 'X', segment: 'aliens' }), /segment must be one of/);
  await rejects(call('POST', '/api/stakeholders', { name: 'X', segment: 'media', website: 'javascript:alert(1)' }), /must start with http/);
  const s = await ok('POST', '/api/stakeholders', { name: 'Y', segment: 'insurer' });
  await rejects(call('PATCH', `/api/stakeholders/${s.id}`, { stage: 'acted' }), /stage endpoint/);
});

test('logging engagement auto-advances to committed at most, never backwards', async () => {
  const s = await ok('POST', '/api/stakeholders', { name: 'Fund', segment: 'investor_portfolio', owner_id: owner.id });
  let r = await ok('POST', '/api/activities', { stakeholder_id: s.id, channel: 'email', outcome: 'no_response', team_member_id: owner.id });
  assert.equal(r.stage_moved_to, 'contacted');
  r = await ok('POST', '/api/activities', { stakeholder_id: s.id, channel: 'meeting', outcome: 'agreed', team_member_id: owner.id });
  assert.equal(r.stage_moved_to, 'committed');
  r = await ok('POST', '/api/activities', { stakeholder_id: s.id, channel: 'call', outcome: 'interested' });
  assert.equal(r.stage_moved_to, null);
});

test('next action creates a follow-up for the person who logged it', async () => {
  const s = await ok('POST', '/api/stakeholders', { name: 'MP office', segment: 'politician' });
  const r = await ok('POST', '/api/activities', { stakeholder_id: s.id, channel: 'meeting', outcome: 'spoke', team_member_id: other.id, next_action: 'Send briefing', next_action_due: '2030-01-01' });
  assert.equal(r.task.assigned_to, other.id);
});

test('opted-out contacts cannot be emailed', async () => {
  const s = await ok('POST', '/api/stakeholders', { name: 'NGO', segment: 'civil_society' });
  const c = await ok('POST', `/api/stakeholders/${s.id}/contacts`, { name: 'Pat', opted_out: true });
  await rejects(call('POST', '/api/activities', { stakeholder_id: s.id, contact_id: c.id, channel: 'email', outcome: 'spoke' }), /opted out/);
  await ok('POST', '/api/activities', { stakeholder_id: s.id, contact_id: c.id, channel: 'call', direction: 'inbound', outcome: 'spoke' });
});

test('acted needs evidence and a verifier who is not the owner', async () => {
  const s = await ok('POST', '/api/stakeholders', { name: 'Reg', segment: 'securities_regulator', owner_id: owner.id, jurisdiction_id: uk.id });
  await rejects(call('POST', `/api/stakeholders/${s.id}/stage`, { to_stage: 'acted' }), /action_type is required/);
  await rejects(call('POST', `/api/stakeholders/${s.id}/stage`, evidence({ evidence_url: undefined })), /evidence_url is required/);
  await rejects(call('POST', `/api/stakeholders/${s.id}/stage`, evidence({ verified_by: owner.id })), /second pair of eyes/);
  const done = await ok('POST', `/api/stakeholders/${s.id}/stage`, evidence({ action_type: 'formal_request' }));
  assert.equal(done.stage, 'acted');
  assert.equal(done.verified_by, other.id);
  const back = await ok('POST', `/api/stakeholders/${s.id}/stage`, { to_stage: 'supportive' });
  assert.equal(back.evidence_url, null);
  await ok('POST', `/api/stakeholders/${s.id}/stage`, evidence({ action_type: 'formal_request' }));
});

test('a proof point must name the harm', async () => {
  const s = await ok('POST', '/api/stakeholders', { name: 'Plc', segment: 'company', owner_id: owner.id });
  await rejects(call('POST', `/api/stakeholders/${s.id}/stage`, evidence({ action_type: 'provision' })), /harm_area is required/);
  await ok('POST', `/api/stakeholders/${s.id}/stage`, evidence({ action_type: 'provision', harm_area: 'Water', amount: 1000 }));
});

test('declining needs a reason', async () => {
  const s = await ok('POST', '/api/stakeholders', { name: 'No thanks', segment: 'auditor' });
  await rejects(call('POST', `/api/stakeholders/${s.id}/stage`, { to_stage: 'declined' }), /decline_reason is required/);
  const d = await ok('POST', `/api/stakeholders/${s.id}/stage`, { to_stage: 'declined', decline_reason: 'Not a priority' });
  assert.equal(d.engagement.score, 0);
});

test('jurisdictions roll up stakeholders and weight governance seats', async () => {
  const list = await ok('GET', '/api/jurisdictions');
  const tl = list.find((j) => j.id === uk.id);
  assert.equal(tl.acted, 1);
  assert.equal(tl.best_stage, 'acted');
  assert.equal(tl.weight, 4);
  assert.equal(governanceWeight({ monitoring_board: 1, asaf: 1, iosco_board: 1 }), 7);
  const detail = await ok('GET', `/api/jurisdictions/${uk.id}`);
  assert.equal(detail.stakeholders_list.length, 1);
  await rejects(call('POST', '/api/jurisdictions', { name: 'Testland' }), /already exists/);
});

test('milestones track metrics and need evidence to close', async () => {
  const m = await ok('POST', '/api/milestones', { title: 'Investors', metric: 'aum', target_value: 240, sequence: 1 });
  assert.equal(m.value, 0); // the pension fund is only identified
  const pension = (await ok('GET', '/api/stakeholders', undefined, 'q=Pension'))[0];
  await ok('POST', `/api/stakeholders/${pension.id}/stage`, { to_stage: 'supportive' });
  const after = (await ok('GET', '/api/milestones')).find((x) => x.id === m.id);
  assert.equal(after.value, 120);
  assert.equal(after.progress, 0.5);
  const j = await ok('POST', '/api/milestones', { title: 'Jurisdictions', metric: 'jurisdictions_acted', target_value: 2 });
  assert.equal(j.value, 1);
  await rejects(call('PATCH', `/api/milestones/${m.id}`, { status: 'done' }), /evidence link/);
  const closed = await ok('PATCH', `/api/milestones/${m.id}`, { status: 'done', evidence_url: 'https://example.com/letter' });
  assert.equal(closed.progress, 1);
  assert.ok(closed.completed_at);
  await rejects(call('POST', '/api/milestones', { title: 'Bad', metric: 'made_up' }), /Unknown metric/);
});

test('dashboard aggregates workstreams, milestones, jurisdictions and team', async () => {
  await ok('POST', `/api/team/${owner.id}/checkins`, { wellbeing: 2, workload: 5, led_by: other.id });
  const d = await ok('GET', '/api/dashboard');
  assert.equal(d.workstreams.length, 7);
  assert.equal(d.totals.proof_points, 1);
  assert.equal(d.totals.jurisdictions_acted, 1);
  assert.equal(d.totals.milestones_done, 1);
  assert.ok(d.goal.proposed.includes('after compensating for any harm done'));
  const o = d.team.find((m) => m.id === owner.id);
  assert.ok(o.flags.includes('Low wellbeing'));
  assert.ok(o.flags.includes('Stretched'));
});

test('csv import maps labels, owners and jurisdictions and reports bad rows', async () => {
  const csv = 'name,segment,owner,influence,jurisdiction,aum_bn,contact_name\n"Big Fund, LLP",Institutional investor,Owner,5,TL,50,Jo\nBad row,martians,,3,,,\nLost,media,,3,Atlantis,,\n';
  const r = await ok('POST', '/api/import/stakeholders', { csv });
  assert.equal(r.created, 1);
  assert.deepEqual(r.errors.map((e) => e.row), [3, 4]);
  const list = await ok('GET', '/api/stakeholders', undefined, 'q=Big Fund');
  assert.equal(list[0].segment, 'investor_institutional');
  assert.equal(list[0].jurisdiction_id, uk.id);
  assert.equal(list[0].aum_bn, 50);
  assert.equal(list[0].contact_count, 1);
});

test('csv export neutralises formula injection', async () => {
  await ok('POST', '/api/stakeholders', { name: '=HYPERLINK("x")', segment: 'media' });
  const out = await call('GET', '/api/export/stakeholders.csv');
  assert.match(out.raw, /"'=HYPERLINK\(""x""\)"/);
});

test('refuses a database that has tables but no recorded version', async () => {
  const other = await openDb({ memory: true });
  await other.query('DELETE FROM schema_meta');
  await assert.rejects(migrate(other), /no recorded schema version/);
  await other.close();
});

test('parseCsv handles quotes and CRLF', () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, y","he said ""hi"""\r\n'), [['a', 'b'], ['x, y', 'he said "hi"']]);
});

test('engagement decays with time', () => {
  const s = { segment: 'investor_institutional', stage: 'contacted' };
  const now = new Date('2026-06-01');
  const fresh = engagementScore(s, [{ outcome: 'agreed', occurred_at: new Date('2026-05-31') }], now).score;
  const old = engagementScore(s, [{ outcome: 'agreed', occurred_at: new Date('2026-03-15') }], now).score;
  assert.ok(fresh > old);
});

test('legal route: each status needs its evidence, and only a supported breach is raised', async () => {
  const base = { jurisdiction_id: uk.id, body_type: 'market', body_name: 'Testland Markets Authority' };
  await rejects(call('POST', '/api/legal', { ...base, body_type: 'police' }), /body_type must be one of/);
  await rejects(call('POST', '/api/legal', { ...base, status: 'remit_mapped' }), /statutory wording/);
  const l = await ok('POST', '/api/legal', { ...base, status: 'remit_mapped', remit_text: 'Markets that are fair, efficient and transparent', remit_source_url: 'https://example.com/act' });
  assert.equal(l.status_label, 'Remit mapped');
  await rejects(call('POST', '/api/legal', base), /already tracked/);
  await rejects(call('PATCH', `/api/legal/${l.id}`, { status: 'counsel_instructed' }), /counsel/);
  await rejects(call('PATCH', `/api/legal/${l.id}`, { status: 'opinion_final', counsel: 'Chambers' }), /link to the opinion/);
  await rejects(call('PATCH', `/api/legal/${l.id}`, { opinion_url: 'ftp://x' }), /must start with http/);
  const weak = await ok('PATCH', `/api/legal/${l.id}`, { status: 'opinion_final', counsel: 'Chambers', opinion_url: 'https://example.com/op', conclusion: 'weak' });
  assert.equal(weak.conclusion_label, 'Weak case');
  await rejects(call('PATCH', `/api/legal/${l.id}`, { status: 'raised' }), /breach is arguable/);
  const raised = await ok('PATCH', `/api/legal/${l.id}`, { status: 'raised', conclusion: 'breach_strong' });
  assert.equal(raised.status, 'raised');
  const all = await ok('GET', '/api/legal');
  assert.equal(all.summary.opinions_final, 1);
  assert.equal(all.summary.raised, 1);
  const ms = await ok('POST', '/api/milestones', { title: 'Opinions', metric: 'legal_opinions', target_value: 20 });
  assert.equal(ms.value, 1);
  assert.equal(ms.progress, 0.05);
});

test('migration records the schema version and is safe to run twice', async () => {
  await migrate(db);
  assert.equal((await db.query('SELECT version FROM schema_meta'))[0].version, SCHEMA_VERSION);
  assert.equal((await db.query("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_name = 'legal_reviews'"))[0].n, 1);
});

test('refuses a database at an older or newer schema version, and drops nothing', async () => {
  const other = await openDb({ memory: true });
  await other.query('INSERT INTO team_members (name) VALUES (?)', ['Keep me']);
  await other.query('UPDATE schema_meta SET version = ?', [MIN_UPGRADABLE - 1]);
  await assert.rejects(migrate(other), /Back it up/);
  await other.query('UPDATE schema_meta SET version = ?', [SCHEMA_VERSION + 1]);
  await assert.rejects(migrate(other), /newer than this build/);
  assert.equal((await other.query('SELECT COUNT(*) AS n FROM team_members'))[0].n, 1);
  await other.close();
});

test('a preview deployment will not upgrade an existing database', async () => {
  const other = await openDb({ memory: true });
  await other.query('UPDATE schema_meta SET version = ?', [MIN_UPGRADABLE]);
  process.env.VERCEL_ENV = 'preview';
  try {
    await assert.rejects(migrate(other), /Preview deployments do not upgrade/);
    assert.equal((await other.query('SELECT version FROM schema_meta'))[0].version, MIN_UPGRADABLE);
    process.env.ALLOW_PREVIEW_MIGRATIONS = '1';
    await migrate(other);
    assert.equal((await other.query('SELECT version FROM schema_meta'))[0].version, SCHEMA_VERSION);
  } finally {
    delete process.env.VERCEL_ENV;
    delete process.env.ALLOW_PREVIEW_MIGRATIONS;
    await other.close();
  }
});

test('placeholders are numbered for Postgres', () => {
  assert.equal(numbered('SELECT * FROM t WHERE a = ? AND b IN (?,?)'), 'SELECT * FROM t WHERE a = $1 AND b IN ($2,$3)');
});

test('a failed write inside a transaction leaves nothing behind', async () => {
  const before = (await db.query('SELECT COUNT(*) AS n FROM stakeholders'))[0].n;
  await assert.rejects(db.tx(async () => {
    await db.query("INSERT INTO stakeholders (name, segment) VALUES ('Ghost', 'media')");
    await db.query('INSERT INTO stage_history (stakeholder_id, to_stage) VALUES (?, ?)', [-1, 'identified']);
  }));
  assert.equal((await db.query('SELECT COUNT(*) AS n FROM stakeholders'))[0].n, before);
});

test('HTTP handler serves health, the API and the app shell', async () => {
  const handler = makeHandler(db, { auth: { enabled: false } });
  const request = (path) => new Promise((resolve) => {
    const res = { status: 0, headers: {}, body: '', writeHead(s, h) { this.status = s; this.headers = h; }, end(b) { this.body = b ? String(b) : ''; resolve(this); } };
    handler({ url: path, method: 'GET', headers: {} }, res);
  });
  const health = await request('/api/health');
  assert.equal(health.status, 200);
  assert.equal(JSON.parse(health.body).database, 'pglite');
  assert.equal((await request('/api/meta')).status, 200);
  const shell = await request('/some/client/route');
  assert.equal(shell.status, 200);
  assert.match(shell.body, /<html/i);
  assert.equal((await request('/api/nope')).status, 404);
});

test('survey request: only verified signatures count, with their assets', async () => {
  const s = await ok('POST', '/api/stakeholders', { name: 'Signer', segment: 'investor_institutional', owner_id: owner.id, aum_bn: 250, jurisdiction_id: uk.id });
  await ok('POST', `/api/stakeholders/${s.id}/stage`, evidence({ action_type: 'survey_request' }));
  const r = await ok('GET', '/api/survey-request');
  assert.ok(r.signatories.some((x) => x.id === s.id));
  assert.ok(r.totals.aum_bn >= 250);
  const ms = await ok('POST', '/api/milestones', { title: 'Signatories', metric: 'survey_signatories', target_value: 25 });
  assert.ok(ms.value >= 1);
});

test('pending messages: sending is refused with blanks, then logs, moves the stage and drafts the follow-up', async () => {
  const s = await ok('POST', '/api/stakeholders', { name: 'Message fund', segment: 'investor_institutional', owner_id: owner.id });
  const m = await ok('POST', '/api/outreach', { stakeholder_id: s.id, recipient: 'Chief executive', organisation: 'Message fund', kind: 'note', send_from: '2026-01-01', subject: 'A request', body: 'Dear [Name], please sign.' });
  assert.equal(m.status, 'draft');
  await rejects(call('PATCH', `/api/outreach/${m.id}`, { status: 'ready' }), /bracketed/);
  await rejects(call('POST', `/api/outreach/${m.id}/send`, { team_member_id: owner.id }), /bracketed/);
  const list = await ok('GET', '/api/outreach', null, 'status=pending');
  const row = list.rows.find((r) => r.id === m.id);
  assert.ok(row.due);
  assert.deepEqual(row.placeholders, ['[Name]']);

  await ok('PATCH', `/api/outreach/${m.id}`, { body: 'Dear Ms Smith, please sign.', status: 'ready' });
  const sent = await ok('POST', `/api/outreach/${m.id}/send`, { team_member_id: owner.id, sent_on: '2026-03-02' });
  assert.equal(sent.message.status, 'sent');
  assert.ok(sent.message.activity_id);
  assert.equal(sent.follow_up.kind, 'follow_up');
  assert.equal(sent.follow_up.parent_id, m.id);
  assert.equal(sent.follow_up.send_from, '2026-03-16');
  assert.match(sent.follow_up.subject, /^Re: A request/);
  assert.equal(sent.task.due_date, '2026-03-16');
  assert.equal((await ok('GET', `/api/stakeholders/${s.id}`)).stage, 'contacted');
  await rejects(call('POST', `/api/outreach/${m.id}/send`, {}), /already marked sent/);
  await rejects(call('PATCH', `/api/outreach/${m.id}`, { body: 'Rewritten' }), /Only its notes/);
  await rejects(call('DELETE', `/api/outreach/${m.id}`), /cannot be deleted/);

  // A reply stops the sequence the same day.
  const r = await ok('POST', '/api/activities', { stakeholder_id: s.id, channel: 'email', outcome: 'interested', direction: 'inbound' });
  assert.equal(r.follow_ups_cancelled, 1);
  assert.equal((await ok('GET', `/api/outreach/${sent.follow_up.id}`)).status, 'cancelled');
});

test('pending messages: an unlinked message cannot be marked sent, and the sequence stops after three follow-ups', async () => {
  const loose = await ok('POST', '/api/outreach', { recipient: 'Someone', subject: 'Hello', body: 'Text' });
  await rejects(call('POST', `/api/outreach/${loose.id}/send`, {}), /Link the message to a stakeholder/);

  const s = await ok('POST', '/api/stakeholders', { name: 'Quiet fund', segment: 'investor_institutional' });
  let msg = await ok('POST', '/api/outreach', { stakeholder_id: s.id, recipient: 'CEO', organisation: 'Quiet fund', kind: 'note', subject: 'Ask', body: 'Text' });
  const kinds = [];
  for (let i = 0; i < 4; i += 1) {
    if (msg.recipient.startsWith('[')) await ok('PATCH', `/api/outreach/${msg.id}`, { recipient: 'Head of stewardship' });
    const b = await ok('GET', `/api/outreach/${msg.id}`);
    if (b.placeholders.length) await ok('PATCH', `/api/outreach/${msg.id}`, { subject: b.subject.replace(/\[[^\]]+\]/g, 'x'), body: b.body.replace(/\[[^\]]+\]/g, 'x') });
    const r = await ok('POST', `/api/outreach/${msg.id}/send`, { sent_on: '2026-03-02' });
    kinds.push(r.follow_up ? r.follow_up.kind : null);
    if (!r.follow_up) { assert.match(r.task.title, /^Park/); break; }
    msg = r.follow_up;
  }
  assert.deepEqual(kinds, ['follow_up', 'follow_up', 'follow_up', null]);
});

test('Notion stakeholders data matches the mirror in docs/notion/stakeholders', async () => {
  const { execFileSync } = await import('node:child_process');
  assert.match(execFileSync(process.execPath, ['scripts/build-notion-stakeholders.js', '--check'], { encoding: 'utf8' }), /up to date/);
  const { NOTION_STAKEHOLDERS } = await import('../src/notion-stakeholders.js');
  assert.equal(NOTION_STAKEHOLDERS.length, 65);
  for (const s of NOTION_STAKEHOLDERS) assert.doesNotMatch(s.notes, /@[a-z0-9-]+\.[a-z]/i, `${s.name} notes hold an email address`);
});

test('pending messages data matches the drafts in docs/drafts', async () => {
  const { execFileSync } = await import('node:child_process');
  assert.match(execFileSync(process.execPath, ['scripts/build-outreach.js', '--check'], { encoding: 'utf8' }), /up to date/);
});

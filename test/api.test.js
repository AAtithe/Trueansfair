import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApi, parseCsv } from '../src/api.js';
import { engagementScore } from '../src/domain.js';

let api;
const call = async (method, path, body, query = '') => api(method, path, new URLSearchParams(query), body);
const ok = async (...a) => (await call(...a)).body;
const rejects = (p, re) => assert.rejects(p, (e) => { assert.match(e.message, re); return true; });

let owner, other;
before(async () => {
  api = createApi(openDb(':memory:'));
  owner = await ok('POST', '/api/team', { name: 'Owner', email: 'o@example.com' });
  other = await ok('POST', '/api/team', { name: 'Checker', email: 'c@example.com' });
});

test('new stakeholder starts identified with default ask and history', async () => {
  const s = await ok('POST', '/api/stakeholders', { name: 'Acme', segment: 'company', owner_id: owner.id });
  assert.equal(s.stage, 'identified');
  assert.equal(s.track, 'adoption');
  assert.match(s.ask, /IAS 37/);
  const detail = await ok('GET', `/api/stakeholders/${s.id}`);
  assert.equal(detail.history.length, 1);
});

test('rejects unknown segment and stage set by patch', async () => {
  await rejects(call('POST', '/api/stakeholders', { name: 'X', segment: 'aliens' }), /segment must be one of/);
  const s = await ok('POST', '/api/stakeholders', { name: 'Y', segment: 'investor' });
  await rejects(call('PATCH', `/api/stakeholders/${s.id}`, { stage: 'champion' }), /stage endpoint/);
});

test('logging engagement auto-advances but never backwards', async () => {
  const s = await ok('POST', '/api/stakeholders', { name: 'Fund', segment: 'investor', owner_id: owner.id });
  let r = await ok('POST', '/api/activities', { stakeholder_id: s.id, channel: 'email', outcome: 'no_response', team_member_id: owner.id });
  assert.equal(r.stage_moved_to, 'contacted');
  r = await ok('POST', '/api/activities', { stakeholder_id: s.id, channel: 'meeting', outcome: 'agreed', team_member_id: owner.id });
  assert.equal(r.stage_moved_to, 'supportive');
  r = await ok('POST', '/api/activities', { stakeholder_id: s.id, channel: 'call', outcome: 'interested' });
  assert.equal(r.stage_moved_to, null);
});

test('next action creates a follow-up for the person who logged it', async () => {
  const s = await ok('POST', '/api/stakeholders', { name: 'MP office', segment: 'politician' });
  const r = await ok('POST', '/api/activities', { stakeholder_id: s.id, channel: 'meeting', outcome: 'spoke', team_member_id: other.id, next_action: 'Send briefing', next_action_due: '2030-01-01' });
  assert.equal(r.task.assigned_to, other.id);
  assert.equal(r.task.title, 'Send briefing');
});

test('opted-out contacts cannot be emailed', async () => {
  const s = await ok('POST', '/api/stakeholders', { name: 'NGO', segment: 'civil_society' });
  const c = await ok('POST', `/api/stakeholders/${s.id}/contacts`, { name: 'Pat', opted_out: true });
  await rejects(call('POST', '/api/activities', { stakeholder_id: s.id, contact_id: c.id, channel: 'email', outcome: 'spoke' }), /opted out/);
  // An inbound call from them is still recorded.
  await ok('POST', '/api/activities', { stakeholder_id: s.id, contact_id: c.id, channel: 'call', direction: 'inbound', outcome: 'spoke' });
});

test('in the accounts requires the detail, assurance requires a second person', async () => {
  const s = await ok('POST', '/api/stakeholders', { name: 'Plc', segment: 'company', owner_id: owner.id });
  await rejects(call('POST', `/api/stakeholders/${s.id}/stage`, { to_stage: 'assured', verified_by: other.id, evidence_url: 'https://x' }), /Only a stakeholder with harm recognised/);
  await rejects(call('POST', `/api/stakeholders/${s.id}/stage`, { to_stage: 'in_accounts' }), /accounts_period is required/);
  const moved = await ok('POST', `/api/stakeholders/${s.id}/stage`, { to_stage: 'in_accounts', accounts_period: 'FY2026', harm_area: 'Water pollution', recognition_method: 'provision', provision_amount: 1000 });
  assert.equal(moved.stage, 'in_accounts');
  await rejects(call('POST', `/api/stakeholders/${s.id}/stage`, { to_stage: 'assured', verified_by: owner.id, evidence_url: 'https://x' }), /second pair of eyes/);
  await rejects(call('POST', `/api/stakeholders/${s.id}/stage`, { to_stage: 'assured', verified_by: other.id }), /evidence_url is required/);
  const assured = await ok('POST', `/api/stakeholders/${s.id}/stage`, { to_stage: 'assured', verified_by: other.id, evidence_url: 'https://example.com/note' });
  assert.equal(assured.verified_by, other.id);
});

test('advocacy stakeholders cannot use adoption stages', async () => {
  const s = await ok('POST', '/api/stakeholders', { name: 'Regulator', segment: 'regulator' });
  await rejects(call('POST', `/api/stakeholders/${s.id}/stage`, { to_stage: 'in_accounts' }), /to_stage must be one of/);
});

test('declining needs a reason', async () => {
  const s = await ok('POST', '/api/stakeholders', { name: 'No thanks', segment: 'auditor' });
  await rejects(call('POST', `/api/stakeholders/${s.id}/stage`, { to_stage: 'declined' }), /decline_reason is required/);
  const d = await ok('POST', `/api/stakeholders/${s.id}/stage`, { to_stage: 'declined', decline_reason: 'Not a priority' });
  assert.equal(d.engagement.score, 0);
});

test('dashboard aggregates funnels, team and channels', async () => {
  await ok('POST', `/api/team/${owner.id}/checkins`, { wellbeing: 2, workload: 5, led_by: other.id });
  const d = await ok('GET', '/api/dashboard');
  assert.ok(d.funnels.adoption.total >= 2);
  assert.equal(d.totals.assured, 1);
  assert.equal(d.totals.provisions, 1000);
  const o = d.team.find((m) => m.id === owner.id);
  assert.ok(o.flags.includes('Low wellbeing'));
  assert.ok(o.flags.includes('Stretched'));
  assert.ok(d.channels.some((c) => c.channel === 'meeting'));
});

test('csv import maps labels and owners and reports bad rows', async () => {
  const csv = 'name,segment,owner,influence,contact_name\n"Big Fund, LLP",Institutional investor,Owner,5,Jo\nBad row,martians,,3,\n';
  const r = await ok('POST', '/api/import/stakeholders', { csv });
  assert.equal(r.created, 1);
  assert.equal(r.errors.length, 1);
  assert.equal(r.errors[0].row, 3);
  const list = await ok('GET', '/api/stakeholders', undefined, 'q=Big Fund');
  assert.equal(list[0].segment, 'investor');
  assert.equal(list[0].owner_id, owner.id);
  assert.equal(list[0].contact_count, 1);
});

test('csv export neutralises formula injection', async () => {
  await ok('POST', '/api/stakeholders', { name: '=HYPERLINK("x")', segment: 'media' });
  const out = await call('GET', '/api/export/stakeholders.csv');
  assert.match(out.raw, /"'=HYPERLINK\(""x""\)"/);
});

test('parseCsv handles quotes and CRLF', () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, y","he said ""hi"""\r\n'), [['a', 'b'], ['x, y', 'he said "hi"']]);
});

test('engagement decays with time', () => {
  const s = { segment: 'investor', stage: 'contacted' };
  const now = new Date('2026-06-01');
  const fresh = engagementScore(s, [{ outcome: 'agreed', occurred_at: new Date('2026-05-31') }], now).score;
  const old = engagementScore(s, [{ outcome: 'agreed', occurred_at: new Date('2026-03-15') }], now).score;
  assert.ok(fresh > old);
});

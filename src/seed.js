// Demo data so the screens have something to show. Every name here is fictional.
// Run against an empty database only: npm run seed
import { openDb } from './db.js';
import { createApi } from './api.js';

const db = openDb();
if (db.prepare('SELECT COUNT(*) AS n FROM stakeholders').get().n > 0) {
  console.log('Database already has stakeholders. Seed skipped.');
  process.exit(0);
}
const api = createApi(db);
const call = async (method, path, body) => (await api(method, path, new URLSearchParams(), body)).body;
const daysAgo = (d) => new Date(Date.now() - d * 86_400_000).toISOString();
const dateIn = (d) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);

const team = {};
for (const m of [
  { key: 'lead', name: 'Alex Morgan', role: 'Campaign lead', email: 'alex.demo@example.com', weekly_target: 12 },
  { key: 'policy', name: 'Priya Shah', role: 'Policy and regulators', focus_segment: 'regulator', email: 'priya.demo@example.com', weekly_target: 15 },
  { key: 'investor', name: 'Sam Okafor', role: 'Investor engagement', focus_segment: 'investor', email: 'sam.demo@example.com', weekly_target: 18 },
  { key: 'adoption', name: 'Jordan Ellis', role: 'Adoption partner', focus_segment: 'company', email: 'jordan.demo@example.com', weekly_target: 20 },
  { key: 'community', name: 'Riley Chen', role: 'Civil society and public', focus_segment: 'civil_society', email: 'riley.demo@example.com', weekly_target: 25 },
]) team[m.key] = await call('POST', '/api/team', m);

const S = [
  ['Meridian Restaurant Group (demo)', 'company', 'adoption', 4, 'sympathetic', 'UK'],
  ['Harbourline Hotels (demo)', 'company', 'adoption', 3, 'neutral', 'UK'],
  ['Copperleaf Foods plc (demo)', 'company', 'adoption', 5, 'sceptical', 'UK'],
  ['Brightwater Utilities (demo)', 'company', 'adoption', 5, 'neutral', 'UK'],
  ['Oakfield Bakeries (demo)', 'company', 'adoption', 2, 'advocate', 'UK'],
  ['National Reporting Council (demo)', 'regulator', 'policy', 5, 'neutral', 'UK'],
  ['Markets Conduct Authority (demo)', 'regulator', 'policy', 5, 'sceptical', 'UK'],
  ['International Standards Board (demo)', 'standard_setter', 'policy', 5, 'neutral', 'Global'],
  ['Northbridge Pension Fund (demo)', 'investor', 'investor', 5, 'sympathetic', 'UK'],
  ['Silverline Asset Management (demo)', 'investor', 'investor', 4, 'neutral', 'UK'],
  ['Evergreen Stewardship Partners (demo)', 'investor', 'investor', 3, 'advocate', 'NL'],
  ['Clarke & Fenwick Audit (demo)', 'auditor', 'policy', 4, 'sceptical', 'UK'],
  ['Office of a Treasury Committee member (demo)', 'politician', 'lead', 4, 'sympathetic', 'UK'],
  ['Shadow spokesperson for business (demo)', 'politician', 'lead', 4, 'neutral', 'UK'],
  ['Fair Economy Network (demo)', 'civil_society', 'community', 3, 'advocate', 'UK'],
  ['Rivers Trust Alliance (demo)', 'civil_society', 'community', 2, 'sympathetic', 'UK'],
  ['Supply Chain Rights Watch (demo)', 'human_rights', 'community', 3, 'sympathetic', 'Global'],
  ['Centre for Accounting Futures (demo)', 'academic', 'lead', 3, 'advocate', 'UK'],
  ['Business desk, national daily (demo)', 'media', 'lead', 4, 'neutral', 'UK'],
  ['Campaign supporters list (demo)', 'public', 'community', 1, 'advocate', 'UK'],
];
const ids = {};
for (const [name, segment, owner, influence, stance, country] of S) {
  const s = await call('POST', '/api/stakeholders', { name, segment, owner_id: team[owner].id, influence, stance, country, kind: segment === 'public' ? 'individual' : 'organisation', changed_by: team.lead.id });
  ids[name] = s;
  await call('POST', `/api/stakeholders/${s.id}/contacts`, { name: `Contact at ${name.replace(' (demo)', '')}`, role: segment === 'company' ? 'Finance Director' : 'Lead contact', email: `contact${s.id}@example.com`, decision_maker: true });
}

const log = (name, member, channel, outcome, days, summary, extra = {}) =>
  call('POST', '/api/activities', { stakeholder_id: ids[name].id, team_member_id: team[member].id, channel, outcome, occurred_at: daysAgo(days), summary, ...extra });

await log('Meridian Restaurant Group (demo)', 'adoption', 'meeting', 'interested', 40, 'Walked the FD through the IAS 37 argument for packaging waste obligations.');
await log('Meridian Restaurant Group (demo)', 'adoption', 'meeting', 'agreed', 20, 'Board agreed to recognise a provision for the FY26 year end.');
await log('Oakfield Bakeries (demo)', 'adoption', 'call', 'agreed', 60, 'Owner keen to lead by example.');
await log('Harbourline Hotels (demo)', 'adoption', 'email', 'spoke', 12, 'Sent chapter summary and worked example.', { next_action: 'Follow up with CFO on worked example', next_action_due: dateIn(-2) });
await log('Copperleaf Foods plc (demo)', 'adoption', 'meeting', 'objection', 8, 'Concern about first mover disadvantage against peers.', { next_action: 'Send investor letters showing demand', next_action_due: dateIn(5) });
await log('National Reporting Council (demo)', 'policy', 'roundtable', 'interested', 15, 'Technical team open to reviewing guidance on true and fair.');
await log('Markets Conduct Authority (demo)', 'policy', 'consultation', 'spoke', 30, 'Submitted consultation response.');
await log('International Standards Board (demo)', 'policy', 'letter', 'no_response', 45, 'Letter on constructive obligations.');
await log('Northbridge Pension Fund (demo)', 'investor', 'meeting', 'agreed', 10, 'Will raise in stewardship meetings with top 20 holdings.');
await log('Silverline Asset Management (demo)', 'investor', 'webinar', 'interested', 5, 'Attended investor webinar, asked for briefing pack.', { next_action: 'Send investor briefing pack', next_action_due: dateIn(1) });
await log('Evergreen Stewardship Partners (demo)', 'investor', 'call', 'agreed', 25, 'Co-signing the investor letter.');
await log('Clarke & Fenwick Audit (demo)', 'policy', 'meeting', 'objection', 18, 'Audit partner sceptical about measurement reliability.');
await log('Office of a Treasury Committee member (demo)', 'lead', 'meeting', 'interested', 9, 'Interested in the tax burden argument.');
await log('Fair Economy Network (demo)', 'community', 'event', 'agreed', 14, 'Joint event planned for spring.');
await log('Supply Chain Rights Watch (demo)', 'community', 'call', 'interested', 3, 'Link to remediation obligations resonated.', { direction: 'inbound' });
await log('Centre for Accounting Futures (demo)', 'lead', 'book', 'agreed', 33, 'Adding the book to the reading list.');
await log('Business desk, national daily (demo)', 'lead', 'media', 'spoke', 2, 'Background briefing given.');
await log('Campaign supporters list (demo)', 'community', 'email', 'interested', 1, 'Newsletter to supporters.');

const stage = (name, to, body = {}) => call('POST', `/api/stakeholders/${ids[name].id}/stage`, { to_stage: to, changed_by: team.lead.id, ...body });
await stage('Oakfield Bakeries (demo)', 'in_accounts', { accounts_period: 'FY2025', harm_area: 'Single-use packaging', recognition_method: 'provision', provision_amount: 42000, evidence_url: 'https://example.com/oakfield-fy25-note' });
await stage('Oakfield Bakeries (demo)', 'assured', { verified_by: team.policy.id });
await stage('Meridian Restaurant Group (demo)', 'in_accounts', { accounts_period: 'FY2026', harm_area: 'Food waste and packaging', recognition_method: 'provision', provision_amount: 185000 });
await stage('Northbridge Pension Fund (demo)', 'champion', { note: 'Public statement of support' });
await stage('Centre for Accounting Futures (demo)', 'champion');
await stage('Markets Conduct Authority (demo)', 'engaged');

await call('POST', '/api/tasks', { title: 'Draft regulator briefing note', assigned_to: team.policy.id, due_date: dateIn(3) });
await call('POST', '/api/tasks', { title: 'Book roundtable venue', assigned_to: team.community.id, due_date: dateIn(-4) });

for (const [k, wb, wl, d] of [['lead', 4, 4, 6], ['policy', 4, 3, 10], ['investor', 3, 4, 8], ['adoption', 2, 5, 5], ['community', 5, 2, 30]]) {
  await call('POST', `/api/team/${team[k].id}/checkins`, {
    led_by: team.lead.id, checkin_date: dateIn(-d), wellbeing: wb, workload: wl,
    wins: 'Progress logged this fortnight.', blockers: wl >= 5 ? 'Too many adoption meetings in one week.' : null,
    support_needed: wb <= 2 ? 'Rebalance the adoption pipeline.' : null,
  });
}
console.log('Demo data loaded.');

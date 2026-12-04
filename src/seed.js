// Starter data.
//   Jurisdictions and milestones are real reference points for the campaign: governance seats come
//   from the IFRS Foundation's published membership (see the Playbook sources). Receptiveness
//   scores are placeholders for the team to set.
//   Team members and stakeholders are fictional, marked (demo), so the screens have something to show.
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

// ---------- team (fictional) ----------
const team = {};
for (const m of [
  { key: 'lead', name: 'Alex Morgan', role: 'Campaign lead', focus_segment: 'ifrs', email: 'alex.demo@example.com', weekly_target: 12 },
  { key: 'policy', name: 'Priya Shah', role: 'Governments and regulators', focus_segment: 'jurisdictions', email: 'priya.demo@example.com', weekly_target: 15 },
  { key: 'investor', name: 'Sam Okafor', role: 'Investors and insurers', focus_segment: 'investors', email: 'sam.demo@example.com', weekly_target: 18 },
  { key: 'proof', name: 'Jordan Ellis', role: 'Proof points', focus_segment: 'proof', email: 'jordan.demo@example.com', weekly_target: 20 },
  { key: 'community', name: 'Riley Chen', role: 'Coalition', focus_segment: 'coalition', email: 'riley.demo@example.com', weekly_target: 25 },
]) team[m.key] = await call('POST', '/api/team', m);

// ---------- jurisdictions (reference data; receptiveness is a placeholder) ----------
const J = {};
for (const j of [
  { name: 'United Kingdom', code: 'UK', region: 'Europe', monitoring_board: 1, asaf: 1, receptiveness: 4, owner: 'policy',
    key_bodies: 'HM Treasury; Financial Conduct Authority (Monitoring Board); UK Endorsement Board (ASAF); Financial Reporting Council; Department for Business and Trade',
    route: 'The UK endorsement test asks whether a standard is likely to be conducive to the long term public good and not contrary to a true and fair view (SI 2019/685 reg 7). Make the case through the UKEB and FCA, with HM Treasury support.' },
  { name: 'European Union', code: 'EU', region: 'Europe', monitoring_board: 1, asaf: 1, receptiveness: 4, owner: 'policy',
    key_bodies: 'European Commission (Monitoring Board); EFRAG (ASAF); ESMA; European Parliament ECON committee',
    route: 'Endorsement turns on whether a standard is conducive to the European public good. Double materiality remains in ESRS. Build on EFRAG and Commission familiarity with impact.' },
  { name: 'Japan', code: 'JP', region: 'Asia-Oceania', monitoring_board: 1, asaf: 1, receptiveness: 3, owner: 'policy',
    key_bodies: 'Financial Services Agency (chairs the Monitoring Board); ASBJ (ASAF); GPIF',
    route: 'GPIF describes itself as a universal owner and says reducing negative externalities is vital for portfolio returns. Use GPIF\'s own language with the FSA.' },
  { name: 'Brazil', code: 'BR', region: 'Americas', monitoring_board: 1, receptiveness: 3, owner: 'policy', ifrs_status: 'required',
    key_bodies: 'CVM (Monitoring Board); CPC; GLASS (ASAF, regional)', route: 'Early adopter of ISSB standards through CVM rules. Test appetite for the financial statements equivalent.' },
  { name: 'Korea', code: 'KR', region: 'Asia-Oceania', monitoring_board: 1, receptiveness: 2, ifrs_status: 'required', key_bodies: 'Financial Services Commission (Monitoring Board); KASB' },
  { name: 'China', code: 'CN', region: 'Asia-Oceania', monitoring_board: 1, asaf: 1, receptiveness: 2, ifrs_status: 'converged', key_bodies: 'Ministry of Finance (Monitoring Board and ASAF)' },
  { name: 'United States', code: 'US', region: 'Americas', monitoring_board: 1, asaf: 1, receptiveness: 1, ifrs_status: 'not_used', key_bodies: 'SEC (Monitoring Board); FASB (ASAF)', notes: 'US GAAP for domestic issuers. Low expected receptiveness; aim for neutrality rather than support.' },
  { name: 'Canada', code: 'CA', region: 'Americas', asaf: 1, receptiveness: 3, key_bodies: 'Accounting Standards Board (ASAF); Canadian Securities Administrators' },
  { name: 'Australia', code: 'AU', region: 'Asia-Oceania', asaf: 1, receptiveness: 3, key_bodies: 'AASB (ASAF, jointly with New Zealand XRB); ASIC; Treasury' },
  { name: 'New Zealand', code: 'NZ', region: 'Asia-Oceania', asaf: 1, receptiveness: 4, key_bodies: 'External Reporting Board (ASAF, jointly with AASB)' },
  { name: 'France', code: 'FR', region: 'Europe', asaf: 1, receptiveness: 4, key_bodies: 'Autorite des normes comptables (ASAF); AMF' },
  { name: 'Germany', code: 'DE', region: 'Europe', asaf: 1, receptiveness: 3, key_bodies: 'DRSC (ASAF); BaFin' },
  { name: 'Italy', code: 'IT', region: 'Europe', asaf: 1, receptiveness: 3, key_bodies: 'Organismo Italiano di Contabilita (ASAF); CONSOB' },
  { name: 'Saudi Arabia', code: 'SA', region: 'Asia-Oceania', asaf: 1, receptiveness: 2, key_bodies: 'SOCPA (ASAF); Capital Market Authority' },
  { name: 'South Africa', code: 'ZA', region: 'Africa', receptiveness: 4, key_bodies: 'JSE; Financial Reporting Standards Council; PAFA (ASAF, regional)', notes: 'Strong integrated reporting tradition (King IV). Check route via PAFA.' },
]) {
  const { owner, ...body } = j;
  J[j.code] = await call('POST', '/api/jurisdictions', { ...body, owner_id: owner ? team[owner].id : null });
}

// ---------- stakeholders (fictional) ----------
const S = [
  // name, segment, owner, influence, stance, jurisdiction, aum
  ['Meridian Restaurant Group (demo)', 'company', 'proof', 3, 'sympathetic', 'UK'],
  ['Oakfield Bakeries (demo)', 'company', 'proof', 2, 'advocate', 'UK'],
  ['Brightwater Utilities (demo)', 'company', 'proof', 4, 'neutral', 'UK'],
  ['Nordvik Shipping (demo)', 'company', 'proof', 3, 'sympathetic', 'EU'],
  ['Northbridge Pension Fund (demo)', 'investor_institutional', 'investor', 5, 'sympathetic', 'UK', 180],
  ['Kaiyo Public Pension Reserve (demo)', 'investor_institutional', 'investor', 5, 'neutral', 'JP', 900],
  ['Silverline Asset Management (demo)', 'investor_institutional', 'investor', 4, 'sceptical', 'US', 420],
  ['Evergreen Stewardship Partners (demo)', 'investor_portfolio', 'investor', 2, 'advocate', 'EU', 6],
  ['Hearth Family Office (demo)', 'investor_portfolio', 'investor', 1, 'advocate', 'UK', 0.8],
  ['Atlas Re (demo)', 'insurer', 'investor', 5, 'sympathetic', 'EU', 300],
  ['Harbour Mutual Insurance (demo)', 'insurer', 'investor', 3, 'neutral', 'UK', 45],
  ['Treasury officials, financial reporting team (demo)', 'government', 'policy', 5, 'neutral', 'UK'],
  ['Conduct regulator, accounting policy (demo)', 'securities_regulator', 'policy', 5, 'neutral', 'UK'],
  ['Endorsement board secretariat (demo)', 'standard_setter', 'policy', 4, 'sympathetic', 'UK'],
  ['Commission financial reporting unit (demo)', 'government', 'policy', 5, 'neutral', 'EU'],
  ['European advisory group, technical staff (demo)', 'standard_setter', 'policy', 4, 'sympathetic', 'EU'],
  ['Financial services agency, international affairs (demo)', 'securities_regulator', 'policy', 5, 'neutral', 'JP'],
  ['Securities commission, standards team (demo)', 'securities_regulator', 'policy', 4, 'sympathetic', 'BR'],
  ['External reporting board staff (demo)', 'standard_setter', 'policy', 3, 'sympathetic', 'NZ'],
  ['Treasury committee member (demo)', 'politician', 'lead', 4, 'sympathetic', 'UK'],
  ['IOSCO Committee 1 member delegation (demo)', 'iosco', 'policy', 5, 'neutral'],
  ['IOSCO Growth and Emerging Markets contact (demo)', 'iosco', 'policy', 3, 'neutral'],
  ['IASB board member (demo)', 'ifrs_body', 'lead', 5, 'sceptical'],
  ['IASB research staff (demo)', 'ifrs_body', 'lead', 4, 'neutral'],
  ['IFRS Advisory Council member (demo)', 'ifrs_body', 'lead', 3, 'sympathetic'],
  ['Capital Markets Advisory Committee member (demo)', 'ifrs_body', 'investor', 3, 'neutral'],
  ['Fair Economy Network (demo)', 'civil_society', 'community', 3, 'advocate', 'UK'],
  ['Supply Chain Rights Watch (demo)', 'human_rights', 'community', 3, 'sympathetic'],
  ['Centre for Accounting Futures (demo)', 'academic', 'lead', 3, 'advocate', 'UK'],
  ['Clarke and Fenwick Audit (demo)', 'auditor', 'policy', 4, 'sceptical', 'UK'],
  ['Business desk, national daily (demo)', 'media', 'lead', 4, 'neutral', 'UK'],
];
const ids = {};
for (const [name, segment, owner, influence, stance, j, aum] of S) {
  const s = await call('POST', '/api/stakeholders', { name, segment, owner_id: team[owner].id, influence, stance, jurisdiction_id: j ? J[j].id : null, aum_bn: aum ?? null, changed_by: team.lead.id });
  ids[name] = s;
  await call('POST', `/api/stakeholders/${s.id}/contacts`, { name: `Lead contact, ${name.replace(' (demo)', '')}`, role: 'Lead contact', email: `contact${s.id}@example.com`, decision_maker: true });
}

const log = (name, member, channel, outcome, days, summary, extra = {}) =>
  call('POST', '/api/activities', { stakeholder_id: ids[name].id, team_member_id: team[member].id, channel, outcome, occurred_at: daysAgo(days), summary, ...extra });

await log('Oakfield Bakeries (demo)', 'proof', 'meeting', 'agreed', 70, 'Owner agreed to provide for packaging harm and let us cite it.');
await log('Meridian Restaurant Group (demo)', 'proof', 'meeting', 'agreed', 25, 'Board will disclose cost of food waste harm in the FY26 notes.');
await log('Nordvik Shipping (demo)', 'proof', 'call', 'interested', 9, 'Already pays voluntary compensation to port communities. Exploring disclosure.');
await log('Brightwater Utilities (demo)', 'proof', 'email', 'no_response', 40, 'Sent worked example.');
await log('Northbridge Pension Fund (demo)', 'investor', 'meeting', 'agreed', 12, 'CIO will sign the investor letter and raise at CMAC.');
await log('Kaiyo Public Pension Reserve (demo)', 'investor', 'meeting', 'interested', 6, 'Universal owner framing landed. Wants the drafting.', { next_action: 'Send draft paragraph 1.3 wording and investor letter', next_action_due: dateIn(2) });
await log('Silverline Asset Management (demo)', 'investor', 'webinar', 'objection', 15, 'Worried about comparability during transition.');
await log('Evergreen Stewardship Partners (demo)', 'investor', 'call', 'agreed', 30, 'Asked 12 portfolio companies to estimate returns after harm.');
await log('Atlas Re (demo)', 'investor', 'meeting', 'agreed', 8, 'Chief risk officer: unpriced harm is shrinking the insurable universe.');
await log('Harbour Mutual Insurance (demo)', 'investor', 'email', 'spoke', 20, 'Shared the protection gap data.', { next_action: 'Book call with CRO', next_action_due: dateIn(-3) });
await log('Treasury officials, financial reporting team (demo)', 'policy', 'meeting', 'interested', 14, 'Interested in the tax burden argument. Asked how endorsement test applies.');
await log('Endorsement board secretariat (demo)', 'policy', 'roundtable', 'agreed', 18, 'Will raise paragraph 1.3 at the next ASAF meeting.');
await log('Conduct regulator, accounting policy (demo)', 'policy', 'meeting', 'spoke', 33, 'Polite. Wants to see investor demand first.');
await log('European advisory group, technical staff (demo)', 'policy', 'meeting', 'interested', 10, 'Sees link to impact materiality.');
await log('Financial services agency, international affairs (demo)', 'policy', 'letter', 'no_response', 50, 'Letter via embassy contact.');
await log('Securities commission, standards team (demo)', 'policy', 'webinar', 'interested', 22, 'Asked for a briefing in Portuguese.');
await log('IOSCO Committee 1 member delegation (demo)', 'policy', 'introduction', 'spoke', 26, 'Introduction through a member regulator.');
await log('IASB research staff (demo)', 'lead', 'meeting', 'spoke', 16, 'Staff will note it for the agenda consultation. Need evidence of demand.');
await log('IASB board member (demo)', 'lead', 'event', 'objection', 40, 'Framework is not a standard; ISSB is the home for sustainability.');
await log('IFRS Advisory Council member (demo)', 'lead', 'call', 'interested', 4, 'Will raise under agenda priorities.', { direction: 'inbound' });
await log('Fair Economy Network (demo)', 'community', 'event', 'agreed', 13, 'Will coordinate civil society submissions for 2027.');
await log('Supply Chain Rights Watch (demo)', 'community', 'call', 'interested', 3, 'Link to remediation obligations resonated.', { direction: 'inbound' });
await log('Centre for Accounting Futures (demo)', 'lead', 'book', 'agreed', 35, 'Publishing a drafting paper on paragraph 1.3.');
await log('Treasury committee member (demo)', 'lead', 'meeting', 'interested', 7, 'Will table a written question.');
await log('Business desk, national daily (demo)', 'lead', 'media', 'spoke', 2, 'Background briefing given.');

const act = (name, body) => call('POST', `/api/stakeholders/${ids[name].id}/stage`, { to_stage: 'acted', changed_by: team.lead.id, action_date: dateIn(-5), evidence_url: 'https://example.com/evidence-demo', ...body });
await act('Oakfield Bakeries (demo)', { action_type: 'provision', action_summary: 'Provision for packaging remediation in FY25 accounts.', harm_area: 'Single-use packaging', amount: 42000, verified_by: team.policy.id });
await act('Meridian Restaurant Group (demo)', { action_type: 'disclosure', action_summary: 'Note disclosure of estimated cost of food waste harm.', harm_area: 'Food waste', amount: 185000, verified_by: team.policy.id });
await act('Northbridge Pension Fund (demo)', { action_type: 'letter_signed', action_summary: 'Signed the investor letter to the IASB.', verified_by: team.proof.id });
await act('Evergreen Stewardship Partners (demo)', { action_type: 'public_statement', action_summary: 'Published portfolio returns after harm estimates.', verified_by: team.proof.id });
await act('Atlas Re (demo)', { action_type: 'public_statement', action_summary: 'Public statement on insurability and unpriced harm.', verified_by: team.proof.id });
await act('Endorsement board secretariat (demo)', { action_type: 'committee_raised', action_summary: 'Raised paragraph 1.3 at ASAF.', verified_by: team.investor.id });
await act('Centre for Accounting Futures (demo)', { action_type: 'publication', action_summary: 'Drafting paper published.', verified_by: team.policy.id });
await call('POST', `/api/stakeholders/${ids['Hearth Family Office (demo)'].id}/stage`, { to_stage: 'supportive' });

// ---------- milestones (the route) ----------
const M = [
  [1, 'Five businesses on record as proof points', 'proof', 'acted:proof', 5, '2027-03-31', 'proof', 'in_progress', 'Compensation paid, IAS 37 provision or note disclosure, each with a public source we can cite.'],
  [2, 'Investor letter with $1,000bn behind it', 'investors', 'aum', 1000, '2027-04-30', 'investor', 'in_progress', 'Asset owners first, then managers. Ask: returns after compensating for harm.'],
  [3, 'Ten smaller portfolio investors asking their holdings', 'investors', 'acted:investors', 10, '2027-06-30', 'investor', 'in_progress', 'Portfolio companies asked to estimate returns after harm, results published.'],
  [4, 'Three insurers on record on insurability', 'insurers', 'acted:insurers', 3, '2027-06-30', 'investor', 'in_progress', 'Public statements linking unpriced harm to the protection gap.'],
  [5, 'Coalition submissions drafted for the 2027 consultation', 'coalition', 'acted:coalition', 15, '2027-03-31', 'community', 'in_progress', 'Civil society, human rights, academic and auditor submissions ready before the RfI opens.'],
  [6, 'Three jurisdictions formally asking the IFRS Foundation', 'jurisdictions', 'jurisdictions_acted', 3, '2027-09-30', 'policy', 'in_progress', 'Priority: UK, EU, Japan, New Zealand. Through the Monitoring Board, ASAF or the endorsement body.'],
  [7, 'Raised in IOSCO Committee 1', 'iosco', 'acted:iosco', 1, '2027-09-30', 'policy', 'not_started', 'Via a member regulator, framed as investor protection.'],
  [8, 'Raised at the Monitoring Board', 'iosco', null, null, '2027-12-31', 'policy', 'not_started', 'By a member authority, in the context of the agenda consultation.'],
  [9, 'Strong response to the joint IASB and ISSB agenda consultation', 'ifrs', null, null, '2027-10-31', 'lead', 'not_started', 'Request for Information expected by mid 2027 (planning date Q2 2027), 120 days for comment. Coordinated submissions from investors, insurers, jurisdictions and coalition.'],
  [10, 'Paragraph 1.3 project on the IASB work plan', 'ifrs', 'acted:ifrs', 1, '2028-06-30', 'lead', 'not_started', 'Feedback statement on the consultation names it as a priority.'],
  [11, 'Discussion Paper or Exposure Draft published', 'ifrs', null, null, '2029-06-30', 'lead', 'not_started', 'At least 120 days for comment. Campaign responds in force.'],
  [12, 'Paragraph 1.3 amended, transition agreed', 'ifrs', null, null, '2030-12-31', 'lead', 'not_started', 'Supermajority vote. Transition plan for Standards that follow.'],
];
for (const [sequence, title, workstream, metric, target_value, target_date, owner, status, description] of M) {
  await call('POST', '/api/milestones', { sequence, title, workstream, metric, target_value, target_date, owner_id: team[owner].id, status, description });
}

await call('POST', '/api/tasks', { title: 'Draft model consultation response for coalition partners', assigned_to: team.community.id, due_date: dateIn(10) });
await call('POST', '/api/tasks', { title: 'Brief Treasury on endorsement test and paragraph 1.3', assigned_to: team.policy.id, due_date: dateIn(-4) });

for (const [k, wb, wl, d] of [['lead', 4, 4, 6], ['policy', 3, 5, 10], ['investor', 4, 3, 8], ['proof', 2, 4, 5], ['community', 5, 2, 30]]) {
  await call('POST', `/api/team/${team[k].id}/checkins`, {
    led_by: team.lead.id, checkin_date: dateIn(-d), wellbeing: wb, workload: wl,
    wins: 'Progress logged this fortnight.', blockers: wl >= 5 ? 'Too many jurisdictions for one person.' : null,
    support_needed: wb <= 2 ? 'Rebalance the proof point pipeline.' : null,
  });
}
console.log('Starter data loaded.');

// Starter data.
//   Jurisdictions and milestones are real reference points for the campaign: governance seats come
//   from the IFRS Foundation's published membership (see the Playbook sources). Receptiveness
//   scores are placeholders for the team to set.
//   Team members and stakeholders are fictional, marked (demo), so the screens have something to show.
// Run against an empty database only: npm run seed
import { openDb, NOW } from './db.js';
import { createApi } from './api.js';
import { ANCHORS } from '../public/anchors.js';
import { OUTREACH } from './outreach-data.js';
import { NOTION_STAKEHOLDERS } from './notion-stakeholders.js';

// --reference loads only the reference data (jurisdictions, regulators, milestones, investor
// networks, anchor long list) with no owners: the starting point for the live database.
const REFERENCE_ONLY = process.argv.includes('--reference');
// Migrations and seeding use the direct (unpooled) connection where there is one.
if (process.env.VERCEL && !process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set: connect the Neon database to this Vercel project.');
const db = await openDb({ url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL });
// Seeds an empty database only, so running it on every deploy is safe.
const [{ n }] = await db.query('SELECT (SELECT COUNT(*) FROM stakeholders) + (SELECT COUNT(*) FROM jurisdictions) AS n');
const anchorFields = (a) => ({
  segment: a.type === 'insurer' ? 'insurer' : 'investor_institutional',
  influence: a.aum_bn >= 500 ? 5 : a.aum_bn >= 100 ? 4 : 3,
  country: a.country, aum_bn: a.aum_bn ?? null, website: a.source,
  notes: `Anchor long list, ${ANCHORS.tiers[a.tier].toLowerCase()} tier. Reference entry: not yet approached. ${a.why}${a.caution ? ` Caution: ${a.caution}` : ''}`,
});

// Pending messages: the outbound drafts in docs/drafts, built into src/outreach-data.js by
// scripts/build-outreach.js. New drafts are added; a draft nobody has edited, marked ready, sent or
// cancelled is refreshed from the file. Anything the team has touched is theirs and is left alone.
const loadOutreach = async () => {
  let added = 0, refreshed = 0;
  for (const m of OUTREACH) {
    const [st] = await db.query('SELECT id FROM stakeholders WHERE name = ? ORDER BY id LIMIT 1', [m.stakeholder]);
    const v = [st?.id ?? null, m.recipient, m.organisation, m.channel, m.kind, m.tier ?? null, m.wave ?? null, m.send_from ?? null,
      m.subject, m.body, m.notes ?? null, m.source ?? null, m.follow_up ? JSON.stringify(m.follow_up) : null, m.follow_up_days ?? 14, m.max_follow_ups ?? 3];
    const ins = await db.query(`INSERT INTO outreach_messages (stakeholder_id, recipient, organisation, channel, kind, tier, wave, send_from, subject, body, notes, source, follow_up, follow_up_days, max_follow_ups, slug)
                                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT (slug) DO NOTHING RETURNING id`, [...v, m.slug]);
    if (ins.length) { added += 1; continue; }
    const up = await db.query(`UPDATE outreach_messages SET stakeholder_id = COALESCE(stakeholder_id, ?), recipient = ?, organisation = ?, channel = ?, kind = ?, tier = ?, wave = ?,
                                 send_from = ?, subject = ?, body = ?, notes = ?, source = ?, follow_up = ?, follow_up_days = ?, max_follow_ups = ?, updated_at = ${NOW}
                               WHERE slug = ? AND status = 'draft' AND edited = 0
                                 AND (subject IS DISTINCT FROM ? OR body IS DISTINCT FROM ? OR send_from IS DISTINCT FROM ? OR recipient IS DISTINCT FROM ?
                                      OR notes IS DISTINCT FROM ? OR follow_up IS DISTINCT FROM ? OR stakeholder_id IS NULL)
                               RETURNING id`, [...v, m.slug, m.subject, m.body, m.send_from ?? null, m.recipient, m.notes ?? null, v[12]]);
    refreshed += up.length;
  }
  return { added, refreshed };
};

// SVI's Notion stakeholders (src/notion-stakeholders.js, built from docs/notion/stakeholders by
// scripts/build-notion-stakeholders.js). A name not yet in the CRM is added as a reference entry with
// no owner. An entry nobody has worked (no owner, no activity, still identified, notes still from
// Notion) is refreshed from the file. Anything the team has touched is theirs and is left alone.
const loadNotionStakeholders = async () => {
  const api = createApi(db);
  const [au] = await db.query("SELECT id FROM jurisdictions WHERE code = 'AU'");
  let added = 0, refreshed = 0;
  for (const s of NOTION_STAKEHOLDERS) {
    const jId = s.jurisdiction === 'AU' ? au?.id ?? null : null;
    const [existing] = await db.query('SELECT id FROM stakeholders WHERE lower(name) = lower(?) ORDER BY id LIMIT 1', [s.name]);
    if (!existing) {
      const r = await api('POST', '/api/stakeholders', new URLSearchParams(), {
        name: s.name, segment: s.segment, jurisdiction_id: jId, country: s.country, influence: s.influence, stance: 'neutral', website: s.website, notes: s.notes,
      });
      if (r.status >= 300) throw new Error(`Notion stakeholder ${s.name}: ${JSON.stringify(r.body)}`);
      added += 1;
      continue;
    }
    const up = await db.query(`UPDATE stakeholders st SET segment = ?, influence = ?, website = ?, notes = ?, jurisdiction_id = COALESCE(st.jurisdiction_id, ?), updated_at = ${NOW}
                                WHERE st.id = ? AND st.stage = 'identified' AND st.owner_id IS NULL AND st.notes LIKE 'From SVI Notion%'
                                  AND NOT EXISTS (SELECT 1 FROM activities a WHERE a.stakeholder_id = st.id)
                                  AND (st.notes IS DISTINCT FROM ? OR st.segment <> ? OR st.influence <> ? OR st.website IS DISTINCT FROM ?)
                                RETURNING st.id`, [s.segment, s.influence, s.website, s.notes, jId, existing.id, s.notes, s.segment, s.influence, s.website]);
    refreshed += up.length;
  }
  return { added, refreshed };
};

if (n > 0) {
  // Refresh anchor entries nobody has worked yet, so research edits to public/anchors.js reach the
  // live database. Anything with an owner, a logged activity or a stage beyond identified is the
  // team's record and is left alone.
  let refreshed = 0;
  for (const a of ANCHORS.list) {
    const f = anchorFields(a);
    const rows = await db.query(`UPDATE stakeholders s SET segment = ?, influence = ?, country = ?, aum_bn = ?, website = ?, notes = ?
                                  WHERE s.name = ? AND s.stage = 'identified' AND s.owner_id IS NULL AND s.notes LIKE 'Anchor long list,%'
                                    AND NOT EXISTS (SELECT 1 FROM activities a WHERE a.stakeholder_id = s.id)
                                    AND (s.notes IS DISTINCT FROM ? OR s.aum_bn IS DISTINCT FROM ? OR s.influence <> ? OR s.website IS DISTINCT FROM ?)
                                  RETURNING s.id`,
      [f.segment, f.influence, f.country, f.aum_bn, f.website, f.notes, a.name, f.notes, f.aum_bn, f.influence, f.website]);
    refreshed += rows.length;
  }
  const ns = await loadNotionStakeholders();
  const o = await loadOutreach();
  console.log(`Database already has data. Seed skipped; ${refreshed} untouched anchor entries refreshed; Notion stakeholders: ${ns.added} added, ${ns.refreshed} refreshed; pending messages: ${o.added} added, ${o.refreshed} refreshed.`);
  await db.close();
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
]) if (!REFERENCE_ONLY) team[m.key] = await call('POST', '/api/team', m);
const tid = (k) => team[k]?.id ?? null;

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
  { name: 'India', code: 'IN', region: 'Asia-Oceania', receptiveness: 4, ifrs_status: 'converged', key_bodies: 'Ministry of Corporate Affairs; SEBI; NFRA; ICAI', notes: 'Survey country: 45% of investors chose a compensation-related expectation, the highest of the eight. Governance seats to verify.' },
  { name: 'Singapore', code: 'SG', region: 'Asia-Oceania', receptiveness: 3, key_bodies: 'Monetary Authority of Singapore; ACRA; Accounting Standards Council', notes: 'Survey country. Governance seats to verify.' },
  { name: 'Colombia', code: 'CO', region: 'Americas', receptiveness: 3, key_bodies: 'Superintendencia Financiera; Consejo Tecnico de la Contaduria Publica; Junta Central de Contadores', notes: 'Survey country: compensation-related expectations ahead of returns-only. Governance seats to verify.' },
  { name: 'Spain', code: 'ES', region: 'Europe', receptiveness: 3, key_bodies: 'CNMV; ICAC', notes: 'Survey country. EU endorsement applies.' },
  { name: 'South Africa', code: 'ZA', region: 'Africa', receptiveness: 4, key_bodies: 'JSE; Financial Reporting Standards Council; PAFA (ASAF, regional)', notes: 'Strong integrated reporting tradition (King IV). Check route via PAFA.' },
]) {
  const { owner, ...body } = j;
  J[j.code] = await call('POST', '/api/jurisdictions', { ...body, owner_id: owner ? tid(owner) : null });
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
if (!REFERENCE_ONLY) {
for (const [name, segment, owner, influence, stance, j, aum] of S) {
  const s = await call('POST', '/api/stakeholders', { name, segment, owner_id: tid(owner), influence, stance, jurisdiction_id: j ? J[j].id : null, aum_bn: aum ?? null, changed_by: team.lead.id });
  ids[name] = s;
  await call('POST', `/api/stakeholders/${s.id}/contacts`, { name: `Lead contact, ${name.replace(' (demo)', '')}`, role: 'Lead contact', email: `contact${s.id}@example.com`, decision_maker: true });
}
}

// ---------- investor networks (reference entries, real organisations, nothing logged) ----------
for (const name of [
  'UN DESA Global Investors for Sustainable Development (GISD) Alliance', 'Principles for Responsible Investment (PRI)',
  'Institutional Investors Group on Climate Change (IIGCC)', 'Asia Investor Group on Climate Change (AIGCC)', 'Ceres Investor Network',
  'International Corporate Governance Network (ICGN)', 'CFA Institute', 'Corporate Reporting Users\' Forum', 'UNEP Finance Initiative',
]) {
  ids[name] = await call('POST', '/api/stakeholders', { name, segment: 'investor_network', owner_id: tid('investor'), influence: 4, stance: 'neutral', notes: name.startsWith('UN DESA') ? 'Hosted by UN DESA, which sits on the campaign steering group. Our warm route in: ask UN DESA for introductions to member chief executives.' : 'Reference entry. Nothing logged yet. Route to institutional investors for the survey request.' });
}

// ---------- anchor long list (real asset owners, reference entries, not yet approached) ----------
for (const a of ANCHORS.list) {
  ids[a.name] = await call('POST', '/api/stakeholders', {
    ...anchorFields(a), name: a.name, owner_id: tid('investor'), stance: 'neutral',
    jurisdiction_id: a.jur ? J[a.jur].id : null,
  });
}
await loadNotionStakeholders();
await loadOutreach();

if (!REFERENCE_ONLY) {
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
await act('Northbridge Pension Fund (demo)', { action_type: 'survey_request', action_summary: 'Signed the request for the IFRS Foundation and IOSCO to survey primary users across all IOSCO members.', verified_by: team.proof.id });
await act('Evergreen Stewardship Partners (demo)', { action_type: 'public_statement', action_summary: 'Published portfolio returns after harm estimates.', verified_by: team.proof.id });
await act('Atlas Re (demo)', { action_type: 'public_statement', action_summary: 'Public statement on insurability and unpriced harm.', verified_by: team.proof.id });
await act('Endorsement board secretariat (demo)', { action_type: 'committee_raised', action_summary: 'Raised paragraph 1.3 at ASAF.', verified_by: team.investor.id });
await act('Centre for Accounting Futures (demo)', { action_type: 'publication', action_summary: 'Drafting paper published.', verified_by: team.policy.id });
await call('POST', `/api/stakeholders/${ids['Hearth Family Office (demo)'].id}/stage`, { to_stage: 'supportive' });
}

// ---------- legal route (reference data) ----------
// Two regulators per jurisdiction. Remit wording is quoted only where the statute is known;
// counsel confirms it. Owners are left blank: the legal work is run by its own team.
const LEGAL = [
  ['UK', 'market', 'Financial Conduct Authority', 'FSMA 2000 s1B: strategic objective of ensuring that the relevant markets function well; operational objectives include protecting and enhancing the integrity of the UK financial system.', 'https://www.legislation.gov.uk/ukpga/2000/8/section/1B'],
  ['UK', 'audit', 'Financial Reporting Council'],
  ['US', 'market', 'Securities and Exchange Commission', 'Securities Exchange Act 1934 s3(f) (15 U.S.C. 78c(f)): in rulemaking the Commission must consider, in addition to the protection of investors, whether the action will promote efficiency, competition and capital formation.', 'https://www.law.cornell.edu/uscode/text/15/78c'],
  ['US', 'audit', 'Public Company Accounting Oversight Board', 'Sarbanes-Oxley Act s101(a) (15 U.S.C. 7211): to protect the interests of investors and further the public interest in the preparation of informative, accurate and independent audit reports.', 'https://www.law.cornell.edu/uscode/text/15/7211'],
  ['EU', 'market', 'European Securities and Markets Authority', 'Regulation (EU) No 1095/2010 Art 1(5): protect the public interest by contributing to the stability and effectiveness of the financial system, including the integrity, transparency, efficiency and orderly functioning of financial markets.', 'https://eur-lex.europa.eu/eli/reg/2010/1095/oj'],
  ['EU', 'audit', 'Committee of European Auditing Oversight Bodies'],
  ['AU', 'market', 'Australian Securities and Investments Commission', 'ASIC Act 2001 s1(2)(a): maintain, facilitate and improve the performance of the financial system in the interests of commercial certainty, reducing business costs, and the efficiency and development of the economy.', 'https://www.legislation.gov.au/C2004A00819/latest'],
  ['AU', 'audit', 'Financial Reporting Council (Australia)'],
  ['JP', 'market', 'Financial Services Agency'], ['JP', 'audit', 'Certified Public Accountants and Auditing Oversight Board'],
  ['BR', 'market', 'Comissao de Valores Mobiliarios'], ['BR', 'audit', 'Conselho Federal de Contabilidade'],
  ['KR', 'market', 'Financial Services Commission'], ['KR', 'audit', 'Financial Supervisory Service'],
  ['CN', 'market', 'China Securities Regulatory Commission'], ['CN', 'audit', 'Ministry of Finance'],
  ['CA', 'market', 'Canadian Securities Administrators'], ['CA', 'audit', 'Canadian Public Accountability Board'],
  ['NZ', 'market', 'Financial Markets Authority'], ['NZ', 'audit', 'Financial Markets Authority (audit oversight)'],
  ['FR', 'market', 'Autorite des marches financiers'], ['FR', 'audit', 'Haute autorite de l\'audit'],
  ['DE', 'market', 'BaFin'], ['DE', 'audit', 'APAS (Auditor Oversight Body)'],
  ['IT', 'market', 'CONSOB'], ['IT', 'audit', 'CONSOB (audit oversight)'],
  ['SA', 'market', 'Capital Market Authority'], ['SA', 'audit', 'SOCPA'],
  ['ZA', 'market', 'Financial Sector Conduct Authority'], ['ZA', 'audit', 'Independent Regulatory Board for Auditors'],
  ['IN', 'market', 'Securities and Exchange Board of India'], ['IN', 'audit', 'National Financial Reporting Authority'],
  ['SG', 'market', 'Monetary Authority of Singapore'], ['SG', 'audit', 'Accounting and Corporate Regulatory Authority'],
  ['CO', 'market', 'Superintendencia Financiera de Colombia'], ['CO', 'audit', 'Junta Central de Contadores'],
  ['ES', 'market', 'CNMV'], ['ES', 'audit', 'ICAC'],
];
for (const [code, body_type, body_name, remit_text, remit_source_url] of LEGAL) {
  await call('POST', '/api/legal', {
    jurisdiction_id: J[code].id, body_type, body_name, remit_text, remit_source_url,
    status: remit_text ? 'remit_mapped' : 'not_started',
    next_step: remit_text ? 'Send remit wording to counsel for the opinion' : 'Find the statutory objective and its source',
  });
}

// ---------- milestones (the route) ----------
const M = [
  [1, 'Five businesses on record as proof points', 'proof', 'acted:proof', 5, '2027-03-31', 'proof', 'in_progress', 'Compensation paid, IAS 37 provision or note disclosure, each with a public source we can cite.'],
  [2, '25 institutional investors sign the survey request', 'investors', 'survey_signatories', 25, '2027-03-31', 'investor', 'in_progress', 'Asset owners first. The ask: the IFRS Foundation, with IOSCO, surveys primary users across every IOSCO member jurisdiction. Lands before the Request for Information is drafted.'],
  [3, '$2,000bn behind the survey request', 'investors', 'survey_aum', 2000, '2027-03-31', 'investor', 'in_progress', 'Signatory assets, published with the list.'],
  [4, 'Ten smaller portfolio investors asking their holdings', 'investors', 'acted:investors', 10, '2027-06-30', 'investor', 'in_progress', 'Portfolio companies asked to estimate returns after harm, results published.'],
  [5, 'Three insurers on record on insurability', 'insurers', 'acted:insurers', 3, '2027-06-30', 'investor', 'in_progress', 'Public statements linking unpriced harm to the protection gap.'],
  [6, 'Coalition submissions drafted for the 2027 consultation', 'coalition', 'acted:coalition', 15, '2027-03-31', 'community', 'in_progress', 'Civil society, human rights, academic and auditor submissions ready before the RfI opens.'],
  [7, 'Survey evidence put to the IFRS Foundation on paragraph 1.8', 'coalition', null, null, '2027-02-28', 'lead', 'in_progress', 'Global Investor Expectations Survey and the Trueblood origin sent to the Trustees and the IASB chair, with the signatory list. 70% of investors want harm information in the accounts.'],
  [8, 'Second wave: three more countries funded and fielded with Ipsos', 'coalition', null, null, '2027-09-30', 'investor', 'not_started', 'Run in parallel with the request, not after it. Country partners or funders pay per country; same method and questionnaire. New data strengthens the ask and proves the method travels.'],
  [9, 'Decision point: regulators commit, or we scale the survey ourselves', 'ifrs', null, null, '2027-12-31', 'lead', 'not_started', 'If neither the IFRS Foundation nor IOSCO has committed by the time consultation comments close, switch fully to self-funded expansion with Ipsos, country by country.'],
  [10, 'Final legal opinions on regulator remits in 20 jurisdictions', 'jurisdictions', 'legal_opinions', 20, '2027-06-30', 'policy', 'in_progress', 'Market regulators and audit regulators. Do they breach their own public interest remit by accepting accounts that leave out the cost of harm?'],
  [11, 'Three jurisdictions formally asking the IFRS Foundation', 'jurisdictions', 'jurisdictions_acted', 3, '2027-09-30', 'policy', 'in_progress', 'Priority: UK, EU, Japan, New Zealand. Through the Monitoring Board, ASAF or the endorsement body. First ask: back the survey.'],
  [12, 'Five regulators put on notice of the public interest breach', 'jurisdictions', 'legal_raised', 5, '2027-09-30', 'policy', 'not_started', 'Only where counsel concludes a breach is arguable. Timed so regulators can answer in their own consultation responses.'],
  [13, 'Raised in IOSCO Committee 1', 'iosco', 'acted:iosco', 1, '2027-09-30', 'policy', 'not_started', 'Via a member regulator: IOSCO to support a survey of users across its members. IOSCO\'s own objectives include efficient markets.'],
  [14, 'Raised at the Monitoring Board', 'iosco', null, null, '2027-12-31', 'policy', 'not_started', 'By a member authority, in the context of the agenda consultation.'],
  [15, 'Strong response to the joint IASB and ISSB agenda consultation', 'ifrs', null, null, '2027-10-31', 'lead', 'not_started', 'Request for Information expected by mid 2027 (planning date Q2 2027), 120 days for comment. Every submission makes the same first ask: survey the users.'],
  [16, 'IFRS Foundation commits to survey primary users across IOSCO members', 'ifrs', null, null, '2028-06-30', 'lead', 'not_started', 'Named in the consultation feedback statement or the new work plan. Built on our method; the Trueblood assumption tested at last.'],
  [17, 'Paragraph 1.3 project on the IASB work plan', 'ifrs', 'acted:ifrs', 1, '2028-12-31', 'lead', 'not_started', 'Follows the survey findings.'],
  [18, 'Discussion Paper or Exposure Draft published', 'ifrs', null, null, '2029-06-30', 'lead', 'not_started', 'At least 120 days for comment. Campaign responds in force.'],
  [19, 'Paragraph 1.3 amended, transition agreed', 'ifrs', null, null, '2030-12-31', 'lead', 'not_started', 'Supermajority vote. Transition plan for Standards that follow.'],
];
for (const [sequence, title, workstream, metric, target_value, target_date, owner, status, description] of M) {
  await call('POST', '/api/milestones', { sequence, title, workstream, metric, target_value, target_date, owner_id: tid(owner), status, description });
}

if (!REFERENCE_ONLY) {
await call('POST', '/api/tasks', { title: 'Draft model consultation response for coalition partners', assigned_to: team.community.id, due_date: dateIn(10) });
await call('POST', '/api/tasks', { title: 'Brief Treasury on endorsement test and paragraph 1.3', assigned_to: team.policy.id, due_date: dateIn(-4) });

for (const [k, wb, wl, d] of [['lead', 4, 4, 6], ['policy', 3, 5, 10], ['investor', 4, 3, 8], ['proof', 2, 4, 5], ['community', 5, 2, 30]]) {
  await call('POST', `/api/team/${team[k].id}/checkins`, {
    led_by: team.lead.id, checkin_date: dateIn(-d), wellbeing: wb, workload: wl,
    wins: 'Progress logged this fortnight.', blockers: wl >= 5 ? 'Too many jurisdictions for one person.' : null,
    support_needed: wb <= 2 ? 'Rebalance the proof point pipeline.' : null,
  });
}
}
await db.close();
console.log(REFERENCE_ONLY ? 'Reference data loaded.' : 'Starter data loaded, including (demo) records.');

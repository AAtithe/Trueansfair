// Builds src/outreach-data.js from the drafts in docs/drafts/.
// The drafts hold the reasoning and sender notes; the generated file holds the message text the CRM
// loads into Pending messages. Run after editing a draft: node scripts/build-outreach.js
// The seed refreshes messages nobody has edited or sent, so the change reaches the live database.
import { readFileSync, writeFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../docs/drafts/${f}`, import.meta.url), 'utf8');
const SIGN = 'With best wishes,\n\n[Your name]\nTrue and Fair campaign\n[Phone] | [Email]';

// Text from a heading to the next heading of the same or higher level.
function section(text, heading, level = 2) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.startsWith(heading));
  if (start < 0) throw new Error(`Heading not found: ${heading}`);
  const stop = new RegExp(`^#{1,${level}} `);
  let end = lines.findIndex((l, i) => i > start && stop.test(l));
  if (end < 0) end = lines.length;
  return lines.slice(start + 1, end).join('\n');
}

// Subject line and the body that follows it, up to attachments, sources, a rule or sender notes.
function email(sec) {
  const lines = sec.split('\n');
  const s = lines.findIndex((l) => l.startsWith('Subject: '));
  if (s < 0) throw new Error('No subject line');
  const out = [];
  for (const l of lines.slice(s + 1)) {
    if (/^(Attachments?:|Sources?:|---|Send it to )/.test(l)) break;
    out.push(l);
  }
  return { subject: lines[s].slice(9).trim(), body: out.join('\n').trim() };
}

const field = (sec, name) => {
  const m = sec.match(new RegExp(`^${name}: (.*)$`, 'm'));
  return m ? m[1].trim() : null;
};

const msgs = [];
const add = (m) => msgs.push({ channel: 'email', kind: 'note', ...m });

// ----- tier 1 and its introduction -----
const desa = read('un-desa-introduction-request.md');
add({ slug: 'un-desa-introductions', stakeholder: 'UN DESA Global Investors for Sustainable Development (GISD) Alliance', recipient: '[UN DESA steering group contact]',
  organisation: 'UN DESA (GISD Alliance)', kind: 'introduction', tier: 1, wave: 'Tier 1', send_from: '2026-12-07',
  source: 'docs/drafts/un-desa-introduction-request.md', ...email(section(desa, '## 1. Covering email')),
  notes: 'Attach the five forwardable notes (section 2) and the one-page request text (section 3) from the draft.' });

const tier1 = [
  ['allianz-thallinger', 'allianz-thallinger-note.md', '## 1. Email', 'Allianz', 'Gunther Thallinger', 'Allianz SE', '2026-12-07',
    'Send this week: he leaves the board on 31 December 2026. One follow-up on 15 December only.'],
  ['aviva-blanc', 'aviva-blanc-note.md', '## 1. Email', 'Aviva', 'Dame Amanda Blanc', 'Aviva plc', '2027-01-15',
    'Follow-up to the UN DESA introduction within 48 hours (version A), or direct from 15 January 2027 (version B). Check the BBC quote and the Aviva figure first.'],
  ['calpers-frost', 'calpers-frost-note.md', '## 1. Email', 'CalPERS', 'Marcie Frost', 'CalPERS', '2027-01-15',
    'Follow-up to the UN DESA introduction within 48 hours (version A), or direct from 15 January 2027 (version B).'],
  ['abp-van-wijnen', 'abp-notes.md', '## 1. Email to Harmen van Wijnen', 'ABP', 'Harmen van Wijnen', 'ABP', '2027-01-15',
    'Follow-up to the UN DESA introduction within 48 hours (version A), or direct from 15 January 2027 (version B). Handover to Herman Bril.'],
  ['abp-wuijster', 'abp-notes.md', '## 2. Email to Ronald Wuijster', 'ABP', 'Ronald Wuijster', 'Anthos Fund & Asset Management', '2026-12-07',
    'Advice note to the former APG chief executive. Do not ask Anthos to sign.'],
  ['ap4-ekvall', 'ap4-ekvall-note.md', '## 1. Email', 'AP4 (Fjarde AP-fonden)', 'Niklas Ekvall', 'AP4', '2027-01-15',
    'Follow-up to the UN DESA introduction within 48 hours (version A), or direct from 15 January 2027 (version B).'],
];
for (const [slug, file, heading, stakeholder, recipient, organisation, send_from, notes] of tier1) {
  add({ slug, stakeholder, recipient, organisation, tier: 1, wave: 'Tier 1', send_from, source: `docs/drafts/${file}`, notes,
    kind: slug === 'abp-wuijster' ? 'advice' : 'note', ...email(section(read(file), heading)) });
}

const fu = read('follow-ups.md');
add({ slug: 'allianz-kunzmann', stakeholder: 'Allianz', recipient: 'Tomas Kunzmann', organisation: 'Allianz SE', tier: 1, wave: 'Tier 1',
  send_from: '2027-01-12', source: 'docs/drafts/follow-ups.md', ...email(section(fu, '## Special case: Allianz')),
  notes: 'Only if Thallinger did not answer, or named nobody. If he named someone, write to that person instead. Copy Ludovic Subran only if no answer in 10 working days.' });

// ----- tier 2 -----
const t2 = read('tier2-notes.md');
for (const [slug, heading, stakeholder, recipient, organisation, channel] of [
  ['gpif-uchida', '## 1. GPIF', 'GPIF', 'UCHIDA Kazuto, President', 'GPIF', 'letter'],
  ['ap7-bergstrom', '## 2. AP7', 'AP7 (Sjunde AP-fonden)', 'Pål Bergström', 'AP7', 'email'],
  ['lacaisse-emond', '## 3. La Caisse', 'CDPQ (La Caisse)', 'Charles Emond', 'La Caisse', 'email'],
  ['aware-stewart', '## 4. Aware Super', 'Aware Super', 'Deanne Stewart', 'Aware Super', 'email'],
]) {
  add({ slug, stakeholder, recipient, organisation, channel, tier: 2, wave: 'Tier 2', send_from: '2027-01-19', source: 'docs/drafts/tier2-notes.md',
    notes: 'Fill or delete the signatories bracket before sending. Sender notes in the draft.', ...email(section(t2, heading)) });
}

// ----- tier 3: opening in the fund's own words, common core, fund close -----
const t3 = read('tier3-notes.md');
const core = section(t3, '## The common core').split('\n').filter((l) => l.startsWith('>')).map((l) => l.replace(/^> ?/, ''))
  .join('\n').split('\n\n').filter(Boolean);
if (core.length !== 3) throw new Error('Tier 3 core should have three paragraphs');
const ASK = 'Could we have 20 minutes with you, or with whoever you nominate, in February?';
const TIER3 = [
  [1, 'Railpen', 'Railpen', 'Andy Bord', 'Wave 1', '2027-02-01'],
  [2, 'USS', 'USS', 'Carol Young', 'Wave 1', '2027-02-01'],
  [3, 'Nest', 'Nest', 'Ian Cornelius', 'Wave 1', '2027-02-01'],
  [4, 'LGPS Central', 'LGPS Central', 'Richard Law-Deeks', 'Wave 1', '2027-02-01'],
  [5, 'Church of England Pensions Board', 'Church of England Pensions Board', 'John Ball', 'Wave 1', '2027-02-01'],
  [6, 'Border to Coast', 'Border to Coast Pensions Partnership', 'Rachel Elwell', 'Wave 1', '2027-02-01'],
  [7, 'CalSTRS', 'CalSTRS', 'Cassandra Lichnock', 'Wave 2', '2027-02-08'],
  [8, 'New York City Retirement Systems', 'New York City Retirement Systems', 'Mark D. Levine', 'Wave 2', '2027-02-08'],
  [9, 'New York State Common Retirement Fund', 'New York State Common Retirement Fund', 'Thomas P. DiNapoli', 'Wave 2', '2027-02-08'],
  [10, 'BCI', 'BCI', 'Gordon J. Fyfe', 'Wave 2', '2027-02-08'],
  [11, 'PFZW', 'PFZW', 'Cateautje Hijmans van den Bergh', 'Wave 2', '2027-02-08'],
  [12, 'Caisse des Depots and FRR', 'Caisse des Depots', 'Olivier Sichel', 'Wave 2', '2027-02-08'],
  [13, 'ERAFP', 'ERAFP', 'Regis Pelissier', 'Wave 2', '2027-02-08'],
  [14, 'Keva', 'Keva', 'Jaakko Kiander', 'Wave 2', '2027-02-08'],
  [15, 'NBIM', 'Norges Bank Investment Management', 'Nicolai Tangen', 'Wave 2', '2027-02-08'],
  [16, 'NZ Super Fund', 'NZ Superannuation Fund', 'Jo Townsend', 'Wave 3', '2027-02-15'],
  [17, 'Pension Fund Association (Japan)', 'Pension Fund Association (Japan)', 'SAMEJIMA Masahiro', 'Wave 3', '2027-02-15'],
  [18, 'National Pension Service (Korea)', 'National Pension Service (Korea)', 'Kim Sung-joo', 'Wave 3', '2027-02-15'],
  [19, 'GIC', 'GIC', 'Lim Chow Kiat', 'Wave 3', '2027-02-15'],
  [20, 'Previ', 'Previ', 'Marcio Chiumento', 'Wave 3', '2027-02-15'],
];
const LETTER = new Set(['Pension Fund Association (Japan)', 'National Pension Service (Korea)']);
for (const [n, label, stakeholder, person, wave, send_from] of TIER3) {
  const sec = section(t3, `### ${n}. ${label}:`, 3);
  const opening = field(sec, 'Opening'), country = field(sec, 'Country'), close = field(sec, 'Close'), route = field(sec, 'Route');
  if (!opening || !country || !close) throw new Error(`Tier 3 entry ${n} is missing a part`);
  const body = [`Dear ${person},`, opening, core[0], core[1].replace('[COUNTRY SENTENCE]', country), core[2], `${close} ${ASK}`, SIGN].join('\n\n');
  add({ slug: `t3-${stakeholder.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '')}`, stakeholder, recipient: person,
    organisation: label, channel: LETTER.has(stakeholder) ? 'letter' : 'email', tier: 3, wave: `Tier 3 ${wave.toLowerCase()}`, send_from,
    source: 'docs/drafts/tier3-notes.md', subject: field(sec, 'Subject'), body,
    notes: [route ? `Route: ${route}` : null, 'Salutation uses the full name: change it to the form the recipient uses.', 'Fill or delete the signatories bracket before sending.'].filter(Boolean).join(' ') });
}

// ----- follow-up lines for tiers 1 and 2 (follow-ups.md, "The new things") -----
const FU_KEYS = { Aviva: 'Aviva', CalPERS: 'CalPERS', ABP: 'ABP', AP4: 'AP4 (Fjarde AP-fonden)', GPIF: 'GPIF', AP7: 'AP7 (Sjunde AP-fonden)', 'La Caisse': 'CDPQ (La Caisse)', 'Aware Super': 'Aware Super' };
const newThings = section(fu, '## The new things');
const followUps = {};
for (const block of newThings.split('\n\n')) {
  const head = block.split('\n')[0];
  const key = Object.keys(FU_KEYS).find((k) => head.startsWith(`${k} (`));
  if (!key) continue;
  const lines = [...block.matchAll(/^\d\. "(.*)"$/gm)].map((m) => m[1].replace(/"/g, '\u0000').replace(/(^|[\s(])'/g, '$1"').replace(/'(?=[\s.,;:)]|$)/g, '"').replace(/\u0000/g, "'"));
  if (lines.length !== 2) throw new Error(`Follow-up lines for ${key}`);
  followUps[FU_KEYS[key]] = lines;
}
for (const m of msgs) if (followUps[m.stakeholder] && m.kind === 'note') m.follow_up = followUps[m.stakeholder];

// Cadence exceptions (follow-ups.md): formal institutions get 15 working days between contacts;
// GIC and NBIM get one follow-up only, then park.
const SLOW = new Set(['GPIF', 'Pension Fund Association (Japan)', 'National Pension Service (Korea)']);
const ONCE = new Set(['GIC', 'Norges Bank Investment Management']);
for (const m of msgs) {
  if (SLOW.has(m.stakeholder)) m.follow_up_days = 21;
  if (ONCE.has(m.stakeholder)) m.max_follow_ups = 1;
}

const slugs = new Set();
for (const m of msgs) { if (slugs.has(m.slug)) throw new Error(`Duplicate slug ${m.slug}`); slugs.add(m.slug); }

// --check compares instead of writing: the test suite uses it to catch a draft changed without a rebuild.
const target = new URL('../src/outreach-data.js', import.meta.url);
const out = `// Generated by scripts/build-outreach.js from docs/drafts/. Do not edit by hand.\nexport const OUTREACH = ${JSON.stringify(msgs, null, 2)};\n`;
if (process.argv.includes('--check')) {
  if (readFileSync(target, 'utf8') !== out) { console.error('src/outreach-data.js is out of date: run npm run build:outreach'); process.exit(1); }
  console.log(`${msgs.length} messages, src/outreach-data.js is up to date`);
} else {
  writeFileSync(target, out);
  console.log(`${msgs.length} messages written to src/outreach-data.js`);
}

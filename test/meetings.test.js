import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { openDb } from '../src/db.js';
import { createApi } from '../src/api.js';
import { makeHandler } from '../src/server.js';
import { checkRead, checkWrite } from '../src/assistant.js';
import { AuthError } from '../src/auth.js';
import { matcher, vttToText, actionsFromSummary, attendeeList, zoomClient, teamsClient, googleClient, oauthStart } from '../src/meetings.js';

let db, api, fund, client, contact;
const calls = [];
const summaries = [];
// Stand-in summariser: records what it was asked, answers with fixed notes.
const summariser = {
  configured: true,
  async summarise({ title, transcript }) {
    summaries.push({ title, transcript });
    return { summary: `Summary of ${title}`, action_items: ['Send the request (demo)'], attendees: ['Jane Fund (demo)'] };
  },
};

// Stand-in for the outside APIs: routes by URL, records every call.
let routes = [];
const res = (status, body, text) => ({ ok: status < 400, status, json: async () => body, text: async () => text ?? JSON.stringify(body) });
async function fakeFetch(url, opts = {}) {
  calls.push({ url: String(url), opts });
  for (const [re, fn] of routes) if (re.test(String(url))) return fn(String(url), opts);
  return res(404, { message: `no stand-in for ${url}` });
}

const call = (method, path, body, query = '', headers = {}) => api(method, path, new URLSearchParams(query), body, null, headers);
const ok = async (...a) => (await call(...a)).body;
const rejects = (p, re) => assert.rejects(p, (e) => { assert.match(e.message, re); return true; });

before(async () => {
  db = await openDb({ memory: true });
  api = createApi(db, { fetch: fakeFetch, summariser });
  await ok('POST', '/api/team', { name: 'Owner (demo)', email: 'owner@williamsstanley.example' });
  await ok('POST', '/api/team', { name: 'Checker (demo)', email: 'checker@williamsstanley.example' });
  fund = await ok('POST', '/api/stakeholders', { name: 'Northern Pension Fund (demo)', segment: 'investor_institutional', website: 'https://www.northernpension.example', owner_id: 1 });
  client = await ok('POST', '/api/stakeholders', { name: 'Harbour Insurance (demo)', segment: 'insurer' });
  contact = await ok('POST', `/api/stakeholders/${fund.id}/contacts`, { name: 'Jane Fund', email: 'jane@northernpension.example' });
  await ok('POST', `/api/stakeholders/${client.id}/contacts`, { name: 'Sam Harbour', email: 'sam@harbour.example' });
});

test('only campaign meetings match: contact, stakeholder domain, name in title, keyword; never team or free mail', async () => {
  const match = await matcher(db);
  assert.deepEqual(match({ title: 'Catch-up', attendees: attendeeList(['jane@northernpension.example']) }).links.map((l) => l.stakeholder_id), [fund.id]);
  assert.deepEqual(match({ title: 'Catch-up', attendees: attendeeList(['cio@invest.northernpension.example']) }).links.map((l) => l.stakeholder_id), [fund.id]);
  assert.deepEqual(match({ title: 'Call with Harbour Insurance', attendees: [] }).links.map((l) => l.stakeholder_id), [client.id]);
  assert.deepEqual(match({ title: 'Call', attendees: [{ name: 'Sam Harbour', email: null }] }).links.map((l) => l.stakeholder_id), [client.id]);
  const kw = match({ title: 'IOSCO briefing', attendees: [] });
  assert.equal(kw.campaign, true);
  assert.equal(kw.keyword, 'iosco');
  assert.equal(match({ title: 'Client year end: IFRS 16 and a true and fair view', attendees: attendeeList(['someone@gmail.com', 'checker@williamsstanley.example']) }).campaign, false);
});

test('helpers: WebVTT to speaker lines, action items from a summary, attendees from text', () => {
  assert.equal(vttToText('WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.000\n<v Jane Fund>Hello.</v>\n\n2\n00:00:02.000 --> 00:00:03.000\n<v Jane Fund>We will sign.</v>\n\n3\n00:00:03.000 --> 00:00:04.000\nTom: Thank you.'),
    'Jane Fund: Hello. We will sign.\nTom: Thank you.');
  assert.deepEqual(actionsFromSummary('## Discussion\n- a point\n### Next steps\n- Send the survey summary to Jane\n2. Book a call\n## Other\n- not this'), ['Send the survey summary to Jane', 'Book a call']);
  assert.deepEqual(attendeeList('Jane Fund <Jane@NorthernPension.example>, Bob'), [{ name: 'Jane Fund', email: 'jane@northernpension.example' }, { name: 'Bob', email: null }]);
});

test('Fireflies: key checked, campaign meetings kept and linked, client meetings never stored', async () => {
  routes = [[/fireflies/, (url, opts) => {
    const q = JSON.parse(opts.body).query;
    assert.equal(opts.headers.Authorization, 'Bearer ff-key');
    if (q.includes('user {')) return res(200, { data: { user: { email: 'owner@williamsstanley.example', name: 'Owner' } } });
    if (q.includes('transcripts(')) return res(200, { data: { transcripts: [
      { id: 'ff1', title: 'Northern Pension catch-up', date: Date.parse('2026-11-20T10:00:00Z'), duration: 32, organizer_email: 'owner@williamsstanley.example',
        meeting_attendees: [{ displayName: 'Jane Fund', email: 'jane@northernpension.example' }], summary: { overview: 'They like the request.', action_items: '**Owner**\n- Send the signed request\n- Book follow-up' }, transcript_url: 'https://app.fireflies.ai/view/ff1' },
      { id: 'ff2', title: 'Client year-end review', date: Date.parse('2026-11-21T10:00:00Z'), duration: 50, participants: ['fd@restaurant.example'], summary: { overview: 'Client numbers.' } },
    ] } });
    if (q.includes('transcript(id')) return res(200, { data: { transcript: { sentences: [{ speaker_name: 'Jane Fund', text: 'We are interested.' }] } } });
    return res(400, { errors: [{ message: 'bad query' }] });
  }]];
  await rejects(call('POST', '/api/meetings/link', { provider: 'fireflies', team_member_id: 1 }), /api_key is required/);
  const link = await ok('POST', '/api/meetings/link', { provider: 'fireflies', api_key: 'ff-key', team_member_id: 1 });
  assert.equal(link.account, 'owner@williamsstanley.example');
  assert.equal(link.secret, undefined);
  const r = await ok('POST', '/api/meetings/sync', { provider: 'fireflies', team_member_id: 1 });
  assert.deepEqual({ kept: r.kept, skipped: r.skipped, remaining: r.remaining }, { kept: 1, skipped: 1, remaining: 0 });
  const rows = await db.query("SELECT * FROM meetings WHERE source = 'fireflies'");
  assert.equal(rows.length, 1, 'the client meeting is never stored');
  assert.equal(rows[0].transcript, 'Jane Fund: We are interested.');
  assert.equal(rows[0].action_items, 'Owner: Send the signed request\nOwner: Book follow-up');
  assert.match(rows[0].matched_on, /contact jane@northernpension.example/);
  const list = await ok('GET', '/api/meetings', null, 'status=new');
  assert.deepEqual(list.find((m) => m.source === 'fireflies').stakeholders.map((s) => s.id), [fund.id]);
  assert.equal(JSON.stringify(await ok('GET', '/api/meetings/setup', null, 'team_member_id=1')).includes('ff-key'), false, 'keys never leave the server');
  // A second sync finds nothing new.
  const again = await ok('POST', '/api/meetings/sync', { provider: 'fireflies', team_member_id: 1 });
  assert.equal(again.kept, 0);
});

test('Granola: notes read one by one, transcript and next steps pulled in', async () => {
  routes = [[/public-api\.granola\.ai\/v1\/notes\?/, () => res(200, { notes: [{ id: 'not_a1', title: 'Strategy', updated_at: '2026-11-22T12:00:00Z' }], hasMore: false, cursor: null })],
    [/notes\/not_a1\?include=transcript/, () => res(200, { transcript: [{ speaker: { source: 'microphone', attribution: 'me' }, text: 'Thanks for joining.' }, { speaker: { name: 'Jane Fund' }, text: 'Happy to help.' }] })],
    [/notes\/not_a1$/, () => res(200, { id: 'not_a1', title: 'Strategy', created_at: '2026-11-22T11:00:00Z', web_url: 'https://notes.granola.ai/d/x',
      calendar_event: { scheduled_start_time: '2026-11-22T11:00:00Z', scheduled_end_time: '2026-11-22T11:30:00Z', invitees: [{ email: 'jane@northernpension.example' }] },
      attendees: [{ name: 'Owner', email: 'owner@williamsstanley.example' }], summary_markdown: '## Notes\nGood call.\n## Next steps\n- Send survey summary' })]];
  await ok('POST', '/api/meetings/link', { provider: 'granola', api_key: 'grn_test', team_member_id: 1 });
  const r = await ok('POST', '/api/meetings/sync', { provider: 'granola', team_member_id: 1 });
  assert.equal(r.kept, 1);
  const [m] = await db.query("SELECT * FROM meetings WHERE source = 'granola'");
  assert.equal(m.duration_min, 30);
  assert.equal(m.action_items, 'Send survey summary');
  assert.equal(m.transcript, 'Note taker: Thanks for joining.\nJane Fund: Happy to help.');
});

test('logging a meeting: engagement entry per stakeholder, stage moves, no double logging, links stay', async () => {
  const [m] = await db.query("SELECT id FROM meetings WHERE source = 'fireflies'");
  await rejects(call('POST', `/api/meetings/${m.id}/log`, { outcome: 'thrilled' }), /outcome must be one of/);
  const out = await ok('POST', `/api/meetings/${m.id}/log`, { outcome: 'interested', contacts: { [fund.id]: contact.id }, team_member_id: 1 });
  assert.equal(out.logged.length, 1);
  assert.equal(out.logged[0].stage_moved_to, 'engaged');
  assert.equal(out.meeting.status, 'reviewed');
  const [a] = await db.query('SELECT * FROM activities WHERE meeting_id = ?', [m.id]);
  assert.equal(a.channel, 'meeting');
  assert.equal(a.contact_id, contact.id);
  assert.equal(a.occurred_at.slice(0, 10), '2026-11-20');
  await rejects(call('POST', `/api/meetings/${m.id}/log`, { outcome: 'agreed' }), /Already logged/);
  await rejects(call('DELETE', `/api/meetings/${m.id}/stakeholders/${fund.id}`), /stays/);
  const s = await ok('GET', `/api/stakeholders/${fund.id}`);
  assert.equal(s.meetings.find((g) => g.id === m.id).logged, true);
  assert.equal(s.meetings.length, 2, 'the Granola meeting is linked too');
  assert.equal(s.activities.find((x) => x.meeting_id === m.id).channel, 'meeting');
});

test('action items become follow-ups linked back to the meeting', async () => {
  const [m] = await db.query("SELECT id FROM meetings WHERE source = 'fireflies'");
  await rejects(call('POST', `/api/meetings/${m.id}/tasks`, { items: [] }), /at least one/);
  const out = await ok('POST', `/api/meetings/${m.id}/tasks`, { items: [{ title: 'Send the signed request', due_date: '2026-12-11', assigned_to: 1, stakeholder_id: fund.id }], team_member_id: 1 });
  assert.equal(out.created, 1);
  assert.equal(out.meeting.tasks[0].meeting_id, m.id);
  assert.equal(out.meeting.tasks[0].stakeholder_id, fund.id);
});

test('pasted notes and the browser notetaker: always kept, transcript summarised, stakeholders linked', async () => {
  await rejects(call('POST', '/api/meetings', { title: 'Empty', team_member_id: 1 }), /notes or the transcript/);
  const m = await ok('POST', '/api/meetings', { source: 'notetaker', title: 'Lunch with an adviser', transcript: 'Adviser: send me the paper.', attendees: 'Adviser', stakeholder_ids: [client.id], team_member_id: 1 });
  assert.equal(m.source, 'notetaker');
  assert.equal(m.summary, 'Summary of Lunch with an adviser');
  assert.deepEqual(m.action_list, ['Send the request (demo)']);
  assert.deepEqual(m.stakeholders.map((s) => s.id), [client.id]);
  assert.equal(summaries.at(-1).transcript, 'Adviser: send me the paper.');
  const p = await ok('PATCH', `/api/meetings/${m.id}`, { status: 'ignored' });
  assert.equal(p.status, 'ignored');
  await rejects(call('PATCH', `/api/meetings/${m.id}`, { status: 'binned' }), /status must be one of/);
});

test('webhook: member key in the header, campaign meetings only, wrong key is not found', async () => {
  const { key } = await ok('POST', '/api/meetings/webhook-key', { team_member_id: 1 });
  assert.match(key, /^tfm_/);
  const stored = (await db.query("SELECT secret FROM meeting_links WHERE provider = 'webhook'"))[0].secret;
  assert.notEqual(stored, key, 'only a hash is stored');
  await rejects(call('POST', '/api/meetings/inbound', { title: 'x', summary: 'y' }, '', { authorization: 'Bearer tfm_wrong' }), /Not found/);
  const kept = await call('POST', '/api/meetings/inbound', { title: 'Otter: Northern Pension follow-up', date: '2026-11-25T09:00:00Z', summary: 'Agreed to sign.', action_items: ['Send the form'], attendees: ['Jane Fund <jane@northernpension.example>'] }, '', { authorization: `Bearer ${key}` });
  assert.equal(kept.status, 201);
  const dropped = await call('POST', '/api/meetings/inbound', { title: 'Payroll run', summary: 'Client payroll.' }, `key=${key}`);
  assert.equal(dropped.body.kept, false);
  assert.equal((await db.query("SELECT COUNT(*) AS n FROM meetings WHERE source = 'webhook'"))[0].n, 1);
});

test('the webhook works without sign-in when sign-in is on; the rest of the register does not', async () => {
  const auth = { enabled: true, verify: async () => { throw new AuthError('Sign in first'); }, proxy: async () => {} };
  const handler = makeHandler(db, { auth, fetch: fakeFetch });
  const { key } = await ok('POST', '/api/meetings/webhook-key', { team_member_id: 2 });
  const send = (path, body, headers = {}) => new Promise((resolve) => {
    const req = Readable.from([Buffer.from(JSON.stringify(body))]);
    Object.assign(req, { url: path, method: 'POST', headers });
    const out = { status: 0, body: '', headersSent: false, writeHead(s) { this.status = s; this.headersSent = true; }, write(c) { this.body += c; }, end(b) { if (b) this.body += b; resolve(this); } };
    handler(req, out);
  });
  assert.equal((await send('/api/meetings/inbound', { title: 'IOSCO roundtable', summary: 'Notes' }, { authorization: `Bearer ${key}` })).status, 201);
  assert.equal((await send('/api/meetings', { title: 'x', summary: 'y' })).status, 401);
});

test('Zoom: account token, recordings and AI Companion summary, participants, VTT transcript', async () => {
  routes = [
    [/zoom\.us\/oauth\/token/, (url, opts) => { assert.match(url, /account_id=acc1/); assert.match(opts.headers.Authorization, /^Basic /); return res(200, { access_token: 'z-token', expires_in: 3600 }); }],
    [/\/users\/.*\/recordings/, () => res(200, { meetings: [{ uuid: 'abc//def', topic: 'IOSCO staff call', start_time: '2026-11-26T15:00:00Z', duration: 40, share_url: 'https://zoom.us/rec/share/x',
      recording_files: [{ file_type: 'TRANSCRIPT', status: 'completed', download_url: 'https://zoom.us/rec/download/t1' }] }] })],
    [/meeting_summaries/, () => res(200, { summaries: [] })],
    [/\/meetings\/abc%252F%252Fdef\/meeting_summary/, () => res(200, { summary_content: '## Summary\nThey will consider it.\n## Next steps\n- Share the survey data', meeting_host_email: 'owner@williamsstanley.example' })],
    [/past_meetings\/abc%252F%252Fdef\/participants/, () => res(200, { participants: [{ name: 'Staff Member', user_email: '' }] })],
    [/rec\/download\/t1/, (url, opts) => { assert.equal(opts.headers.Authorization, 'Bearer z-token'); return res(200, null, 'WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.000\nStaff Member: We will look at it.'); }],
  ];
  const z = zoomClient({ app: { account_id: 'acc1', client_id: 'c', client_secret: 's' }, user: 'owner@williamsstanley.example', fetch: fakeFetch });
  const [item] = await z.list('2026-11-01T00:00:00Z');
  const m = await z.meeting(item);
  assert.equal(m.title, 'IOSCO staff call');
  assert.deepEqual(m.action_items, ['Share the survey data']);
  assert.equal(await z.transcript(item), 'Staff Member: We will look at it.');
});

test('Teams: app token, transcripts the member organised, meeting details, Copilot notes when there are any', async () => {
  const env = { MS_TENANT_ID: 't', MS_CLIENT_ID: 'c', MS_CLIENT_SECRET: 's' };
  routes = [
    [/login\.microsoftonline\.com/, () => res(200, { access_token: 'g-token', expires_in: 3600 })],
    [/\/users\/owner%40/, () => res(200, { id: 'u1' })],
    [/getAllTranscripts/, () => res(200, { value: [{ id: 'tr1', meetingId: 'mt1', createdDateTime: '2026-11-27T10:00:00Z' }] })],
    [/copilot\/users\/u1\/onlineMeetings\/mt1\/aiInsights\/ai1/, () => res(200, { meetingNotes: [{ title: 'Survey', text: 'Supportive', subpoints: [] }], actionItems: [{ title: 'Follow up', text: 'Send letter', ownerDisplayName: 'Owner' }] })],
    [/copilot\/users\/u1\/onlineMeetings\/mt1\/aiInsights$/, () => res(200, { value: [{ id: 'ai1' }] })],
    [/onlineMeetings\/mt1\/transcripts\/tr1\/content/, (url, opts) => { assert.equal(opts.headers.Accept, 'text/vtt'); return res(200, null, 'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\n<v Jane Fund>Yes.</v>'); }],
    [/onlineMeetings\/mt1$/, () => res(200, { subject: 'Northern Pension', startDateTime: '2026-11-27T09:00:00Z', endDateTime: '2026-11-27T09:45:00Z', participants: { organizer: { upn: 'owner@williamsstanley.example' }, attendees: [{ upn: 'jane@northernpension.example', identity: { user: { displayName: 'Jane Fund' } } }] } })],
  ];
  const t = teamsClient({ user: 'owner@williamsstanley.example', fetch: fakeFetch, env });
  const [item] = await t.list('2026-11-01T00:00:00Z');
  const m = await t.meeting(item);
  assert.equal(m.duration_min, 45);
  assert.equal(m.summary, 'Survey: Supportive');
  assert.deepEqual(m.action_items, ['Follow up (Owner): Send letter']);
  assert.equal(await t.transcript(item), 'Jane Fund: Yes.');
});

test('Google Meet: consent screen asks for offline Meet access; records, participants and transcript entries', async () => {
  const url = await oauthStart('google', { settings: async () => ({ google_client_id: 'gid', google_client_secret: 'gs' }) }, 'https://crm.example/api/meetings/callback', 'st');
  assert.match(url, /access_type=offline/);
  assert.match(url, /meetings\.space\.readonly/);
  routes = [
    [/oauth2\.googleapis\.com\/token/, (u, opts) => { assert.match(String(opts.body), /refresh_token=rt/); return res(200, { access_token: 'go', expires_in: 3600 }); }],
    [/conferenceRecords\?filter/, () => res(200, { conferenceRecords: [{ name: 'conferenceRecords/c1', startTime: '2026-11-28T14:00:00Z', endTime: '2026-11-28T14:20:00Z' }, { name: 'conferenceRecords/live', startTime: '2026-12-04T09:00:00Z' }] })],
    [/c1\/participants/, () => res(200, { participants: [{ name: 'conferenceRecords/c1/participants/p1', signedinUser: { displayName: 'Jane Fund' } }] })],
    [/c1\/smartNotes/, () => res(200, { smartNotes: [] })],
    [/c1\/transcripts\?/, () => res(200, { transcripts: [{ name: 'conferenceRecords/c1/transcripts/t1' }] })],
    [/t1\/entries/, () => res(200, { transcriptEntries: [{ participant: 'conferenceRecords/c1/participants/p1', text: 'Count us in.' }] })],
  ];
  const g = googleClient({ app: { client_id: 'gid', client_secret: 'gs' }, refreshToken: 'rt', fetch: fakeFetch });
  const items = await g.list('2026-11-01T00:00:00Z');
  assert.equal(items.length, 1, 'a call still in progress waits');
  const m = await g.meeting(items[0]);
  assert.equal(m.duration_min, 20);
  assert.deepEqual(m.attendees, [{ name: 'Jane Fund', email: null }]);
  assert.equal(await g.transcript(items[0]), 'Jane Fund: Count us in.');
  const match = await matcher(db);
  assert.equal(match({ title: m.title, attendees: attendeeList(m.attendees) }).links[0].stakeholder_id, fund.id, 'matched on the contact name, since Meet gives no emails');
});

test('notetaker bot: admin set-up, Zoom/Teams/Meet links only, transcript collected and summarised when the call ends', async () => {
  await rejects(call('POST', '/api/meetings/bots', { meeting_url: 'https://zoom.us/j/1', team_member_id: 1 }), /set up the notetaker bot/);
  await ok('POST', '/api/meetings/apps', { app: 'recall', recall_api_key: 'rk', recall_region: 'eu-central-1' });
  await rejects(call('POST', '/api/meetings/bots', { meeting_url: 'https://evil.example/j/1', team_member_id: 1 }), /Zoom, Microsoft Teams or Google Meet/);
  let state = 'in_call_recording';
  routes = [
    [/eu-central-1\.recall\.ai\/api\/v1\/bot\/$/, (u, opts) => {
      const b = JSON.parse(opts.body);
      assert.equal(opts.headers.Authorization, 'Token rk');
      assert.equal(b.bot_name, 'True and Fair notetaker');
      assert.ok(b.recording_config.transcript.provider.recallai_streaming);
      return res(201, { id: 'bot1', status_changes: [{ code: 'joining_call' }] });
    }],
    [/bot\/bot1\/$/, () => res(200, { id: 'bot1', status_changes: [{ code: state }], recordings: state === 'done' ? [{ started_at: '2026-12-01T10:00:00Z', completed_at: '2026-12-01T10:30:00Z',
      media_shortcuts: { transcript: { status: { code: 'done' }, data: { download_url: 'https://files.example/t.json' } }, participant_events: { data: { participants_download_url: 'https://files.example/p.json' } } } }] : [] })],
    [/files\.example\/t\.json/, () => res(200, [{ participant: { name: 'Jane Fund' }, words: [{ text: 'We' }, { text: 'agree.' }] }])],
    [/files\.example\/p\.json/, () => res(200, [{ name: 'Jane Fund', email: null }, { name: 'True and Fair notetaker' }])],
  ];
  const bot = await ok('POST', '/api/meetings/bots', { meeting_url: 'https://teams.microsoft.com/l/meetup-join/abc', title: 'Call with Northern Pension', team_member_id: 1 });
  assert.equal(bot.status, 'joining_call');
  let r = await ok('POST', `/api/meetings/bots/${bot.id}/refresh`);
  assert.equal(r.meeting_id, null);
  state = 'done';
  r = await ok('POST', `/api/meetings/bots/${bot.id}/refresh`);
  const m = await ok('GET', `/api/meetings/${r.meeting_id}`);
  assert.equal(m.source, 'bot');
  assert.equal(m.transcript, 'Jane Fund: We agree.');
  assert.equal(m.summary, 'Summary of Call with Northern Pension');
  assert.deepEqual(m.attendees.map((a) => a.name), ['Jane Fund']);
  assert.deepEqual(m.stakeholders.map((s) => s.id), [fund.id]);
});

test('cron needs its secret; deleting a logged meeting is refused', async () => {
  delete process.env.CRON_SECRET;
  await rejects(call('GET', '/api/meetings/cron', null, '', { authorization: 'Bearer x' }), /Not found/);
  const [m] = await db.query("SELECT id FROM meetings WHERE source = 'fireflies'");
  await rejects(call('DELETE', `/api/meetings/${m.id}`), /engagement log/);
});

test('assistant may read meetings and record from them, never the webhook, cron or tool links', () => {
  assert.ok(checkRead('/api/meetings?q=iosco'));
  assert.throws(() => checkRead('/api/meetings/cron'), /cannot read/);
  assert.ok(checkWrite('POST', '/api/meetings/3/log', { outcome: 'spoke' }));
  assert.ok(checkWrite('POST', '/api/meetings/3/tasks', { items: [] }));
  assert.throws(() => checkWrite('POST', '/api/meetings/link', {}), /cannot POST/);
  assert.throws(() => checkWrite('POST', '/api/meetings/webhook-key', {}), /cannot POST/);
  assert.throws(() => checkWrite('POST', '/api/meetings/bots', {}), /cannot POST/);
});

test('guests cannot open meetings, link tools or add notes', async () => {
  const guest = { id: 99, name: 'Guest (demo)', is_admin: 0, access_until: '2099-01-01 00:00:00' };
  for (const [method, path] of [['GET', '/api/meetings'], ['GET', '/api/meetings/1'], ['GET', '/api/meetings/setup'], ['POST', '/api/meetings/link'], ['POST', '/api/meetings']]) {
    await rejects(api(method, path, new URLSearchParams(), {}, guest), /Guests cannot open this/);
  }
});

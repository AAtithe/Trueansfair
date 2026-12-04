import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApi } from '../src/api.js';
import { createMailer, isAutoReply } from '../src/mail.js';

// A stand-in for Microsoft 365: records what would be sent, serves an inbox.
const fake = { enabled: true, webhookSecret: 'hook-secret', notifyUrl: 'https://app.example/api/mail/notify', sent: [], inboxes: {}, fail: null };
fake.senderAllowed = (a) => /@campaign\.example$/i.test(a ?? '');
fake.send = async (m) => {
  if (fake.fail) throw Object.assign(new Error(fake.fail), { status: 502 });
  fake.sent.push(m);
  return { id: `g${fake.sent.length}`, conversation_id: m.replyTo ? 'conv-1' : `conv-${fake.sent.length}`, internet_message_id: `<m${fake.sent.length}@x>` };
};
fake.inbox = async (box) => fake.inboxes[box] ?? [];
fake.subscribe = async () => ({ id: 'sub-1', expirationDateTime: '2030-01-01T00:00:00Z' });

let api, db, alex, other, fund;
const call = async (method, path, body, query = '', headers = {}) => api(method, path, new URLSearchParams(query), body, null, headers);
const ok = async (...a) => (await call(...a)).body;
const rejects = (p, re) => assert.rejects(p, (e) => { assert.match(e.message, re); return true; });
const ready = async (extra = {}) => {
  const m = await ok('POST', '/api/outreach', { stakeholder_id: fund.id, recipient: 'Chief executive', organisation: 'Mail fund', kind: 'note', subject: 'A request', body: 'Dear Ms Smith, please sign.', to_email: 'ceo@fund.example', ...extra });
  return ok('PATCH', `/api/outreach/${m.id}`, { status: 'ready' });
};

before(async () => {
  db = await openDb({ memory: true });
  api = createApi(db, { mailer: fake });
  alex = await ok('POST', '/api/team', { name: 'Alex', email: 'alex@campaign.example' });
  other = await ok('POST', '/api/team', { name: 'Outsider', email: 'someone@gmail.example' });
  fund = await ok('POST', '/api/stakeholders', { name: 'Mail fund', segment: 'investor_institutional', owner_id: alex.id });
});

test('send from the app: needs ready, an address, a campaign mailbox and any attachment it mentions', async () => {
  const draft = await ok('POST', '/api/outreach', { stakeholder_id: fund.id, recipient: 'CEO', subject: 'Hi', body: 'Text', kind: 'note' });
  await rejects(call('POST', `/api/outreach/${draft.id}/send-now`, { team_member_id: alex.id }), /Mark the message ready/);
  await ok('PATCH', `/api/outreach/${draft.id}`, { status: 'ready' });
  await rejects(call('POST', `/api/outreach/${draft.id}/send-now`, { team_member_id: alex.id }), /email address/);
  await rejects(call('PATCH', `/api/outreach/${draft.id}`, { to_email: 'not an address' }), /not valid/);

  const m = await ready({ body: 'Dear Ms Smith, I attach the request.' });
  await rejects(call('POST', `/api/outreach/${m.id}/send-now`, { team_member_id: other.id }), /not a campaign mailbox/);
  await rejects(call('POST', `/api/outreach/${m.id}/send-now`, { team_member_id: alex.id }), /attached/);
  const doc = await ok('POST', '/api/documents', { name: 'Request.pdf', content_type: 'application/pdf', data_b64: Buffer.from('%PDF-1.4 test').toString('base64') });
  await ok('PATCH', `/api/outreach/${m.id}`, { attachment_ids: [doc.id] });
  const r = await ok('POST', `/api/outreach/${m.id}/send-now`, { team_member_id: alex.id });
  const out = fake.sent.at(-1);
  assert.equal(out.mailbox, 'alex@campaign.example');
  assert.deepEqual(out.to, ['ceo@fund.example']);
  assert.equal(out.attachments[0].name, 'Request.pdf');
  assert.equal(r.message.status, 'sent');
  assert.equal(r.message.sent_via, 'app');
  assert.ok(r.message.conversation_id);
  assert.equal(r.follow_up.to_email, 'ceo@fund.example');
  assert.deepEqual(JSON.parse(r.follow_up.attachment_ids), [doc.id]);
  await rejects(call('DELETE', `/api/documents/${doc.id}`), /unsent messages use this file/);
  await rejects(call('POST', `/api/outreach/${m.id}/send-now`, { team_member_id: alex.id }), /already marked sent/);

  // The follow-up goes on the same thread, as a reply from the same mailbox.
  const fu = r.follow_up;
  await ok('PATCH', `/api/outreach/${fu.id}`, { body: 'Dear Chief executive, a new line. I have attached it again.', status: 'ready' });
  await ok('POST', `/api/outreach/${fu.id}/send-now`, { team_member_id: alex.id });
  assert.equal(fake.sent.at(-1).replyTo, r.message.graph_id);
});

test('a failed send leaves the message ready with the reason, and nothing logged', async () => {
  const m = await ready();
  fake.fail = 'Mailbox not allowed';
  await rejects(call('POST', `/api/outreach/${m.id}/send-now`, { team_member_id: alex.id }), /Not sent. Mailbox not allowed/);
  fake.fail = null;
  const after = await ok('GET', `/api/outreach/${m.id}`);
  assert.equal(after.status, 'ready');
  assert.match(after.send_error, /Mailbox not allowed/);
  assert.equal(after.activity_id, null);
});

test('replies: campaign mail is picked up, stops the follow-ups, and can be answered from the app', async () => {
  const s = await ok('POST', '/api/stakeholders', { name: 'Reply fund', segment: 'investor_institutional' });
  const m = await ok('POST', '/api/outreach', { stakeholder_id: s.id, recipient: 'CEO', subject: 'Ask', body: 'Text', kind: 'note', to_email: 'boss@reply.example' });
  await ok('PATCH', `/api/outreach/${m.id}`, { status: 'ready' });
  const sent = await ok('POST', `/api/outreach/${m.id}/send-now`, { team_member_id: alex.id });
  const conv = sent.message.conversation_id;
  fake.inboxes['alex@campaign.example'] = [
    { id: 'in-1', conversation_id: conv, from_email: 'boss@reply.example', from_name: 'The Boss', subject: 'Re: Ask', body: 'Happy to talk.', received_at: '2026-12-04T10:00:00Z', auto_reply: false },
    { id: 'in-2', conversation_id: conv, from_email: 'boss@reply.example', from_name: 'The Boss', subject: 'Automatic reply: Ask', body: 'Away.', received_at: '2026-12-04T09:00:00Z', auto_reply: true },
    { id: 'in-3', conversation_id: 'private', from_email: 'friend@elsewhere.example', subject: 'Dinner', body: 'Private', received_at: '2026-12-04T11:00:00Z', auto_reply: false },
  ];
  const r = await ok('POST', '/api/inbox/check');
  const mine = r.results.find((x) => x.mailbox === 'alex@campaign.example');
  assert.deepEqual([mine.replies, mine.auto_replies], [1, 1]);
  await ok('POST', '/api/inbox/check'); // second check stores nothing twice
  const inbox = await ok('GET', '/api/inbox', null, 'show=all');
  assert.equal(inbox.rows.filter((x) => x.graph_id.startsWith('in-')).length, 2);
  assert.ok(!inbox.rows.some((x) => x.from_email === 'friend@elsewhere.example'), 'private mail is never stored');
  assert.equal((await ok('GET', `/api/outreach/${sent.follow_up.id}`)).status, 'cancelled');

  const reply = inbox.rows.find((x) => x.graph_id === 'in-1');
  const rev = await ok('POST', `/api/inbox/${reply.id}/review`, { outcome: 'interested', team_member_id: alex.id });
  assert.equal(rev.stage_moved_to, 'engaged');

  const draft = await ok('POST', `/api/inbox/${reply.id}/reply`);
  assert.equal(draft.to_email, 'boss@reply.example');
  assert.match(draft.subject, /^Re: Ask/);
  await ok('PATCH', `/api/outreach/${draft.id}`, { body: 'Dear Boss, Tuesday at ten? With best wishes, Alex', status: 'ready' });
  const back = await ok('POST', `/api/outreach/${draft.id}/send-now`, { team_member_id: alex.id });
  assert.equal(fake.sent.at(-1).replyTo, 'in-1');
  assert.equal(back.follow_up, null);
});

test('mail service endpoints check their secrets', async () => {
  const v = await call('POST', '/api/mail/notify', {}, 'validationToken=abc123');
  assert.equal(v.raw, 'abc123');
  const n = await call('POST', '/api/mail/notify', { value: [{ clientState: 'wrong', subscriptionId: 'sub-1' }] });
  assert.equal(n.status, 202);
  await rejects(call('GET', '/api/mail/cron', null, '', { authorization: 'Bearer guess' }), /Not found/);
  process.env.CRON_SECRET = 'cron-secret';
  const c = await ok('GET', '/api/mail/cron', null, '', { authorization: 'Bearer cron-secret' });
  assert.ok(c.results.length >= 1);
  delete process.env.CRON_SECRET;
});

test('Graph client: builds the draft, attaches, sends; replies on the thread; reads the inbox', async () => {
  const calls = [];
  const fetchFn = async (url, opts = {}) => {
    calls.push({ url: String(url), method: opts.method, body: opts.body && typeof opts.body === 'string' ? JSON.parse(opts.body) : null, prefer: opts.headers?.Prefer });
    const json = (status, data) => ({ ok: status < 300, status, json: async () => data });
    if (String(url).includes('oauth2')) return json(200, { access_token: 't', expires_in: 3600 });
    if (String(url).endsWith('/send')) return json(202, null);
    if (String(url).includes('/attachments')) return json(201, {});
    if (String(url).includes('createReply')) return json(201, { id: 'reply-draft', conversationId: 'c1' });
    if (String(url).includes('/mailFolders/inbox/messages')) return json(200, { value: [{ id: 'x', conversationId: 'c1', from: { emailAddress: { address: 'a@b.example', name: 'A' } }, subject: 'Automatic reply: hi', body: { content: 'away' }, receivedDateTime: '2026-12-04T10:00:00Z', internetMessageHeaders: [] }] });
    return json(201, { id: 'draft-1', conversationId: 'c1', internetMessageId: '<1@x>' });
  };
  const m = createMailer({ tenant: 't', clientId: 'c', secret: 's', senderDomain: 'campaign.example', fetchFn });
  assert.ok(m.senderAllowed('Alex@Campaign.example'));
  assert.ok(!m.senderAllowed('alex@campaign.example.evil'));
  const r = await m.send({ mailbox: 'alex@campaign.example', to: ['x@y.example'], subject: 'S', body: 'B', attachments: [{ name: 'a.pdf', content_type: 'application/pdf', data_b64: 'QQ==' }] });
  assert.equal(r.id, 'draft-1');
  assert.deepEqual(calls.slice(1).map((c) => c.url.replace('https://graph.microsoft.com/v1.0', '')), [
    '/users/alex%40campaign.example/messages', '/users/alex%40campaign.example/messages/draft-1/attachments', '/users/alex%40campaign.example/messages/draft-1/send']);
  assert.match(calls[1].prefer, /ImmutableId/);
  calls.length = 0;
  await m.send({ mailbox: 'alex@campaign.example', to: ['x@y.example'], subject: 'Re: S', body: 'B2', replyTo: 'orig' });
  assert.match(calls[0].url, /messages\/orig\/createReply$/);
  assert.equal(calls[0].body.comment, 'B2');
  const inbox = await m.inbox('alex@campaign.example', '2026-12-01T00:00:00Z');
  assert.equal(inbox[0].auto_reply, true);
  assert.ok(!createMailer({ tenant: '', clientId: '', secret: '' }).enabled);
});

test('automatic replies are recognised', () => {
  assert.ok(isAutoReply({ 'auto-submitted': 'auto-replied' }, 'Re: Ask'));
  assert.ok(isAutoReply({}, 'Out of Office: back Monday'));
  assert.ok(!isAutoReply({ 'auto-submitted': 'no' }, 'Re: Ask'));
  assert.ok(!isAutoReply({}, 'Re: Ask'));
});

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { openDb } from '../src/db.js';
import { makeHandler } from '../src/server.js';
import { createAssistant, validateMessages, systemBlocks, checkRead, checkWrite, MODEL } from '../src/assistant.js';
import { notionClient, toBlocks, blockText, cleanId } from '../src/notion.js';
import { createApi } from '../src/api.js';

delete process.env.ANTHROPIC_API_KEY;
let db;
const off = { enabled: false };

before(async () => {
  db = await openDb({ memory: true });
  await db.query("INSERT INTO team_members (name, email) VALUES ('Owner (demo)', 'o@example.com')");
  await db.query("INSERT INTO stakeholders (name, segment, owner_id, influence) VALUES ('Fund (demo)', 'investor_institutional', 1, 5)");
  await db.query("INSERT INTO tasks (stakeholder_id, assigned_to, title, due_date) VALUES (1, 1, 'Chase the fund (demo)', '2026-12-10')");
});

// A fake Anthropic client that plays back a script of responses, one per request.
// Each response: { text, blocks, stop_reason }.
function fakeClient(script) {
  const seen = [];
  return {
    seen,
    beta: { messages: { stream(params) {
      seen.push(structuredClone(params));
      const r = script[Math.min(seen.length - 1, script.length - 1)];
      const handlers = { text: [], contentBlock: [] };
      return {
        on(ev, fn) { handlers[ev]?.push(fn); return this; },
        async finalMessage() {
          const content = [];
          if (r.text) { for (const h of handlers.text) h(r.text); content.push({ type: 'text', text: r.text }); }
          for (const b of r.blocks ?? []) { for (const h of handlers.contentBlock) h(b); content.push(b); }
          return { content, stop_reason: r.stop_reason ?? 'end_turn' };
        },
      };
    } } },
  };
}

function post(handler, path, body) {
  return new Promise((resolve) => {
    const req = Readable.from([Buffer.from(JSON.stringify(body))]);
    Object.assign(req, { url: path, method: 'POST', headers: {} });
    const res = { status: 0, headers: {}, body: '', headersSent: false,
      writeHead(s, h) { this.status = s; this.headers = h; this.headersSent = true; },
      write(c) { this.body += c; },
      end(b) { if (b) this.body += b; resolve(this); } };
    handler(req, res);
  });
}

const ask = (content, mode) => ({ mode, messages: [{ role: 'user', content }] });
const handlerWith = (client, fetch) => makeHandler(db, { auth: off, fetch, assistant: createAssistant({ client, fetch }) });
const toolUse = (id, name, input) => ({ type: 'tool_use', id, name, input });

test('assistant validates the conversation', () => {
  assert.throws(() => validateMessages({}), /non-empty/);
  assert.throws(() => validateMessages({ messages: [{ role: 'assistant', content: 'x' }] }), /alternate/);
  assert.throws(() => validateMessages({ messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }] }), /end with a user/);
  assert.throws(() => validateMessages(ask('x'.repeat(8001))), /limited/);
  assert.throws(() => validateMessages(ask('   ')), /needs text/);
  assert.equal(validateMessages(ask('Hello')).length, 1);
});

test('assistant refuses cleanly when no API key is set', async () => {
  const handler = makeHandler(db, { auth: off, assistant: createAssistant() });
  const res = await post(handler, '/api/assistant', ask('Hello'));
  assert.equal(res.status, 503);
  assert.match(JSON.parse(res.body).error, /ANTHROPIC_API_KEY/);
});

test('assistant streams a reply grounded in the knowledge base and live CRM', async () => {
  const client = fakeClient([{ text: 'Answer here.' }]);
  const res = await post(handlerWith(client), '/api/assistant', ask('Who is due a follow-up?'));
  assert.equal(res.status, 200);
  assert.match(res.headers['Content-Type'], /text\/plain/);
  assert.equal(res.body, 'Answer here.');
  const p = client.seen[0];
  assert.equal(p.model, MODEL);
  assert.equal(p.fallbacks, 'default');
  assert.equal(p.output_config.effort, 'medium');
  assert.ok(p.system.at(-1).cache_control, 'knowledge base is cached');
  assert.match(p.system.at(-1).text, /paragraph 1\.3/);
  const names = p.tools.map((t) => t.name);
  assert.ok(names.includes('web_search') && names.includes('crm_write'));
  assert.ok(names.includes('notion_library_search'), 'the library is always searchable');
  assert.ok(!names.includes('notion_create_page'), 'live Notion tools only for a member who has linked Notion');
  const last = p.messages.at(-1).content;
  assert.match(last[0].text, /Fund \(demo\)/);
  assert.match(last[0].text, /Chase the fund \(demo\)/);
  assert.doesNotMatch(last[0].text, /o@example\.com/, 'team emails stay out');
  assert.equal(last.at(-1).text, 'Who is due a follow-up?');
});

test('research mode thinks harder and gets research instructions', async () => {
  const client = fakeClient([{ text: 'Findings.' }]);
  await post(handlerWith(client), '/api/assistant', ask('Research the IASB', 'research'));
  const p = client.seen[0];
  assert.equal(p.output_config.effort, 'high');
  assert.ok(p.messages.at(-1).content.some((b) => /Research mode/.test(b.text)));
});

test('assistant reads and writes the CRM through the API, in a tool loop', async () => {
  const client = fakeClient([
    { blocks: [toolUse('t1', 'crm_read', { path: '/api/stakeholders?q=Fund' })], stop_reason: 'tool_use' },
    { blocks: [toolUse('t2', 'crm_write', { method: 'POST', path: '/api/tasks', body: { title: 'Send survey report (demo)', stakeholder_id: 1, due_date: '2026-12-18' } })], stop_reason: 'tool_use' },
    { text: 'Done. Follow-up set for 18 December.' },
  ]);
  const res = await post(handlerWith(client), '/api/assistant', ask('Set a follow-up for the fund'));
  assert.match(res.body, /\[Reading CRM \/api\/stakeholders\?q=Fund\]/);
  assert.match(res.body, /\[Writing to CRM: POST \/api\/tasks\]/);
  assert.match(res.body, /Done\./);
  const read = client.seen[1].messages.at(-1).content[0];
  assert.equal(read.tool_use_id, 't1');
  assert.match(read.content, /Fund \(demo\)/);
  assert.equal(client.seen[2].messages.at(-1).content[0].is_error, undefined);
  const [task] = await db.query("SELECT * FROM tasks WHERE title = 'Send survey report (demo)'");
  assert.equal(task.due_date, '2026-12-18');
});

test('assistant cannot delete, verify acted, send, or touch the team; errors go back to the model', async () => {
  assert.throws(() => checkWrite('DELETE', '/api/stakeholders/1', {}), /cannot DELETE/);
  assert.throws(() => checkWrite('POST', '/api/team', {}), /cannot POST/);
  assert.throws(() => checkWrite('POST', '/api/outreach/1/send', {}), /cannot POST/);
  assert.throws(() => checkWrite('POST', '/api/stakeholders/1/stage', { to_stage: 'acted' }), /checked by a person/);
  assert.throws(() => checkWrite('PATCH', '/api/outreach/1', { status: 'sent' }), /Only a person/);
  assert.throws(() => checkWrite('PATCH', '/api/legal/1', {}), /cannot PATCH/);
  assert.throws(() => checkWrite('POST', '/api/outreach/1/send-now', {}), /cannot POST/);
  assert.throws(() => checkWrite('POST', '/api/inbox/1/reply', {}), /cannot POST/);
  assert.throws(() => checkRead('/api/mail/cron'), /cannot read/);
  assert.throws(() => checkRead('/api/team/1'), /cannot read/);
  assert.throws(() => checkRead('/api/export/stakeholders.csv'), /cannot read/);
  assert.equal(checkRead('/api/tasks?open=1').searchParams.get('open'), '1');

  const client = fakeClient([
    { blocks: [toolUse('t1', 'crm_write', { method: 'POST', path: '/api/stakeholders/1/stage', body: { to_stage: 'acted' } }), toolUse('t2', 'crm_write', { method: 'POST', path: '/api/tasks', body: {} })], stop_reason: 'tool_use' },
    { text: 'I cannot do that.' },
  ]);
  const res = await post(handlerWith(client), '/api/assistant', ask('Mark the fund as acted'));
  assert.match(res.body, /Not done: Moving a stakeholder to acted/);
  const results = client.seen[1].messages.at(-1).content;
  assert.equal(results.length, 2, 'all results in one message');
  assert.ok(results.every((r) => r.is_error));
  assert.match(results[1].content, /title/i, 'API validation reaches the model');
  assert.equal((await db.query("SELECT stage FROM stakeholders WHERE id = 1"))[0].stage, 'identified');
});

test('assistant flags a refusal and stops at the step limit', async () => {
  let res = await post(handlerWith(fakeClient([{ stop_reason: 'refusal' }])), '/api/assistant', ask('x'));
  assert.match(res.body, /declined/);
  res = await post(handlerWith(fakeClient([{ blocks: [toolUse('t', 'crm_read', { path: '/api/meta' })], stop_reason: 'tool_use' }])), '/api/assistant', ask('loop'));
  assert.match(res.body, /step limit/);
});

test('system prompt carries the house style and is stable between calls', () => {
  assert.match(systemBlocks()[0].text, /No em dashes/);
  assert.deepEqual(systemBlocks(), systemBlocks());
});

test('assistant context is rebuilt from docs/context', () => {
  assert.match(execFileSync(process.execPath, ['scripts/build-assistant.js', '--check'], { encoding: 'utf8' }), /up to date/);
});

// ----- Notion connector -----
const PAGE = '1234567890abcdef1234567890abcdef';
const PAGE2 = 'abcdefabcdefabcdefabcdefabcdef12';
// A stand-in for api.notion.com. Records every call.
function fakeNotion({ pages = [[PAGE, 'Campaign notes', '2026-12-01T10:00:00.000Z'], [PAGE2, 'AP4 call notes', '2026-12-02T10:00:00.000Z']], expired = false } = {}) {
  const calls = [];
  let tokenNow = 'good';
  const fetch = async (url, opts) => {
    const path = url.replace('https://api.notion.com/v1', '');
    const body = opts.body ? JSON.parse(opts.body) : undefined;
    calls.push({ method: opts.method, path, body, auth: opts.headers.Authorization, version: opts.headers['Notion-Version'] });
    const json = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
    if (path === '/oauth/token') {
      if (body.grant_type === 'authorization_code' && body.code === 'c0de') return json({ access_token: 'oauth-access', refresh_token: 'oauth-refresh', workspace_name: 'WS workspace', workspace_id: 'w1', bot_id: 'b1' });
      if (body.grant_type === 'refresh_token') { tokenNow = 'fresh'; return json({ access_token: 'fresh', refresh_token: 'refresh-2' }); }
      return json({ error: 'invalid_grant' }, 400);
    }
    const bearer = opts.headers.Authorization.replace('Bearer ', '');
    if (bearer === 'bad' || (expired && bearer !== tokenNow && bearer !== 'fresh')) return json({ message: 'API token is invalid.' }, 401);
    if (path === '/users/me') return json({ id: 'bot-1', bot: { workspace_name: 'Pasted workspace' } });
    if (path === '/search') {
      const results = pages.map(([id, title, edited]) => ({ object: 'page', id, url: `https://notion.so/${id}`, last_edited_time: edited, properties: { Name: { type: 'title', title: [{ plain_text: title }] }, Status: { type: 'status', status: { name: 'Active' } } } }));
      return json({ results, has_more: false });
    }
    const pageMatch = path.match(/^\/pages\/(\w+)$/);
    if (pageMatch && pages.some(([id]) => id === pageMatch[1])) return json({ id: pageMatch[1], url: 'https://notion.so/p', properties: { title: { type: 'title', title: [{ plain_text: 'Campaign notes' }] } } });
    const kids = path.match(/^\/blocks\/(\w+)\/children/);
    if (kids && opts.method === 'GET' && pages.some(([id]) => id === kids[1])) return json({ has_more: false, results: [
      { type: 'heading_2', heading_2: { rich_text: [{ plain_text: 'Plan' }] } },
      { type: 'bulleted_list_item', bulleted_list_item: { rich_text: [{ plain_text: `Call AP4 about ${kids[1].slice(0, 4)}` }] } },
    ] });
    if (path === '/pages' && opts.method === 'POST') return json({ id: 'new-page', url: 'https://notion.so/new' });
    if (kids && opts.method === 'PATCH') return json({ results: [] });
    return json({ message: 'Could not find page' }, 404);
  };
  return { calls, fetch };
}

test('Notion: text becomes blocks and blocks become text', () => {
  const b = toBlocks('# Title\n\n- one\n1. two\n> quote\nplain\n' + 'x'.repeat(4000));
  assert.deepEqual(b.map((x) => x.type), ['heading_1', 'bulleted_list_item', 'numbered_list_item', 'quote', 'paragraph', 'paragraph']);
  assert.equal(b[5].paragraph.rich_text.length, 3, 'long text is split under the 2,000 character limit');
  assert.equal(blockText({ type: 'to_do', to_do: { checked: true, rich_text: [{ plain_text: 'Done' }] } }), '[x] Done');
  assert.equal(cleanId(`https://www.notion.so/Notes-${PAGE}?pvs=4`), PAGE);
  assert.throws(() => cleanId('nope'), /Notion page id/);
});

test('Notion client: search, read, create, append; refreshes an expired OAuth token', async () => {
  const { calls, fetch } = fakeNotion();
  const c = notionClient({ token: 'good', defaultParent: PAGE, fetch });
  assert.equal((await c.search('campaign'))[0].title, 'Campaign notes');
  assert.equal(calls[0].auth, 'Bearer good');
  assert.ok(calls[0].version);
  assert.equal((await c.read(PAGE)).text, 'Status: Active\n## Plan\n- Call AP4 about 1234'.replace('Status: Active\n', ''));
  assert.equal((await c.create('Research', '# Findings\n- one')).url, 'https://notion.so/new');
  assert.equal(calls.find((x) => x.path === '/pages').body.parent.page_id.replace(/-/g, ''), PAGE);
  assert.equal(await c.append(PAGE, Array.from({ length: 150 }, (_, i) => `line ${i}`).join('\n')), 150);
  assert.equal(calls.filter((x) => x.method === 'PATCH').length, 2, 'appends in batches of 100');
  await assert.rejects(c.read('ffffffffffffffffffffffffffffffff'), /Share the page with the integration/);

  const stale = fakeNotion({ expired: true });
  const saved = [];
  const o = notionClient({ token: 'old', refreshToken: 'r1', oauthApp: { client_id: 'id', client_secret: 'sec' }, onRefresh: (t) => saved.push(t), fetch: stale.fetch });
  assert.equal((await o.search('x')).length, 2);
  assert.deepEqual(saved, [{ access_token: 'fresh', refresh_token: 'refresh-2' }]);
  assert.match(stale.calls.find((x) => x.path === '/oauth/token').auth, /^Basic /);
  await assert.rejects(notionClient({ token: 'bad', fetch }).search('x'), /Link Notion again/);
});

test('members link Notion with a secret, sync it into the library, and unlink', async () => {
  const { fetch } = fakeNotion();
  const api = createApi(db, { fetch });
  const ok = async (m, path, body) => (await api(m, path.split('?')[0], new URLSearchParams(path.split('?')[1] ?? ''), body, null)).body;
  await assert.rejects(api('POST', '/api/notion/token', new URLSearchParams(), { token: 'bad', team_member_id: 1 }), /did not accept/);
  await assert.rejects(api('POST', '/api/notion/token', new URLSearchParams(), { token: 'good' }), /working as/);
  const link = await ok('POST', '/api/notion/token', { token: 'good', team_member_id: 1, default_parent: `https://notion.so/x-${PAGE}` });
  assert.equal(link.workspace_name, 'Pasted workspace');
  assert.equal(link.default_parent, PAGE);
  assert.equal(link.access_token, undefined, 'the secret never comes back');
  const status = await ok('GET', '/api/notion?team_member_id=1');
  assert.doesNotMatch(JSON.stringify(status), /good/);
  assert.equal(status.link.method, 'token');

  const first = await ok('POST', '/api/notion/sync', { team_member_id: 1 });
  assert.deepEqual(first, { visible: 2, updated: 2, remaining: 0 });
  const again = await ok('POST', '/api/notion/sync', { team_member_id: 1 });
  assert.equal(again.updated, 0, 'unchanged pages are not re-read');
  const found = await ok('GET', '/api/notion/pages?q=abcd');
  assert.equal(found.length, 1);
  assert.equal(found[0].title, 'AP4 call notes');
  assert.match(found[0].snippet, /Call AP4/);
  const page = await ok('GET', `/api/notion/page?id=${PAGE2}`);
  assert.match(page.body, /Status: Active/, 'database properties come through');
  assert.equal((await ok('GET', '/api/notion?team_member_id=1')).library.pages, 2);

  assert.equal((await api('DELETE', '/api/notion/link', new URLSearchParams('team_member_id=1'), undefined, null)).status, 204);
  assert.equal((await ok('GET', '/api/notion?team_member_id=1')).link, null);
  assert.equal((await ok('GET', '/api/notion?team_member_id=1')).library.pages, 2, 'the library keeps pulled pages');
  await assert.rejects(api('POST', '/api/notion/sync', new URLSearchParams(), { team_member_id: 1 }, null), /Link Notion first/);
});

test('Connect Notion: admin sets the app up in the CRM; OAuth links a member; state is single-use', async () => {
  const { fetch, calls } = fakeNotion();
  const handler = makeHandler(db, { auth: off, fetch, assistant: createAssistant({ fetch }) });
  const api = createApi(db, { fetch });
  const call = (m, path, body) => api(m, path.split('?')[0], new URLSearchParams(path.split('?')[1] ?? ''), body, null);
  await assert.rejects(call('POST', '/api/notion/connect', { team_member_id: 1, redirect_uri: 'https://crm.example/api/notion/callback' }), /admin needs to set up/);
  await assert.rejects(call('POST', '/api/notion/app', { client_id: 'cid' }), /client secret/);
  await call('POST', '/api/notion/app', { client_id: 'cid', client_secret: 'csecret' });
  const status = (await call('GET', '/api/notion')).body;
  assert.equal(status.app.configured, true);
  assert.doesNotMatch(JSON.stringify(status), /csecret/);
  await assert.rejects(call('POST', '/api/notion/connect', { team_member_id: 1, redirect_uri: 'https://evil.example/steal' }), /redirect/);

  const { url } = (await call('POST', '/api/notion/connect', { team_member_id: 1, redirect_uri: 'https://crm.example/api/notion/callback' })).body;
  const u = new URL(url);
  assert.equal(u.origin + u.pathname, 'https://api.notion.com/v1/oauth/authorize');
  assert.equal(u.searchParams.get('client_id'), 'cid');
  const state = u.searchParams.get('state');
  assert.ok(state.length >= 32);

  // The callback is reached without a sign-in token, so it goes through the open route on the server.
  const get = (path) => new Promise((resolve) => {
    const res = { status: 0, headers: {}, body: '', headersSent: false, writeHead(s, h) { this.status = s; this.headers = h; }, write(c) { this.body += c; }, end(b) { if (b) this.body += b; resolve(this); } };
    handler({ url: path, method: 'GET', headers: {} }, res);
  });
  const back = await get(`/api/notion/callback?code=c0de&state=${state}`);
  assert.equal(back.status, 302);
  assert.equal(back.headers.Location, '/#/notion?linked=1');
  const exchange = calls.find((x) => x.path === '/oauth/token');
  assert.equal(exchange.body.redirect_uri, 'https://crm.example/api/notion/callback');
  assert.equal(exchange.auth, `Basic ${Buffer.from('cid:csecret').toString('base64')}`);
  const [link] = await db.query('SELECT * FROM notion_links WHERE team_member_id = 1');
  assert.equal(link.method, 'oauth');
  assert.equal(link.workspace_name, 'WS workspace');
  const replay = await get(`/api/notion/callback?code=c0de&state=${state}`);
  assert.match(replay.headers.Location, /error=.*expired/);
  assert.match((await get('/api/notion/callback?code=c0de&state=forged')).headers.Location, /error=/);
});

test('assistant uses the library for everyone and live Notion for a member who linked it', async () => {
  const { fetch, calls } = fakeNotion();
  await db.query("INSERT INTO notion_links (team_member_id, method, access_token, workspace_name, default_parent) VALUES (1, 'token', 'good', 'Pasted workspace', ?) ON CONFLICT (team_member_id) DO UPDATE SET method = 'token', access_token = 'good', refresh_token = NULL, default_parent = EXCLUDED.default_parent", [PAGE]);
  await db.query("INSERT INTO notion_pages (id, title, body) VALUES (?, 'AP4 call notes', 'Call AP4') ON CONFLICT (id) DO NOTHING", [PAGE2]);
  const client = fakeClient([
    { blocks: [toolUse('l1', 'notion_library_search', { query: 'AP4' })], stop_reason: 'tool_use' },
    { blocks: [toolUse('n1', 'notion_create_page', { title: 'Research (demo)', content: '# Findings' })], stop_reason: 'tool_use' },
    { text: 'Saved to Notion.' },
  ]);
  const assistant = createAssistant({ client, fetch });
  const res = { body: '', writeHead() {}, write(c) { this.body += c; }, end() {} };
  const [member] = await db.query('SELECT * FROM team_members WHERE id = 1');
  await assistant.respond({ db, api: createApi(db, { fetch }), user: member, body: ask('Find the AP4 notes and save a summary to Notion'), res, headers: {} });
  assert.ok(client.seen[0].tools.some((t) => t.name === 'notion_append'), 'live tools for a linked member: ' + res.body);
  assert.match(client.seen[1].messages.at(-1).content[0].content, /AP4 call notes/);
  assert.match(res.body, /\[Creating Notion page: Research \(demo\)\]/, res.body);
  assert.equal(calls.find((x) => x.path === '/pages')?.auth, 'Bearer good', res.body);
  assert.match(client.seen[2].messages.at(-1).content[0].content, /notion\.so\/new/);
});

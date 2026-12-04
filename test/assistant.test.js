import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { openDb } from '../src/db.js';
import { makeHandler } from '../src/server.js';
import { createAssistant, validateMessages, systemBlocks, checkRead, checkWrite, MODEL } from '../src/assistant.js';
import { createNotion, toBlocks, blockText, cleanId } from '../src/notion.js';

delete process.env.ANTHROPIC_API_KEY;
delete process.env.NOTION_TOKEN;
let db;
const off = { enabled: false };
const noNotion = createNotion({ token: '' });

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
const handlerWith = (client, notion = noNotion) => makeHandler(db, { auth: off, assistant: createAssistant({ client, notion }) });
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
  const handler = makeHandler(db, { auth: off, assistant: createAssistant({ notion: noNotion }) });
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
  assert.ok(!names.some((n) => n.startsWith('notion_')), 'Notion tools only when connected');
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
function fakeNotion() {
  const calls = [];
  const fetch = async (url, opts) => {
    const path = url.replace('https://api.notion.com/v1', '');
    const body = opts.body ? JSON.parse(opts.body) : undefined;
    calls.push({ method: opts.method, path, body, headers: opts.headers });
    const json = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
    if (path === '/search') return json({ results: [{ object: 'page', id: PAGE, url: 'https://notion.so/p', last_edited_time: 'x', properties: { Name: { type: 'title', title: [{ plain_text: 'Campaign notes' }] } } }] });
    if (path === `/pages/${PAGE}`) return json({ id: PAGE, url: 'https://notion.so/p', properties: { title: { type: 'title', title: [{ plain_text: 'Campaign notes' }] } } });
    if (path.startsWith(`/blocks/${PAGE}/children`) && opts.method === 'GET') return json({ has_more: false, results: [
      { type: 'heading_2', heading_2: { rich_text: [{ plain_text: 'Plan' }] } },
      { type: 'bulleted_list_item', bulleted_list_item: { rich_text: [{ plain_text: 'Call AP4' }] } },
    ] });
    if (path === '/pages') return json({ id: 'new-page', url: 'https://notion.so/new' });
    if (path.includes('/children')) return json({ results: [] });
    return json({ message: 'Could not find page' }, 404);
  };
  return { calls, notion: createNotion({ token: 'secret', parent: PAGE, fetch }) };
}

test('Notion: text becomes blocks and blocks become text', () => {
  const b = toBlocks('# Title\n\n- one\n1. two\n> quote\nplain\n' + 'x'.repeat(4000));
  assert.deepEqual(b.map((x) => x.type), ['heading_1', 'bulleted_list_item', 'numbered_list_item', 'quote', 'paragraph', 'paragraph']);
  assert.equal(b[5].paragraph.rich_text.length, 3, 'long text is split under the 2,000 character limit');
  assert.equal(blockText({ type: 'to_do', to_do: { checked: true, rich_text: [{ plain_text: 'Done' }] } }), '[x] Done');
  assert.equal(cleanId(`https://www.notion.so/Notes-${PAGE}?pvs=4`), PAGE);
  assert.throws(() => cleanId('nope'), /Notion page id/);
});

test('Notion: search, read, create and append through the API', async () => {
  const { calls, notion } = fakeNotion();
  assert.equal((await notion.search('campaign'))[0].title, 'Campaign notes');
  assert.equal(calls[0].headers.Authorization, 'Bearer secret');
  assert.ok(calls[0].headers['Notion-Version']);
  const page = await notion.read(PAGE);
  assert.equal(page.text, '## Plan\n- Call AP4');
  const made = await notion.create('Research: CalPERS', '# Findings\n- one');
  assert.equal(made.url, 'https://notion.so/new');
  const create = calls.find((c) => c.path === '/pages');
  assert.equal(create.body.parent.page_id, PAGE, 'defaults to the campaign parent page');
  assert.equal(create.body.children.length, 2);
  const many = Array.from({ length: 150 }, (_, i) => `line ${i}`).join('\n');
  assert.equal(await notion.append(PAGE, many), 150);
  assert.equal(calls.filter((c) => c.method === 'PATCH').length, 2, 'appends in batches of 100');
  await assert.rejects(notion.read('ffffffffffffffffffffffffffffffff'), /Share the page with the integration/);
  await assert.rejects(createNotion({ token: '' }).search('x'), /NOTION_TOKEN/);
});

test('assistant writes to Notion when connected', async () => {
  const { calls, notion } = fakeNotion();
  const client = fakeClient([
    { blocks: [toolUse('n1', 'notion_create_page', { title: 'Research (demo)', content: '# Findings' })], stop_reason: 'tool_use' },
    { text: 'Saved to Notion.' },
  ]);
  const res = await post(handlerWith(client, notion), '/api/assistant', ask('Save this to Notion'));
  assert.ok(client.seen[0].tools.some((t) => t.name === 'notion_append'));
  assert.match(res.body, /\[Creating Notion page: Research \(demo\)\]/);
  assert.ok(calls.some((c) => c.path === '/pages'));
  assert.match(client.seen[1].messages.at(-1).content[0].content, /notion\.so\/new/);
});

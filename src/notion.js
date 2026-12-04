// Notion connector. Each team member links their own Notion inside the CRM: "Connect Notion" (OAuth,
// once an admin has saved the campaign's Notion app credentials on the Notion screen) or by pasting an
// internal integration secret. Nothing is configured in Vercel. The link only sees the pages the
// member chose to share with it. Sync pulls those pages into the team's Notion library
// (notion_pages), which the assistant searches.
import { HttpError } from './api.js';

const BASE = 'https://api.notion.com/v1';
const VERSION = '2022-06-28';
const CHUNK = 1900; // Notion caps one rich text item at 2,000 characters
export const AUTHORIZE_URL = `${BASE}/oauth/authorize`;

const plain = (rich = []) => rich.map((r) => r.plain_text ?? r.text?.content ?? '').join('');
const rich = (text) => {
  const out = [];
  for (let i = 0; i < text.length; i += CHUNK) out.push({ type: 'text', text: { content: text.slice(i, i + CHUNK) } });
  return out.length ? out : [{ type: 'text', text: { content: '' } }];
};
export const cleanId = (id) => {
  const m = String(id ?? '').replace(/-/g, '').match(/[0-9a-f]{32}/i);
  if (!m) throw new HttpError(400, 'Not a Notion page id or link');
  return m[0];
};
const dashed = (id) => {
  const h = cleanId(id).toLowerCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

// Plain text with light markdown to Notion blocks: "# ", "## ", "### ", "- ", "1. ", "> ", else paragraphs.
export function toBlocks(text) {
  const blocks = [];
  for (const line of String(text).split('\n')) {
    if (!line.trim()) continue;
    const kinds = [[/^### /, 'heading_3'], [/^## /, 'heading_2'], [/^# /, 'heading_1'], [/^[-*] /, 'bulleted_list_item'], [/^\d+\. /, 'numbered_list_item'], [/^> /, 'quote']];
    const hit = kinds.find(([re]) => re.test(line));
    const type = hit?.[1] ?? 'paragraph';
    const content = hit ? line.replace(hit[0], '') : line;
    blocks.push({ object: 'block', type, [type]: { rich_text: rich(content) } });
  }
  return blocks;
}

const PREFIX = { heading_1: '# ', heading_2: '## ', heading_3: '### ', bulleted_list_item: '- ', numbered_list_item: '1. ', quote: '> ', callout: '' };
export function blockText(b) {
  const body = b[b.type];
  if (!body) return '';
  if (b.type === 'child_page') return `[Sub-page: ${body.title}] (${b.id})`;
  if (b.type === 'child_database') return `[Database: ${body.title}] (${b.id})`;
  if (b.type === 'to_do') return `${body.checked ? '[x] ' : '[ ] '}${plain(body.rich_text)}`;
  if (b.type === 'code') return `\`\`\`\n${plain(body.rich_text)}\n\`\`\``;
  if (body.rich_text) return (PREFIX[b.type] ?? '') + plain(body.rich_text);
  return '';
}

export const titleOf = (obj) => {
  if (obj.object === 'database') return plain(obj.title) || 'Untitled database';
  const prop = Object.values(obj.properties ?? {}).find((p) => p.type === 'title');
  return plain(prop?.title) || 'Untitled';
};

// Other page properties (database rows) as "Name: value" lines, so status, owner and dates come through.
function propertyLines(page) {
  const out = [];
  for (const [name, p] of Object.entries(page.properties ?? {})) {
    let v = '';
    if (p.type === 'rich_text') v = plain(p.rich_text);
    else if (p.type === 'select' || p.type === 'status') v = p[p.type]?.name ?? '';
    else if (p.type === 'multi_select') v = (p.multi_select ?? []).map((o) => o.name).join(', ');
    else if (p.type === 'date') v = [p.date?.start, p.date?.end].filter(Boolean).join(' to ');
    else if (['number', 'url', 'email', 'phone_number'].includes(p.type)) v = p[p.type] ?? '';
    else if (p.type === 'checkbox') v = p.checkbox ? 'yes' : 'no';
    else if (p.type === 'people') v = (p.people ?? []).map((x) => x.name).filter(Boolean).join(', ');
    if (v !== '' && v !== null) out.push(`${name}: ${v}`);
  }
  return out;
}

// One Notion connection for one member's token. onRefresh(tokens) persists rotated OAuth tokens.
export function notionClient({ token, refreshToken, oauthApp, onRefresh, defaultParent, fetch: f = globalThis.fetch }) {
  let access = token;
  let refresh = refreshToken;

  async function raw(method, path, body, auth = `Bearer ${access}`) {
    const res = await f(`${BASE}${path}`, {
      method,
      headers: { Authorization: auth, 'Notion-Version': VERSION, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { res, data: await res.json().catch(() => ({})) };
  }

  async function call(method, path, body) {
    let { res, data } = await raw(method, path, body);
    if (res.status === 401 && refresh && oauthApp) {
      const t = await refreshTokens(oauthApp, refresh, f);
      access = t.access_token;
      refresh = t.refresh_token ?? refresh;
      await onRefresh?.({ access_token: access, refresh_token: refresh });
      ({ res, data } = await raw(method, path, body));
    }
    if (res.status === 401) throw new HttpError(401, 'Notion: the link has expired or been revoked. Link Notion again on the Notion screen.');
    if (!res.ok) throw new HttpError(res.status === 404 ? 404 : 502, `Notion: ${data.message ?? res.status}${res.status === 404 ? '. Share the page with the integration in Notion first.' : ''}`);
    return data;
  }

  async function readText(id) {
    const lines = [];
    let cursor;
    do {
      const data = await call('GET', `/blocks/${id}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ''}`);
      lines.push(...data.results.map(blockText).filter(Boolean));
      cursor = data.has_more && lines.length < 600 ? data.next_cursor : null;
    } while (cursor);
    return lines.join('\n');
  }

  async function append(pageId, text) {
    const blocks = toBlocks(text);
    if (!blocks.length) throw new HttpError(400, 'Nothing to add');
    for (let i = 0; i < blocks.length; i += 100) await call('PATCH', `/blocks/${cleanId(pageId)}/children`, { children: blocks.slice(i, i + 100) });
    return blocks.length;
  }

  return {
    me: () => call('GET', '/users/me'),
    async search(query) {
      const data = await call('POST', '/search', { query: String(query ?? ''), page_size: 15 });
      return data.results.map((r) => ({ id: r.id, type: r.object, title: titleOf(r), url: r.url, edited: r.last_edited_time }));
    },
    // Every page the link can see, newest edit first, as { id, title, url, last_edited }.
    async listPages(limit = 2000) {
      const out = [];
      let cursor;
      do {
        const data = await call('POST', '/search', { filter: { property: 'object', value: 'page' }, sort: { direction: 'descending', timestamp: 'last_edited_time' }, page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
        for (const r of data.results) if (r.object === 'page' && !r.archived && !r.in_trash) out.push({ id: r.id, title: titleOf(r), url: r.url, last_edited: r.last_edited_time, props: propertyLines(r) });
        cursor = data.has_more && out.length < limit ? data.next_cursor : null;
      } while (cursor);
      return out;
    },
    readText: (id) => readText(cleanId(id)),
    async read(pageId) {
      const id = cleanId(pageId);
      const page = await call('GET', `/pages/${id}`);
      return { id: page.id, title: titleOf(page), url: page.url, text: [...propertyLines(page), await readText(id)].filter(Boolean).join('\n') };
    },
    async create(title, text, parentId) {
      const target = parentId || defaultParent;
      if (!target) throw new HttpError(400, 'Say which Notion page to put this under, or set a default page on the Notion screen');
      const blocks = toBlocks(text ?? '');
      const page = await call('POST', '/pages', {
        parent: { page_id: dashed(target) },
        properties: { title: { title: rich(String(title).slice(0, 200)) } },
        children: blocks.slice(0, 100),
      });
      for (let i = 100; i < blocks.length; i += 100) await call('PATCH', `/blocks/${page.id}/children`, { children: blocks.slice(i, i + 100) });
      return { id: page.id, url: page.url };
    },
    append,
  };
}

// ----- OAuth (public Notion integration whose credentials an admin saves in the CRM) -----
const basic = (app) => `Basic ${Buffer.from(`${app.client_id}:${app.client_secret}`).toString('base64')}`;

async function tokenCall(app, body, f) {
  const res = await f(`${BASE}/oauth/token`, {
    method: 'POST',
    headers: { Authorization: basic(app), 'Notion-Version': VERSION, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new HttpError(502, `Notion would not link: ${data.error_description ?? data.message ?? data.error ?? res.status}`);
  return data;
}

export const authorizeUrl = (app, redirectUri, state) =>
  `${AUTHORIZE_URL}?${new URLSearchParams({ client_id: app.client_id, response_type: 'code', owner: 'user', redirect_uri: redirectUri, state })}`;
export const exchangeCode = (app, code, redirectUri, f = globalThis.fetch) => tokenCall(app, { grant_type: 'authorization_code', code, redirect_uri: redirectUri }, f);
export const refreshTokens = (app, refreshToken, f = globalThis.fetch) => tokenCall(app, { grant_type: 'refresh_token', refresh_token: refreshToken }, f);

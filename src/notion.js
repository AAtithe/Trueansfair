// Notion connector: search, read, create and append pages through the Notion API.
// Needs NOTION_TOKEN (an internal integration secret). The integration sees only the pages and
// databases shared with it in Notion (page menu, Connections). NOTION_PARENT_PAGE_ID, if set, is
// where new pages go when no parent is given.
import { HttpError } from './api.js';

const BASE = 'https://api.notion.com/v1';
const VERSION = '2022-06-28';
const CHUNK = 1900; // Notion caps one rich text item at 2,000 characters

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

const PREFIX = { heading_1: '# ', heading_2: '## ', heading_3: '### ', bulleted_list_item: '- ', numbered_list_item: '1. ', quote: '> ', to_do: '[ ] ', callout: '' };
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

const titleOf = (obj) => {
  if (obj.object === 'database') return plain(obj.title) || 'Untitled database';
  const prop = Object.values(obj.properties ?? {}).find((p) => p.type === 'title');
  return plain(prop?.title) || 'Untitled';
};

export function createNotion({ token = process.env.NOTION_TOKEN, parent = process.env.NOTION_PARENT_PAGE_ID, fetch: f = globalThis.fetch } = {}) {
  const configured = Boolean(token);
  async function call(method, path, body) {
    if (!configured) throw new HttpError(503, 'Notion is not connected. An admin needs to set NOTION_TOKEN.');
    const res = await f(`${BASE}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Notion-Version': VERSION, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new HttpError(res.status === 404 ? 404 : 502, `Notion: ${data.message ?? res.status}${res.status === 404 ? '. Share the page with the integration in Notion first.' : ''}`);
    return data;
  }

  async function append(pageId, text) {
    const blocks = toBlocks(text);
    if (!blocks.length) throw new HttpError(400, 'Nothing to add');
    for (let i = 0; i < blocks.length; i += 100) await call('PATCH', `/blocks/${cleanId(pageId)}/children`, { children: blocks.slice(i, i + 100) });
    return blocks.length;
  }

  return {
    configured,
    async search(query) {
      const data = await call('POST', '/search', { query: String(query ?? ''), page_size: 15 });
      return data.results.map((r) => ({ id: r.id, type: r.object, title: titleOf(r), url: r.url, edited: r.last_edited_time }));
    },
    async read(pageId) {
      const id = cleanId(pageId);
      const page = await call('GET', `/pages/${id}`);
      const lines = [];
      let cursor;
      do {
        const data = await call('GET', `/blocks/${id}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ''}`);
        lines.push(...data.results.map(blockText).filter(Boolean));
        cursor = data.has_more && lines.length < 400 ? data.next_cursor : null;
      } while (cursor);
      return { id: page.id, title: titleOf(page), url: page.url, text: lines.join('\n') };
    },
    async create(title, text, parentId) {
      const target = parentId || parent;
      if (!target) throw new HttpError(400, 'Say which Notion page to put this under (NOTION_PARENT_PAGE_ID is not set)');
      const blocks = toBlocks(text ?? '');
      const page = await call('POST', '/pages', {
        parent: { page_id: cleanId(target) },
        properties: { title: { title: rich(String(title).slice(0, 200)) } },
        children: blocks.slice(0, 100),
      });
      for (let i = 100; i < blocks.length; i += 100) await call('PATCH', `/blocks/${page.id}/children`, { children: blocks.slice(i, i + 100) });
      return { id: page.id, url: page.url };
    },
    append,
  };
}

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { createApi, HttpError } from './api.js';

const PUBLIC = resolve(fileURLToPath(new URL('../public', import.meta.url)));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const MAX_BODY = 6 * 1024 * 1024;

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, 'Request too large');
    chunks.push(chunk);
  }
  if (!size) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Body must be JSON');
  }
}

export function buildServer(db = openDb()) {
  const api = createApi(db);
  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const security = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY' };
    try {
      if (url.pathname.startsWith('/api/')) {
        const body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await readBody(req) : undefined;
        const out = await api(req.method, url.pathname, url.searchParams, body);
        if (out.status === 204) { res.writeHead(204, security); return res.end(); }
        if (out.raw !== undefined) {
          res.writeHead(out.status, { ...security, 'Content-Type': out.type, ...out.headers });
          return res.end(out.raw);
        }
        res.writeHead(out.status, { ...security, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify(out.body));
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
      const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
      let file = join(PUBLIC, rel || 'index.html');
      if (!file.startsWith(PUBLIC)) throw new HttpError(403, 'Forbidden');
      let data;
      try { data = await readFile(file); } catch { file = join(PUBLIC, 'index.html'); data = await readFile(file); }
      res.writeHead(200, { ...security, 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
      return res.end(req.method === 'HEAD' ? undefined : data);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(err);
      res.writeHead(status, { ...security, 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: status === 500 ? 'Something went wrong' : err.message }));
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST ?? '127.0.0.1';
  buildServer().listen(port, host, () => console.log(`True and Fair CRM running at http://${host}:${port}`));
}

// HTTP entry point.
//   Vercel: imports this module and calls the default export for every request.
//   Local:  npm start runs it directly and it listens on HOST:PORT.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { createApi, HttpError } from './api.js';

const PUBLIC = resolve(fileURLToPath(new URL('../public', import.meta.url)));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const MAX_BODY = 6 * 1024 * 1024;
const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
};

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

export function makeHandler(db) {
  // One database connection pool per running instance, opened on first use. A failed open is
  // retried on the next request rather than cached.
  let ready = null;
  const connect = () => {
    if (!ready) {
      ready = Promise.resolve(db ?? openDb()).then((conn) => ({ conn, api: createApi(conn) }));
      ready.catch(() => { ready = null; });
    }
    return ready;
  };
  return async function handler(req, res) {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) {
        const { conn, api } = await connect();
        if (url.pathname === '/api/health') {
          await conn.query('SELECT 1');
          res.writeHead(200, { ...SECURITY, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
          return res.end(JSON.stringify({ ok: true, database: conn.kind }));
        }
        const body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await readBody(req) : undefined;
        const out = await api(req.method, url.pathname, url.searchParams, body);
        if (out.status === 204) { res.writeHead(204, SECURITY); return res.end(); }
        if (out.raw !== undefined) {
          res.writeHead(out.status, { ...SECURITY, 'Content-Type': out.type, 'Cache-Control': 'no-store', ...out.headers });
          return res.end(out.raw);
        }
        res.writeHead(out.status, { ...SECURITY, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify(out.body));
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
      const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
      let file = join(PUBLIC, rel || 'index.html');
      if (!file.startsWith(PUBLIC)) throw new HttpError(403, 'Forbidden');
      let data;
      try { data = await readFile(file); } catch { file = join(PUBLIC, 'index.html'); data = await readFile(file); }
      res.writeHead(200, { ...SECURITY, 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
      return res.end(req.method === 'HEAD' ? undefined : data);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(err);
      res.writeHead(status, { ...SECURITY, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: status === 500 ? 'Something went wrong' : err.message }));
    }
  };
}

export function buildServer(db) {
  return createServer(makeHandler(db));
}

export default makeHandler();

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST ?? '127.0.0.1';
  buildServer().listen(port, host, () => console.log(`True and Fair CRM running at http://${host}:${port}`));
}

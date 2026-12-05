// HTTP entry point.
//   Vercel: imports this module and calls the default export for every request.
//   Local:  npm start runs it directly and it listens on HOST:PORT.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { createApi, HttpError } from './api.js';
import { createAuth, AuthError } from './auth.js';
import { openSignupUntil } from './domain.js';
import { createAssistant } from './assistant.js';

const PUBLIC = resolve(fileURLToPath(new URL('../public', import.meta.url)));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const MAX_BODY = 6 * 1024 * 1024;
const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
};

async function readRaw(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64 * 1024) throw new HttpError(413, 'Request too large');
    chunks.push(chunk);
  }
  return size ? Buffer.concat(chunks) : undefined;
}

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

// Routes that answer without a signed-in user. Everything else under /api/ needs one when sign-in is on.
// The mail service endpoints check their own secrets (src/api.js). The Notion callback is where Notion
// returns the browser after linking; a one-time state proves who started it.
// Meetings: the inbound webhook checks the member's webhook key, the cron checks CRON_SECRET, and the
// Google callback carries a one-time state.
const OPEN = new Set(['/api/health', '/api/mail/notify', '/api/mail/cron', '/api/notion/callback', '/api/meetings/inbound', '/api/meetings/cron', '/api/meetings/callback']);

// Where a request came from, for the team access log: the caller's IP (Vercel puts it first in
// x-forwarded-for) and a short device description from the user agent.
export function clientMeta(req) {
  const fwd = String(req.headers?.['x-forwarded-for'] ?? '').split(',')[0].trim();
  const ip = fwd || req.headers?.['x-real-ip'] || req.socket?.remoteAddress || null;
  return { ip, device: describeDevice(req.headers?.['user-agent']) };
}

export function describeDevice(ua) {
  if (!ua) return null;
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\/|CriOS\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Other browser';
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'other system';
  return `${browser} on ${os}`;
}

export function makeHandler(db, { auth = createAuth(), fetch, assistant = createAssistant({ fetch }) } = {}) {
  // On Vercel, sign-in is mandatory: a deployment without Neon Auth configured serves no data.
  const mustSignIn = Boolean(process.env.VERCEL) && !auth.enabled;
  // One database connection pool per running instance, opened on first use. A failed open is
  // retried on the next request rather than cached.
  let ready = null;
  const connect = () => {
    if (!ready) {
      ready = Promise.resolve(db ?? openDb()).then((conn) => ({ conn, api: createApi(conn, { fetch, auth }) }));
      ready.catch(() => { ready = null; });
    }
    return ready;
  };
  return async function handler(req, res) {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/auth/')) {
        if (!auth.enabled) throw new HttpError(404, 'Sign-in is not configured');
        const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await readRaw(req);
        const path = url.pathname.slice('/api/auth/'.length);
        // Password resets and changes go straight to Neon Auth; log the successful ones against the member.
        let onDone;
        if (req.method === 'POST' && /^(email-otp\/|change-password|reset-password|forget-password|request-password-reset)/.test(path)) {
          const { api } = await connect();
          if (api.loggedAuthPath(path)) {
            let sent = null;
            try { sent = JSON.parse(body?.toString('utf8') ?? 'null'); } catch { /* not JSON */ }
            onDone = (status, json) => (status < 400 ? api.authEvent(path, sent, json, clientMeta(req)) : undefined);
          }
        }
        return await auth.proxy(req, res, path, url.search, body, onDone);
      }
      if (url.pathname.startsWith('/api/')) {
        const { conn, api } = await connect();
        if (url.pathname === '/api/health') {
          await conn.query('SELECT 1');
          res.writeHead(200, { ...SECURITY, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
          return res.end(JSON.stringify({ ok: true, database: conn.kind, sign_in: auth.enabled, open_signup_until: auth.enabled ? openSignupUntil() : null, assistant: assistant.configured }));
        }
        if (mustSignIn) throw new HttpError(503, 'Sign-in is not configured on this deployment');
        let user = null;
        if (auth.enabled && !OPEN.has(url.pathname)) user = await api.identify(await auth.verify(req.headers.authorization), clientMeta(req));
        if (url.pathname === '/api/assistant') {
          if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
          return await assistant.respond({ db: conn, api, user, body: await readBody(req), res, headers: SECURITY });
        }
        const validation = url.pathname === '/api/mail/notify' && url.searchParams.has('validationToken');
        const body = ['POST', 'PATCH', 'PUT'].includes(req.method) && !validation ? await readBody(req) : undefined;
        const out = await api(req.method, url.pathname, url.searchParams, body, user, req.headers);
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
      const status = err instanceof HttpError || err instanceof AuthError ? err.status : 500;
      if (status === 500) console.error(err);
      if (res.headersSent) return res.end();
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

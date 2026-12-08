// Sign-in through Neon Auth (Managed Better Auth).
//
// How it fits together:
//   1. The browser talks only to this app. /api/auth/* is forwarded to NEON_AUTH_BASE_URL, so the
//      session cookie is first-party and no cross-site cookie rules get in the way.
//   2. After sign-in the browser asks /api/auth/get-session for a short-lived JWT (15 minutes,
//      EdDSA) and sends it as a Bearer token on every API call.
//   3. The server verifies that token against Neon Auth's public keys (JWKS), then maps its email
//      to an active team member. A valid Neon account is not access: only the team gets in.
// Docs: https://neon.com/docs/auth/guides/plugins/jwt and https://neon.com/docs/auth/authentication-flow
import { createPublicKey, verify as cryptoVerify } from 'node:crypto';

const JWKS_TTL = 10 * 60_000;
const CLOCK_SKEW = 60;
const ALGS = {
  EdDSA: { hash: null },
  RS256: { hash: 'sha256' },
  ES256: { hash: 'sha256', dsaEncoding: 'ieee-p1363' },
};

const b64url = (s) => Buffer.from(s, 'base64url');

export class AuthError extends Error {
  constructor(message, status = 401) {
    super(message);
    this.status = status;
  }
}

// keysFor(): returns the current JWK list. Fetched from the JWKS URL and cached; refetched once
// when a token names a key we have not seen (key rotation).
export function remoteJwks(url, fetchImpl = fetch) {
  let cache = null, at = 0, inflight = null;
  const load = async () => {
    const r = await fetchImpl(url, { headers: { accept: 'application/json' } });
    if (!r.ok) throw new AuthError(`Could not load sign-in keys (${r.status})`, 503);
    const body = await r.json();
    cache = Array.isArray(body.keys) ? body.keys : [];
    at = Date.now();
    return cache;
  };
  return async (kid, { refresh = false } = {}) => {
    if (!cache || refresh || Date.now() - at > JWKS_TTL) {
      inflight ??= load().finally(() => { inflight = null; });
      await inflight;
    }
    return cache.filter((k) => !kid || k.kid === kid);
  };
}

export function verifyJwt(token, jwk, { issuer, audience, now = Date.now() / 1000 }) {
  const parts = String(token).split('.');
  if (parts.length !== 3) throw new AuthError('Malformed token');
  let header, claims;
  try {
    header = JSON.parse(b64url(parts[0]).toString('utf8'));
    claims = JSON.parse(b64url(parts[1]).toString('utf8'));
  } catch {
    throw new AuthError('Malformed token');
  }
  const alg = ALGS[header.alg];
  if (!alg) throw new AuthError(`Unsupported token algorithm ${header.alg}`);
  const key = createPublicKey({ key: jwk, format: 'jwk' });
  const ok = cryptoVerify(alg.hash, Buffer.from(`${parts[0]}.${parts[1]}`), alg.dsaEncoding ? { key, dsaEncoding: alg.dsaEncoding } : key, b64url(parts[2]));
  if (!ok) throw new AuthError('Token signature is not valid');
  if (typeof claims.exp !== 'number' || claims.exp + CLOCK_SKEW < now) throw new AuthError('Token has expired');
  if (typeof claims.nbf === 'number' && claims.nbf - CLOCK_SKEW > now) throw new AuthError('Token is not valid yet');
  if (issuer && claims.iss !== issuer) throw new AuthError('Token issuer is not this app');
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (audience && !aud.includes(audience)) throw new AuthError('Token audience is not this app');
  if (!claims.sub) throw new AuthError('Token has no subject');
  return claims;
}

// createAuth() reads NEON_AUTH_BASE_URL and NEON_AUTH_JWKS_URL. With neither set, sign-in is off
// (local development and tests). keys/fetch can be injected for tests.
export function createAuth({
  baseUrl = process.env.NEON_AUTH_BASE_URL,
  jwksUrl = process.env.NEON_AUTH_JWKS_URL,
  keys,
  fetchImpl = fetch,
} = {}) {
  if (!baseUrl) return { enabled: false };
  const base = baseUrl.replace(/\/+$/, '');
  // Neon sets both iss and aud to the origin of the auth URL.
  const origin = new URL(base).origin;
  const keysFor = keys ?? remoteJwks(jwksUrl || `${base}/.well-known/jwks.json`, fetchImpl);

  async function verify(authorization) {
    const m = /^Bearer\s+(\S+)$/i.exec(authorization ?? '');
    if (!m) throw new AuthError('Sign in to continue');
    let kid;
    try { kid = JSON.parse(b64url(m[1].split('.')[0]).toString('utf8')).kid; } catch { throw new AuthError('Malformed token'); }
    let candidates = await keysFor(kid);
    if (!candidates.length) candidates = await keysFor(kid, { refresh: true });
    if (!candidates.length) throw new AuthError('Token was signed with an unknown key');
    return verifyJwt(m[1], candidates[0], { issuer: origin, audience: origin });
  }

  // Forward /api/auth/<path> to <base>/<path>. Only the headers Better Auth needs go upstream;
  // Set-Cookie comes back host-only so the session cookie belongs to this app's domain.
  // onDone(status, json) runs before the response is written, so a serverless function cannot be
  // frozen before it finishes; the server uses it to log password events (src/server.js).
  async function proxy(req, res, path, search, body, onDone) {
    if (!/^[A-Za-z0-9/_.-]*$/.test(path) || path.includes('..')) throw new AuthError('Not found', 404);
    const headers = {};
    for (const h of ['content-type', 'cookie', 'origin', 'user-agent', 'accept', 'x-forwarded-for']) {
      if (req.headers[h]) headers[h] = req.headers[h];
    }
    // Better Auth checks Origin on state-changing calls; a same-origin fetch from some browsers omits it.
    if (!headers.origin && req.headers.host) headers.origin = `https://${req.headers.host}`;
    const upstream = await fetchImpl(`${base}/${path}${search}`, {
      method: req.method,
      headers,
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : body,
      redirect: 'manual',
    });
    const out = { 'Cache-Control': 'no-store' };
    for (const h of ['content-type', 'set-auth-jwt', 'location']) {
      const v = upstream.headers.get(h);
      if (v) out[h] = v;
    }
    const cookies = (upstream.headers.getSetCookie?.() ?? []).map((c) => c.replace(/;\s*Domain=[^;]*/gi, ''));
    if (cookies.length) out['set-cookie'] = cookies;
    const payload = Buffer.from(await upstream.arrayBuffer());
    if (onDone) {
      let json = null;
      try { json = JSON.parse(payload.toString('utf8')); } catch { /* not JSON */ }
      await onDone(upstream.status, json);
    }
    res.writeHead(upstream.status, out);
    res.end(payload);
  }

  // An admin's "Send password reset": Neon Auth emails the member a one-time code (Email OTP,
  // type forget-password), which they enter on the sign-in screen with a new password. Neon Auth
  // answers the same whether or not the email has an account, so this says nothing about who exists.
  // appOrigin is this app's own address: Better Auth checks Origin on calls that change state.
  async function sendPasswordReset(email, appOrigin) {
    const r = await fetchImpl(`${base}/email-otp/send-verification-otp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', ...(appOrigin ? { origin: appOrigin } : {}) },
      body: JSON.stringify({ email, type: 'forget-password' }),
    });
    if (!r.ok) {
      const data = await r.json().catch(() => null);
      throw new AuthError(`Neon Auth did not send the reset code (${r.status}${data?.message ? `: ${data.message}` : ''})`, 502);
    }
    return true;
  }

  return { enabled: true, verify, proxy, origin, sendPasswordReset };
}

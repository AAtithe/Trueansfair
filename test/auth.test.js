import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { openDb, migrate, SCHEMA_VERSION } from '../src/db.js';
import { makeHandler } from '../src/server.js';
import { createAuth, verifyJwt } from '../src/auth.js';

const ISSUER = 'https://ep-test.neonauth.example';
const BASE = `${ISSUER}/neondb/auth`;
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const JWK = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'EdDSA' };
const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

function jwt(claims = {}, { key = privateKey, kid = 'k1' } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const head = enc({ alg: 'EdDSA', typ: 'JWT', kid });
  const body = enc({ iss: ISSUER, aud: ISSUER, iat: now, exp: now + 900, emailVerified: true, ...claims });
  return `${head}.${body}.${sign(null, Buffer.from(`${head}.${body}`), key).toString('base64url')}`;
}

// Open sign-up is tested on its own below; every other test runs with it closed.
process.env.OPEN_SIGNUP_UNTIL = '';

let db, handler, upstream;
const auth = createAuth({
  baseUrl: BASE,
  keys: async (kid) => [JWK].filter((k) => !kid || k.kid === kid),
  fetchImpl: async (url, opts) => { upstream = { url, opts }; return new Response('{"session":null}', { status: 200, headers: { 'content-type': 'application/json', 'set-cookie': '__Secure-neon-auth.session_token=abc; Domain=ep-test.neonauth.example; Path=/; HttpOnly; Secure; SameSite=None' } }); },
});

function request(path, { method = 'GET', token, body, headers = {} } = {}) {
  return new Promise((resolve) => {
    const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body))];
    const req = {
      url: path, method,
      headers: { host: 'crm.example', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
      async *[Symbol.asyncIterator]() { yield* chunks; },
    };
    const res = {
      status: 0, headers: {}, body: '',
      writeHead(s, h = {}) { this.status = s; this.headers = h; },
      end(b) { this.body = b ? String(b) : ''; try { this.json = JSON.parse(this.body); } catch { this.json = null; } resolve(this); },
    };
    handler(req, res);
  });
}

const founder = jwt({ sub: 'u-founder', email: 'Founder@Example.com', name: 'Founder' });

before(async () => {
  db = await openDb({ memory: true });
  handler = makeHandler(db, { auth });
});

test('schema version 10 upgrades a version 4 database in place: sign-in, pending messages, mail, Notion, guest access, Projects, meetings', async () => {
  assert.equal(SCHEMA_VERSION, 11);
  const old = await openDb({ memory: true });
  await old.query('INSERT INTO team_members (name, email) VALUES (?, ?)', ['Kept', 'k@example.com']);
  await old.exec('ALTER TABLE team_members DROP COLUMN is_admin; ALTER TABLE team_members DROP COLUMN auth_sub; ALTER TABLE team_members DROP COLUMN access_until; DROP TABLE board_updates; DROP TABLE board_items; DROP TABLE board_groups; DROP TABLE boards; DROP TABLE notion_pages; DROP TABLE notion_links; DROP TABLE inbound_messages; DROP TABLE outreach_messages; DROP TABLE documents; DROP TABLE mail_mailboxes; ALTER TABLE activities DROP COLUMN meeting_id; ALTER TABLE tasks DROP COLUMN meeting_id; DROP TABLE meeting_stakeholders; DROP TABLE meeting_bots; DROP TABLE meeting_links; DROP TABLE meeting_oauth_states; DROP TABLE meetings');
  await old.query('UPDATE schema_meta SET version = 4');
  await migrate(old);
  const [m] = await old.query('SELECT name, is_admin, auth_sub, access_until FROM team_members');
  assert.deepEqual(m, { name: 'Kept', is_admin: 0, auth_sub: null, access_until: null });
  assert.equal((await old.query('SELECT version FROM schema_meta'))[0].version, 11);
  assert.equal((await old.query('SELECT COUNT(*)::int AS n FROM meetings'))[0].n, 0);
  assert.equal((await old.query('SELECT COUNT(meeting_id)::int AS n FROM activities'))[0].n, 0);
  assert.equal((await old.query('SELECT COUNT(*)::int AS n FROM outreach_messages'))[0].n, 0);
  assert.equal((await old.query('SELECT COUNT(*)::int AS n FROM inbound_messages'))[0].n, 0);
  assert.equal((await old.query('SELECT COUNT(*)::int AS n FROM notion_pages'))[0].n, 0);
  assert.equal((await old.query('SELECT COUNT(*)::int AS n FROM board_items'))[0].n, 0);
  await old.close();
});

test('token checks: signature, expiry, issuer, audience', () => {
  const opts = { issuer: ISSUER, audience: ISSUER };
  assert.equal(verifyJwt(jwt({ sub: 'a' }), JWK, opts).sub, 'a');
  const forged = jwt({ sub: 'a' }, { key: generateKeyPairSync('ed25519').privateKey });
  assert.throws(() => verifyJwt(forged, JWK, opts), /signature/);
  assert.throws(() => verifyJwt(jwt({ sub: 'a', exp: 1000 }), JWK, opts), /expired/);
  assert.throws(() => verifyJwt(jwt({ sub: 'a', iss: 'https://evil.example' }), JWK, opts), /issuer/);
  assert.throws(() => verifyJwt(jwt({ sub: 'a', aud: 'https://evil.example' }), JWK, opts), /audience/);
  const [h, b, sig] = jwt({ sub: 'a' }).split('.');
  assert.throws(() => verifyJwt(`${h}.${enc({ sub: 'b', iss: ISSUER, aud: ISSUER, exp: 9e9 })}.${sig}`, JWK, opts), /signature/);
});

test('with sign-in on, the API needs a valid token; health stays open', async () => {
  assert.equal((await request('/api/health')).json.sign_in, true);
  assert.equal((await request('/api/meta')).status, 401);
  assert.equal((await request('/api/meta', { token: 'not.a.token' })).status, 401);
  assert.equal((await request('/api/meta', { token: jwt({ sub: 'x', email: 'x@example.com' }, { kid: 'other' }) })).status, 401);
});

test('first verified sign-in on an empty team becomes admin; unverified email is refused', async () => {
  const unverified = await request('/api/session', { token: jwt({ sub: 'u-early', email: 'early@example.com', emailVerified: false }) });
  assert.equal(unverified.status, 403);
  assert.match(unverified.json.error, /Verify your email/);
  const s = await request('/api/session', { token: founder });
  assert.equal(s.status, 200);
  assert.equal(s.json.user.is_admin, 1);
  assert.equal(s.json.user.email, 'founder@example.com');
  // Once an admin exists, a stranger with a valid Neon account gets nothing.
  const stranger = await request('/api/session', { token: jwt({ sub: 'u-stranger', email: 'stranger@example.com' }) });
  assert.equal(stranger.status, 403);
  assert.match(stranger.json.error, /not on the campaign team/);
  assert.equal((await request('/api/stakeholders', { token: jwt({ sub: 'u-stranger', email: 'stranger@example.com' }) })).status, 403);
});

test('team members get in by email, are bound to their account, and act as themselves', async () => {
  const add = await request('/api/team', { method: 'POST', token: founder, body: { name: 'Analyst', email: 'analyst@example.com' } });
  assert.equal(add.status, 201);
  assert.equal(add.json.auth_sub, undefined);
  const analyst = jwt({ sub: 'u-analyst', email: 'ANALYST@example.com' });
  const me = await request('/api/session', { token: analyst });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.is_admin, 0);
  // A different account using the same email cannot take over the membership.
  const impostor = await request('/api/session', { token: jwt({ sub: 'u-impostor', email: 'analyst@example.com' }) });
  assert.equal(impostor.status, 403);
  assert.match(impostor.json.error, /already linked/);

  // Identity comes from the token, not the body.
  const s = await request('/api/stakeholders', { method: 'POST', token: analyst, body: { name: 'Fund', segment: 'investor_institutional', owner_id: me.json.user.id } });
  const log = await request('/api/activities', { method: 'POST', token: analyst, body: { stakeholder_id: s.json.id, channel: 'email', outcome: 'spoke', team_member_id: 1 } });
  assert.equal(log.status, 201);
  assert.equal(log.json.activity.team_member_id, me.json.user.id);

  // The owner cannot verify their own "acted"; another signed-in member can.
  const acted = { to_stage: 'acted', action_type: 'public_statement', action_summary: 'Said it', evidence_url: 'https://example.com/e', verified_by: 1 };
  const own = await request(`/api/stakeholders/${s.json.id}/stage`, { method: 'POST', token: analyst, body: acted });
  assert.equal(own.status, 422);
  assert.match(own.json.error, /second pair of eyes/);
  const checked = await request(`/api/stakeholders/${s.json.id}/stage`, { method: 'POST', token: founder, body: acted });
  assert.equal(checked.status, 200);
  assert.equal(checked.json.verified_by, 1);
});

test('admin-only actions are refused for team members', async () => {
  const analyst = jwt({ sub: 'u-analyst', email: 'analyst@example.com' });
  assert.equal((await request('/api/team', { method: 'POST', token: analyst, body: { name: 'Friend' } })).status, 403);
  assert.equal((await request('/api/export/stakeholders.csv', { token: analyst })).status, 403);
  assert.equal((await request('/api/import/stakeholders', { method: 'POST', token: analyst, body: { csv: 'name,segment' } })).status, 403);
  assert.equal((await request('/api/export/stakeholders.csv', { token: founder })).status, 200);
  // An admin cannot lock themselves out.
  const self = await request('/api/team/1', { method: 'PATCH', token: founder, body: { is_admin: false } });
  assert.equal(self.status, 422);
});

test('open sign-up: verified strangers join as guests until the window closes, then lose access', async () => {
  const soon = new Date(Date.now() + 3_600_000).toISOString().slice(0, 19).replace('T', ' ');
  process.env.OPEN_SIGNUP_UNTIL = soon;
  try {
    assert.equal((await request('/api/health')).json.open_signup_until, soon);
    const unverified = await request('/api/session', { token: jwt({ sub: 'u-guest0', email: 'guest0@example.com', emailVerified: false }) });
    assert.equal(unverified.status, 403);
    const guest = jwt({ sub: 'u-guest', email: 'guest@example.com', name: 'Guest' });
    const s = await request('/api/session', { token: guest });
    assert.equal(s.status, 200);
    assert.equal(s.json.user.is_admin, 0);
    assert.equal(s.json.user.access_until, soon);
    assert.equal((await request('/api/stakeholders', { token: guest })).status, 200);
    assert.equal((await request('/api/export/stakeholders.csv', { token: guest })).status, 403);
    // The window closes: no new guests, and existing guests are out.
    process.env.OPEN_SIGNUP_UNTIL = '';
    await db.query("UPDATE team_members SET access_until = '2000-01-01 00:00:00' WHERE email = 'guest@example.com'");
    const after = await request('/api/stakeholders', { token: guest });
    assert.equal(after.status, 403);
    assert.match(after.json.error, /guest access .* has ended/);
    assert.equal((await request('/api/session', { token: jwt({ sub: 'u-late', email: 'late@example.com' }) })).status, 403);
    // An admin can keep a guest on: clearing access_until restores access.
    const [{ id }] = await db.query("SELECT id FROM team_members WHERE email = 'guest@example.com'");
    assert.equal((await request(`/api/team/${id}`, { method: 'PATCH', token: founder, body: { access_until: '' } })).status, 200);
    assert.equal((await request('/api/stakeholders', { token: guest })).status, 200);
  } finally {
    process.env.OPEN_SIGNUP_UNTIL = '';
  }
});

test('guests see no contact details, cannot change contacts and cannot open the inbox', async () => {
  process.env.OPEN_SIGNUP_UNTIL = new Date(Date.now() + 3_600_000).toISOString().slice(0, 19).replace('T', ' ');
  try {
    const st = await request('/api/stakeholders', { method: 'POST', token: founder, body: { name: 'Contact Fund', segment: 'investor_institutional' } });
    await request(`/api/stakeholders/${st.json.id}/contacts`, { method: 'POST', token: founder, body: { name: 'Jo Example', role: 'CIO', email: 'jo@fund.example', phone: '+44 20 0000 0000', notes: 'Mobile on request' } });
    const member = await request(`/api/stakeholders/${st.json.id}`, { token: founder });
    assert.equal(member.json.contacts[0].email, 'jo@fund.example');

    const guest = jwt({ sub: 'u-guest2', email: 'guest2@example.com', name: 'Guest Two' });
    const seen = await request(`/api/stakeholders/${st.json.id}`, { token: guest });
    assert.equal(seen.status, 200);
    assert.equal(seen.json.contacts[0].name, 'Jo Example');
    assert.equal(seen.json.contacts[0].role, 'CIO');
    assert.equal(seen.json.contacts[0].email, undefined);
    assert.equal(seen.json.contacts[0].phone, undefined);
    assert.equal(seen.json.contacts[0].notes, undefined);
    assert.doesNotMatch(JSON.stringify(seen.json), /jo@fund\.example|0000 0000/);
    const team = await request('/api/team', { token: guest });
    assert.doesNotMatch(JSON.stringify(team.json), /founder@example\.com/);
    assert.equal((await request(`/api/stakeholders/${st.json.id}/contacts`, { method: 'POST', token: guest, body: { name: 'X' } })).status, 403);
    assert.equal((await request(`/api/contacts/${member.json.contacts[0].id}`, { method: 'PATCH', token: guest, body: { email: 'x@y.z' } })).status, 403);
    assert.equal((await request('/api/inbox', { token: guest })).status, 403);
    // Kept on by an admin, they become a full member and see details again.
    const [{ id }] = await db.query("SELECT id FROM team_members WHERE email = 'guest2@example.com'");
    await request(`/api/team/${id}`, { method: 'PATCH', token: founder, body: { access_until: '' } });
    assert.equal((await request(`/api/stakeholders/${st.json.id}`, { token: guest })).json.contacts[0].email, 'jo@fund.example');
  } finally {
    process.env.OPEN_SIGNUP_UNTIL = '';
  }
});

test('deactivated members lose access at once', async () => {
  const [{ id }] = await db.query("SELECT id FROM team_members WHERE email = 'analyst@example.com'");
  assert.equal((await request(`/api/team/${id}`, { method: 'PATCH', token: founder, body: { active: false } })).status, 200);
  assert.equal((await request('/api/meta', { token: jwt({ sub: 'u-analyst', email: 'analyst@example.com' }) })).status, 403);
});

test('auth proxy forwards to Neon Auth and returns the cookie for this app only', async () => {
  const r = await request('/api/auth/sign-in/email', { method: 'POST', body: { email: 'a@example.com', password: 'x' }, headers: { origin: 'https://crm.example', cookie: 'c=1' } });
  assert.equal(upstream.url, `${BASE}/sign-in/email`);
  assert.equal(upstream.opts.method, 'POST');
  assert.equal(upstream.opts.headers.origin, 'https://crm.example');
  assert.equal(upstream.opts.headers.cookie, 'c=1');
  assert.equal(JSON.parse(Buffer.from(upstream.opts.body).toString()).email, 'a@example.com');
  assert.equal(r.status, 200);
  assert.doesNotMatch(r.headers['set-cookie'][0], /Domain=/i);
  assert.match(r.headers['set-cookie'][0], /HttpOnly/);
  assert.equal((await request('/api/auth/x%2F..%2Fadmin')).status, 404);
});

test('on Vercel without Neon Auth configured, data is not served', async () => {
  process.env.VERCEL = '1';
  try {
    const h = makeHandler(db, { auth: { enabled: false } });
    const res = await new Promise((resolve) => {
      const r = { writeHead(s) { this.status = s; }, end() { resolve(this); } };
      h({ url: '/api/stakeholders', method: 'GET', headers: {} }, r);
    });
    assert.equal(res.status, 503);
  } finally {
    delete process.env.VERCEL;
  }
});

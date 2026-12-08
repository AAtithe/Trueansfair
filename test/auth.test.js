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
  fetchImpl: async (url, opts) => {
    upstream = { url, opts };
    if (url.endsWith('/change-password')) return new Response(JSON.stringify({ token: 't', user: { id: 'u-founder', email: 'founder@example.com' } }), { status: 200, headers: { 'content-type': 'application/json' } });
    return new Response('{"session":null}', { status: 200, headers: { 'content-type': 'application/json', 'set-cookie': '__Secure-neon-auth.session_token=abc; Domain=ep-test.neonauth.example; Path=/; HttpOnly; Secure; SameSite=None' } });
  },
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

test('schema version 12 upgrades a version 4 database in place: sign-in, pending messages, mail, Notion, guest access, Projects, meetings, access record', async () => {
  assert.equal(SCHEMA_VERSION, 12);
  const old = await openDb({ memory: true });
  await old.query('INSERT INTO team_members (name, email) VALUES (?, ?)', ['Kept', 'k@example.com']);
  await old.exec('ALTER TABLE team_members DROP COLUMN is_admin; ALTER TABLE team_members DROP COLUMN auth_sub; ALTER TABLE team_members DROP COLUMN access_until; DROP TABLE board_updates; DROP TABLE board_items; DROP TABLE board_groups; DROP TABLE boards; DROP TABLE notion_pages; DROP TABLE notion_links; DROP TABLE inbound_messages; DROP TABLE outreach_messages; DROP TABLE documents; DROP TABLE mail_mailboxes; ALTER TABLE activities DROP COLUMN meeting_id; ALTER TABLE tasks DROP COLUMN meeting_id; DROP TABLE meeting_stakeholders; DROP TABLE meeting_bots; DROP TABLE meeting_links; DROP TABLE meeting_oauth_states; DROP TABLE meetings; DROP TABLE member_events; ALTER TABLE team_members DROP COLUMN last_seen_at; ALTER TABLE team_members DROP COLUMN last_sign_in_at; ALTER TABLE team_members DROP COLUMN sign_in_count; ALTER TABLE team_members DROP COLUMN phone; ALTER TABLE team_members DROP COLUMN location; ALTER TABLE team_members DROP COLUMN bio; ALTER TABLE team_members DROP COLUMN updated_at');
  await old.query('UPDATE schema_meta SET version = 4');
  await migrate(old);
  const [m] = await old.query('SELECT name, is_admin, auth_sub, access_until FROM team_members');
  assert.deepEqual(m, { name: 'Kept', is_admin: 0, auth_sub: null, access_until: null });
  assert.equal((await old.query('SELECT version FROM schema_meta'))[0].version, 12);
  assert.equal((await old.query('SELECT sign_in_count FROM team_members'))[0].sign_in_count, 0);
  assert.equal((await old.query('SELECT COUNT(*)::int AS n FROM member_events'))[0].n, 0);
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

const events = async (id, event) => db.query('SELECT * FROM member_events WHERE team_member_id = ? AND event = ? ORDER BY id', [id, event]);

test('access record: sign-ins are logged per visit with IP and device, not per request', async () => {
  const [f] = await db.query("SELECT * FROM team_members WHERE email = 'founder@example.com'");
  assert.ok(f.last_sign_in_at, 'first sign-in sets last signed in');
  assert.equal((await events(f.id, 'first_sign_in')).length, 1);
  const count = f.sign_in_count;
  // Requests inside the visit gap are the same visit.
  await request('/api/meta', { token: founder, headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1', 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1' } });
  assert.equal((await db.query('SELECT sign_in_count FROM team_members WHERE id = ?', [f.id]))[0].sign_in_count, count);
  // Forty minutes quiet: the next request is a new visit, logged once even when requests arrive together.
  await db.query("UPDATE team_members SET last_seen_at = to_char(now() at time zone 'utc' - interval '40 minutes', 'YYYY-MM-DD HH24:MI:SS') WHERE id = ?", [f.id]);
  const ua = { 'x-forwarded-for': '203.0.113.7, 10.0.0.1', 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1' };
  await Promise.all([request('/api/meta', { token: founder, headers: ua }), request('/api/team', { token: founder, headers: ua })]);
  const visits = await events(f.id, 'signed_in');
  assert.equal(visits.length, 1);
  assert.equal(visits[0].ip, '203.0.113.7');
  assert.equal(visits[0].device, 'Safari on iPhone');
  assert.equal((await db.query('SELECT sign_in_count FROM team_members WHERE id = ?', [f.id]))[0].sign_in_count, count + 1);
  // Signing out logs it and makes the next request a new visit straight away.
  assert.equal((await request('/api/session/sign-out', { method: 'POST', token: founder, body: {} })).status, 200);
  assert.equal((await events(f.id, 'signed_out')).length, 1);
  await request('/api/meta', { token: founder });
  assert.equal((await events(f.id, 'signed_in')).length, 2);
  // The team list carries the record for the screens, never the sign-in binding.
  const team = (await request('/api/team', { token: founder })).json;
  const row = team.find((m) => m.id === f.id);
  assert.ok(row.last_sign_in_at && row.last_seen_at);
  assert.equal(row.auth_sub, undefined);
});

test('access record: refused sign-ins are logged, at most once every ten minutes', async () => {
  const [a] = await db.query("SELECT id FROM team_members WHERE email = 'analyst@example.com'");
  // The analyst was deactivated above and has tried once since.
  const before = (await events(a.id, 'sign_in_refused')).length;
  assert.ok(before >= 1);
  await request('/api/meta', { token: jwt({ sub: 'u-analyst', email: 'analyst@example.com' }) });
  assert.equal((await events(a.id, 'sign_in_refused')).length, before);
  // Both the impostor (another account using the analyst's email) and the inactive member are on record.
  const reasons = (await events(a.id, 'sign_in_refused')).map((e) => e.detail).join(' | ');
  assert.match(reasons, /already linked/);
  assert.match(reasons, /inactive/);
  // The deactivation itself is in the log, with the admin who did it.
  const [change] = (await events(a.id, 'member_updated')).filter((e) => /deactivated/.test(e.detail));
  assert.equal(change.actor_id, 1);
});

test('an admin sends a password reset code; members cannot; the send is logged', async () => {
  const add = await request('/api/team', { method: 'POST', token: founder, body: { name: 'Researcher', email: 'researcher@example.com', role: 'Research' } });
  assert.equal(add.status, 201);
  assert.equal((await events(add.json.id, 'member_added')).length, 1);
  const researcher = jwt({ sub: 'u-researcher', email: 'researcher@example.com' });
  assert.equal((await request('/api/session', { token: researcher })).status, 200);
  assert.equal((await request(`/api/team/1/password-reset`, { method: 'POST', token: researcher, body: {} })).status, 403);
  const r = await request(`/api/team/${add.json.id}/password-reset`, { method: 'POST', token: founder, body: {} });
  assert.equal(r.status, 200);
  assert.equal(upstream.url, `${BASE}/email-otp/send-verification-otp`);
  assert.deepEqual(JSON.parse(upstream.opts.body), { email: 'researcher@example.com', type: 'forget-password' });
  assert.equal(upstream.opts.headers.origin, 'https://crm.example');
  const [sent] = await events(add.json.id, 'password_reset_sent');
  assert.equal(sent.actor_id, 1);
  // A second click within two minutes is refused, so a member is not flooded with codes.
  assert.equal((await request(`/api/team/${add.json.id}/password-reset`, { method: 'POST', token: founder, body: {} })).status, 422);
});

test('members edit their own profile, not their access; the access log is for admins and the member only', async () => {
  const researcher = jwt({ sub: 'u-researcher', email: 'researcher@example.com' });
  const [{ id }] = await db.query("SELECT id FROM team_members WHERE email = 'researcher@example.com'");
  const p = await request('/api/me', { method: 'PATCH', token: researcher, body: { name: 'Researcher One', phone: '+44 20 7946 0000', location: 'London', bio: 'Holds the Nordic funds.', is_admin: true, email: 'x@example.com', role: 'Boss', team_member_id: 1 } });
  assert.equal(p.status, 200);
  assert.equal(p.json.id, id);
  assert.equal(p.json.name, 'Researcher One');
  assert.equal(p.json.location, 'London');
  assert.equal(p.json.is_admin, 0);
  assert.equal(p.json.email, 'researcher@example.com');
  assert.equal(p.json.role, 'Research');
  assert.match((await events(id, 'profile_updated'))[0].detail, /name, phone, location, bio/);
  assert.equal((await request('/api/me', { method: 'PATCH', token: researcher, body: { phone: 'call me' } })).status, 422);
  assert.equal((await request('/api/me', { method: 'PATCH', token: researcher, body: { name: '' } })).status, 422);
  // Own record: yes. Someone else's: no events. The team-wide log: admins only.
  assert.ok(Array.isArray((await request(`/api/team/${id}`, { token: researcher })).json.events));
  assert.equal((await request('/api/team/1', { token: researcher })).json.events, null);
  assert.ok((await request('/api/team/1', { token: founder })).json.events.length > 0);
  assert.equal((await request('/api/team/events', { token: researcher })).status, 403);
  const all = await request('/api/team/events', { token: founder });
  assert.equal(all.status, 200);
  assert.ok(all.json.some((e) => e.event === 'profile_updated' && e.member_name === 'Researcher One' && e.label === 'Profile updated'));
  assert.ok((await request('/api/team/events?event=signed_in', { token: founder })).json.every((e) => e.event === 'signed_in'));
});

test('password resets and changes made in Neon Auth are logged against the member as the proxy forwards them', async () => {
  const [{ id }] = await db.query("SELECT id FROM team_members WHERE email = 'researcher@example.com'");
  await request('/api/auth/email-otp/send-verification-otp', { method: 'POST', body: { email: 'Researcher@example.com', type: 'forget-password' }, headers: { 'x-forwarded-for': '198.51.100.4' } });
  const [asked] = await events(id, 'password_reset_requested');
  assert.equal(asked.ip, '198.51.100.4');
  await request('/api/auth/email-otp/reset-password', { method: 'POST', body: { email: 'researcher@example.com', otp: '123456', password: 'a long new phrase' } });
  assert.equal((await events(id, 'password_reset')).length, 1);
  // Nothing stored about the password itself.
  assert.doesNotMatch(JSON.stringify(await db.query('SELECT * FROM member_events')), /a long new phrase|123456/);
  // A verification code is not a reset; strangers leave no trace.
  const n = (await db.query('SELECT COUNT(*)::int AS n FROM member_events'))[0].n;
  await request('/api/auth/email-otp/send-verification-otp', { method: 'POST', body: { email: 'researcher@example.com', type: 'email-verification' } });
  await request('/api/auth/email-otp/send-verification-otp', { method: 'POST', body: { email: 'nobody@example.com', type: 'forget-password' } });
  assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM member_events'))[0].n, n);
  // A signed-in password change is matched by the user Neon Auth returns.
  await request('/api/auth/change-password', { method: 'POST', body: { currentPassword: 'x', newPassword: 'y', revokeOtherSessions: true } });
  const [changed] = await events(1, 'password_changed');
  assert.equal(changed.detail, 'Other devices signed out');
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

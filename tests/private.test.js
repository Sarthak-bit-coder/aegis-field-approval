// The private officer website: who gets in, who does not, and what an admin can do. No hosting needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuth, memory, LIMITS } from '../Module/Police app software/server/core.js';

const HOST = 'officers.example', PW = 'four plain words here', SECRET = 'k'.repeat(64);
function site() {
  let t = Date.parse('2026-12-11T06:00:00Z'); const store = memory(), auth = createAuth({ store, secret: SECRET, now: () => t });
  const req = (path, { cookie, body, origin = `https://${HOST}`, accept = 'text/html', method } = {}) => new Request(`https://${HOST}${path}`, { method: method ?? (body ? 'POST' : 'GET'), headers: { host: HOST, accept, ...(cookie && { cookie }), ...(body && { 'content-type': 'application/json', ...(origin && { origin }) }) }, ...(body && { body: JSON.stringify(body) }) });
  const post = async (body, cookie, more = {}) => { const r = await auth.account(req('/api/account', { body, cookie, ...more })), set = r.headers.get('set-cookie'); return { status: r.status, set, cookie: set?.split(';')[0], ...(await r.json()) }; };
  const admin = async () => (await post({ do: 'join', token: await auth.invite({ id: 'boss', name: 'Boss', role: 'admin', agency: 'Aegis', admin: true, by: 'setup' }), password: PW })).cookie;
  return { store, auth, req, post, admin, tick: (s) => { t += s * 1000; } };
}
const sam = { do: 'invite', id: 'Badge-4471', name: 'Sam', role: 'officer', agency: 'Example PD', checked: true };

test('signed out: every page, file and API is refused, and only the sign-in page opens', async () => {
  const { auth, req } = site();
  for (const p of ['/', '/index.html', '/fleet.html', '/admin.html', '/assets/app.js', '/fonts/InterVariable.woff2', '/api/drone-lookup', '/enter/../index.html', '/enter/other.js', '//enter/', '/%65nter/', '/Enter/', '/enter%2f..%2findex.html']) assert.ok([303, 401].includes((await auth.gate(req(p)))?.status), p);
  assert.equal((await auth.gate(req('/assets/app.js', { accept: '*/*' }))).status, 401);
  assert.match((await auth.gate(req('/?call=INC-4101'))).headers.get('location'), /^\/enter\/\?next=%2F%3Fcall%3DINC-4101$/);
  for (const p of ['/enter/', '/enter/enter.js', '/enter/enter.css', '/api/account']) assert.equal(await auth.gate(req(p)), null, p);
});

test('an invited officer joins once, signs in, and cannot use admin calls', async () => {
  const { auth, req, post, admin } = site(), boss = await admin();
  const { token } = await post(sam, boss); assert.match(token, /^[\w-]{43}$/);
  assert.equal((await post({ do: 'peek', token })).id, 'badge-4471');
  assert.equal((await post({ do: 'join', token, password: 'short' })).status, 400);
  assert.equal((await post({ do: 'join', token, password: 'badge-4471 is me' })).status, 400);
  const j = await post({ do: 'join', token, password: PW }); assert.equal(j.status, 200); assert.equal(j.role, 'officer');
  assert.match(j.set, /^__Host-aegis=.*HttpOnly; Secure; SameSite=Lax/);
  assert.equal((await post({ do: 'join', token, password: PW })).status, 404); // the link worked once
  assert.equal(await auth.gate(req('/', { cookie: j.cookie })), null);
  const s = await post({ do: 'signin', id: ' BADGE-4471 ', password: PW }); assert.equal(s.status, 200);
  for (const b of [{ do: 'list' }, { ...sam, id: 'friend' }, { do: 'reset', id: 'boss' }, { do: 'active', id: 'boss', on: false }]) assert.equal((await post(b, s.cookie)).status, 403, b.do);
  assert.equal((await post({ do: 'list' })).status, 403);
});

test('a forged, edited or old session is refused', async () => {
  const { auth, req, admin, tick } = site(), boss = await admin(), [p, sig] = boss.split('=')[1].split('.');
  const edited = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url')), exp: 9e9 })).toString('base64url');
  for (const c of [`__Host-aegis=${edited}.${sig}`, `__Host-aegis=${p}.`, `__Host-aegis=${p}`, `__Host-aegis=${p}.${sig}.x`, '__Host-aegis=a.b']) assert.ok(await auth.gate(req('/', { cookie: c })), c);
  assert.equal(await auth.gate(req('/', { cookie: boss })), null);
  tick(LIMITS.sessionS + 1); assert.ok(await auth.gate(req('/', { cookie: boss })));
  assert.throws(() => createAuth({ store: memory(), secret: undefined }), /SESSION_SECRET/); // no secret, no website
});

test('blocking ends open sessions, and a new password link ends the old ones', async () => {
  const { auth, req, post, admin, tick } = site(), boss = await admin(), join = await post({ do: 'join', token: (await post(sam, boss)).token, password: PW });
  assert.equal(await auth.gate(req('/', { cookie: join.cookie })), null);
  const { token } = await post({ do: 'reset', id: 'badge-4471' }, boss);
  assert.equal((await post({ do: 'active', id: 'badge-4471', on: false }, boss)).status, 200); tick(31);
  assert.ok(await auth.gate(req('/', { cookie: join.cookie }))); assert.equal((await post({ do: 'signin', id: 'badge-4471', password: PW })).status, 401);
  assert.equal((await post({ do: 'join', token, password: PW })).status, 404); // blocking kills a waiting link too
  await post({ do: 'active', id: 'badge-4471', on: true }, boss); tick(31); assert.ok(await auth.gate(req('/', { cookie: join.cookie })), 'an old session stays closed');
  const again = await post({ do: 'join', token: (await post({ do: 'reset', id: 'badge-4471' }, boss)).token, password: 'another plain phrase' }); assert.equal(again.role, 'officer');
  assert.equal((await post({ do: 'signin', id: 'badge-4471', password: PW })).status, 401);
  assert.equal((await post({ do: 'active', id: 'boss', on: false }, boss)).status, 400);
});

test('guessing locks the account, the lock ends, and unknown IDs get the same answer', async () => {
  const { post, admin, tick } = site(); await admin();
  const wrong = await post({ do: 'signin', id: 'boss', password: 'nope nope nope' }), none = await post({ do: 'signin', id: 'nobody-here', password: 'nope nope nope' });
  assert.deepEqual([wrong.status, wrong.error], [none.status, none.error]);
  for (let i = 1; i < LIMITS.tries; i++) await post({ do: 'signin', id: 'boss', password: 'nope nope nope' });
  assert.equal((await post({ do: 'signin', id: 'boss', password: PW })).status, 401);
  tick(LIMITS.lockS + 1); assert.equal((await post({ do: 'signin', id: 'boss', password: PW })).status, 200);
});

test('invitations: only for checked people with an allowed role, they run out, and other websites cannot send requests', async () => {
  const { store, post, admin, tick } = site(), boss = await admin();
  for (const b of [{ ...sam, checked: false }, { ...sam, role: 'admin' }, { ...sam, role: 'other' }, { ...sam, id: '../x' }, { ...sam, agency: ' ' }]) assert.equal((await post(b, boss)).status, 400);
  assert.equal((await post({ ...sam, id: 'boss' }, boss)).status, 409);
  for (const origin of ['https://evil.example', null]) assert.equal((await post(sam, boss, { origin })).status, 403);
  const a = await post(sam, boss), b = await post(sam, boss); assert.equal((await post({ do: 'peek', token: a.token })).status, 404); // a second link replaces the first
  tick(LIMITS.inviteS + 1); assert.equal((await post({ do: 'join', token: b.token, password: PW })).status, 404);
  for (const b of [{ do: 'constructor' }, { do: '__proto__' }, {}]) assert.equal((await post(b, boss)).status, 400);
  assert.ok(![...store.m.values()].join().includes(PW)); // the password itself is never stored
});

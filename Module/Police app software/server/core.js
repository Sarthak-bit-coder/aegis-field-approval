// Sign-in for the private officer website. Invite only: an admin adds a person after checking who they are, and that person picks their own
// password from a link that works once. Every page, file and API call goes through gate() on the server, so signed-out visitors get nothing
// but the sign-in page. Plain functions over a small store, so the tests run them with no hosting.
import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

export const ROLE_IDS = ['officer', 'responder', 'dispatcher'];
export const LIMITS = { sessionS: 12 * 3600, inviteS: 72 * 3600, tries: 8, lockS: 900, cacheMs: 50000, body: 4096 };
const COOKIE = '__Host-aegis', ID = /^[a-z0-9][a-z0-9_-]{2,19}$/;
// The only things a signed-out visitor can load. An allow list, so a new file is private until someone adds it here.
const OPEN = new Set(['/enter', '/enter/', '/enter/index.html', '/enter/enter.js', '/enter/enter.css', '/robots.txt', '/api/account', '/api/telegram']);

const sha = (s) => createHash('sha256').update(s).digest('hex');
const same = (a, b) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
const stretch = (password, salt) => new Promise((ok, no) => scrypt(password.normalize('NFKC'), salt, 32, { N: 32768, r: 8, p: 2, maxmem: 96 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k.toString('hex')))));
const text = (v, max) => (typeof v === 'string' && v.trim() && v.trim().length <= max ? v.trim() : null);
const low = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
const HEAD = { 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow' };
const json = (status, body, more = {}) => new Response(JSON.stringify(body), { status, headers: { ...HEAD, 'content-type': 'application/json', ...more } });
const pub = (u) => ({ id: u.id, name: u.name, role: u.role, agency: u.agency });

/** store: get(key), put(key, value), del(key), list(prefix) -> keys. secret: 32 random bytes or more, kept only on the server. */
export function createAuth({ store, secret, now = () => Date.now() }) {
  if (!(typeof secret === 'string' && secret.length >= 43)) throw new Error('SESSION_SECRET is missing or too short');
  const cache = new Map(), sec = () => Math.floor(now() / 1000);
  const mac = (s) => createHmac('sha256', secret).update(s).digest('base64url');
  const save = async (u) => { await store.put(`users/${u.id}`, u); cache.delete(u.id); };
  const fresh = (u, s) => !!u && u.active === true && u.v === s.v;

  const cookieFor = (u) => { const p = Buffer.from(JSON.stringify({ id: u.id, v: u.v, exp: sec() + LIMITS.sessionS })).toString('base64url'); return `${COOKIE}=${p}.${mac(p)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${LIMITS.sessionS}`; };
  function session(req) {
    const raw = (req.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1), [p, sig, extra] = (raw ?? '').split('.');
    if (!p || !sig || extra !== undefined || !same(sig, mac(p))) return null;
    try { const s = JSON.parse(Buffer.from(p, 'base64url')); return ID.test(s.id) && s.exp > sec() ? s : null; } catch { return null; }
  }
  /** The signed-in person, or null. exact skips the short memory, for anything that changes accounts. */
  async function who(req, exact = false) {
    const s = session(req); if (!s) return null;
    let c = cache.get(s.id);
    if (exact || !c || now() - c.at > LIMITS.cacheMs) { c = { at: now(), u: await store.get(`users/${s.id}`) }; cache.set(s.id, c); if (cache.size > 500) cache.delete(cache.keys().next().value); }
    return fresh(c.u, s) ? c.u : null;
  }

  /** Runs before every request. null: let it through. Otherwise the answer to send instead. */
  async function gate(req) {
    const url = new URL(req.url);
    if (OPEN.has(url.pathname) || await who(req)) return null;
    const page = req.method === 'GET' && (req.headers.get('accept') ?? '').includes('text/html');
    return page ? new Response(null, { status: 303, headers: { ...HEAD, location: `/enter/?next=${encodeURIComponent(url.pathname + url.search)}` } }) : json(401, { error: 'sign in first' });
  }

  async function invite({ id, name, role, agency, admin = false, reset = false, by }) {
    const token = randomBytes(32).toString('base64url');
    await store.put(`invites/${sha(token)}`, { id, name, role, agency, admin, reset, by, exp: sec() + LIMITS.inviteS });
    return token;
  }
  const invites = async () => (await Promise.all((await store.list('invites/')).map(async (k) => ({ k, i: await store.get(k) })))).filter((x) => x.i);
  const dropInvites = async (id) => { for (const { k, i } of await invites()) if (i.id === id) await store.del(k); };
  const open = async (token) => { const k = typeof token === 'string' && /^[\w-]{43}$/.test(token) ? `invites/${sha(token)}` : null, i = k && await store.get(k); return i && i.exp > sec() ? { k, i } : null; };

  const DO = {
    async signin(b) {
      const id = low(b.id), password = typeof b.password === 'string' ? b.password.slice(0, 200) : '', u = ID.test(id) ? await store.get(`users/${id}`) : null;
      const no = () => json(401, { error: `That ID and password do not match, or the account is locked. ${LIMITS.tries} wrong tries lock it for 15 minutes.` });
      const key = u ? `tries/${id}` : 'tries/_nobody'; // an unknown ID does the same reads and writes, so the time taken says nothing
      const t = await store.get(key) ?? { n: 0, at: 0 }, recent = sec() - t.at < LIMITS.lockS, locked = recent && t.n >= LIMITS.tries, live = !!u && u.active === true && !locked;
      if (!locked) await store.put(key, { n: (recent ? t.n : 0) + 1, at: sec() }); // the try is counted before the slow check, so a burst of parallel guesses cannot all slip under the limit
      const hash = await stretch(password, u?.salt ?? 'nobody');
      if (!live || !same(hash, u.hash)) return no();
      await store.del(key);
      return json(200, pub(u), { 'set-cookie': cookieFor(u) });
    },
    async peek(b) { const o = await open(b.token); return o ? json(200, { ...pub(o.i), reset: o.i.reset }) : json(404, { error: 'This invitation has run out or was already used. Ask your admin for a new one.' }); },
    async join(b) {
      const o = await open(b.token), pw = b.password;
      if (!o) return DO.peek(b);
      if (typeof pw !== 'string' || pw.length < 12 || pw.length > 200) return json(400, { error: 'Use a password of 12 to 200 characters.' });
      if (pw.toLowerCase().includes(o.i.id) || new Set(pw).size < 5) return json(400, { error: 'Pick a password that is harder to guess. Leave your ID out of it.' });
      const old = await store.get(`users/${o.i.id}`);
      if (old ? !o.i.reset || !old.active : o.i.reset) return json(409, { error: 'This invitation no longer matches an account. Ask your admin for a new one.' });
      const salt = randomBytes(16).toString('hex'), { id, name, role, agency, admin, by } = o.i;
      await store.del(o.k); // used up before the account opens
      const u = { ...(old ?? { id, name, role: admin ? 'admin' : role, agency, by, since: sec() }), salt, hash: await stretch(pw, salt), active: true, v: (old?.v ?? 0) + 1 };
      await save(u); await store.del(`tries/${id}`); await dropInvites(id);
      return json(200, pub(u), { 'set-cookie': cookieFor(u) });
    },
    async signout() { return json(200, { ok: true }, { 'set-cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` }); },
  };
  const ADMIN = {
    async list() {
      const users = (await Promise.all((await store.list('users/')).map((k) => store.get(k)))).filter(Boolean);
      return json(200, { users: users.map((u) => ({ ...pub(u), active: u.active, since: u.since, by: u.by })), invites: (await invites()).map(({ i }) => ({ ...pub(i), reset: i.reset, exp: i.exp, gone: i.exp <= sec() })) });
    },
    async invite(b, me) {
      const id = low(b.id), name = text(b.name, 40), agency = text(b.agency, 60);
      if (!ID.test(id)) return json(400, { error: 'The ID needs 3 to 20 letters, numbers or dashes.' });
      if (!name || !agency) return json(400, { error: 'Enter a name and an agency.' });
      if (!ROLE_IDS.includes(b.role)) return json(400, { error: 'Choose police officer, first responder or dispatcher.' });
      if (b.checked !== true) return json(400, { error: 'Check with the agency that this person works there, then tick the box.' });
      if (await store.get(`users/${id}`)) return json(409, { error: 'That ID already has an account.' });
      await dropInvites(id);
      return json(200, { token: await invite({ id, name, role: b.role, agency, by: me.id }) });
    },
    async reset(b, me) {
      const u = ID.test(low(b.id)) && await store.get(`users/${low(b.id)}`);
      if (!u || !u.active) return json(404, { error: 'No open account has that ID.' });
      await dropInvites(u.id);
      return json(200, { token: await invite({ ...pub(u), reset: true, by: me.id }) });
    },
    async cancel(b) { await dropInvites(low(b.id)); return json(200, { ok: true }); },
    async active(b, me) {
      const u = ID.test(low(b.id)) && await store.get(`users/${low(b.id)}`);
      if (!u || typeof b.on !== 'boolean') return json(404, { error: 'No account has that ID.' });
      if (u.id === me.id) return json(400, { error: 'You cannot block yourself.' });
      await save({ ...u, active: b.on, v: u.v + 1 }); if (!b.on) await dropInvites(u.id); // v + 1 ends every open session
      return json(200, { ok: true });
    },
  };

  /** A request that changes something: from our own page, small, and JSON. -> { body } or { error }. */
  async function body(req) {
    let from = null; try { from = new URL(req.headers.get('origin')).host; } catch { /* no origin */ }
    if (!from || from !== req.headers.get('host') || !(req.headers.get('content-type') ?? '').startsWith('application/json')) return { error: json(403, { error: 'this request came from another website' }) };
    const raw = await req.text(); let b;
    if (raw.length > LIMITS.body) return { error: json(413, { error: 'too long' }) };
    try { b = JSON.parse(raw); } catch { /* not JSON */ }
    return b && typeof b === 'object' ? { body: b } : { error: json(400, { error: 'bad request' }) };
  }
  /** GET: who am I. POST { do: ... }: everything else. */
  async function account(req) {
    if (req.method === 'GET') { const u = await who(req); return u ? json(200, pub(u)) : json(401, { error: 'sign in first' }); }
    if (req.method !== 'POST') return json(405, { error: 'not allowed' });
    const { error, body: b } = await body(req); if (error) return error;
    if (Object.hasOwn(DO, b.do ?? '')) return DO[b.do](b);
    if (!Object.hasOwn(ADMIN, b.do ?? '')) return json(400, { error: 'bad request' });
    const me = await who(req, true);
    return me?.role === 'admin' ? ADMIN[b.do](b, me) : json(403, { error: 'only an admin can do that' });
  }
  return { gate, account, who, invite, body };
}

export const memory = () => { const m = new Map(); return { m, get: async (k) => (m.has(k) ? JSON.parse(m.get(k)) : null), put: async (k, v) => { m.set(k, JSON.stringify(v)); }, del: async (k) => { m.delete(k); }, list: async (p) => [...m.keys()].filter((k) => k.startsWith(p)) }; };

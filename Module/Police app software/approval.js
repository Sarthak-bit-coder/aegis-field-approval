// Signed one-time approvals, exactly as firmware/PROTOCOL.md describes them. The same rules run in C++ on the dock
// (firmware/lib/aegis_core/src/rules.cpp); tests/parity.test.js keeps the numbers the same on both sides.
const enc = new TextEncoder();
const toHex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const LIMITS = { sub: 32, module: 24, drone: 24, incident: 24 }; // the dock's fixed buffers, one byte each kept for the end mark
export const MAX_VALID_S = 600, SKEW_S = 30, MAX_WINDOW_S = 300, WINDOW_S = 240, MIN_KEY = 16;

async function hmac(key, msg) {
  const k = await crypto.subtle.importKey('raw', typeof key === 'string' ? enc.encode(key) : key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
export const newNonce = () => toHex(crypto.getRandomValues(new Uint8Array(8)));
const plain = (s, max) => typeof s === 'string' && s.length > 0 && s.length < max && /^[\x20-\x7e]+$/.test(s) && !/["\\]/.test(s);

/** Build and sign an approval. Throws on a field the dock would refuse, so a bad approval is never issued. */
export async function signApproval({ sub, incident, module, drone, now, validS = MAX_VALID_S, win = WINDOW_S, nonce = newNonce() }, key) {
  for (const [k, v] of Object.entries({ sub, module, drone, incident })) if (!plain(v, LIMITS[k])) throw new Error(`${k} must be 1 to ${LIMITS[k] - 1} plain characters`);
  if (!Number.isInteger(win) || win < 1 || win > MAX_WINDOW_S) throw new Error(`win must be 1 to ${MAX_WINDOW_S} seconds`);
  const msg = JSON.stringify({ v: 1, sub, iat: now, exp: now + validS, win, nonce, incident, module, drone });
  return { msg, sig: await hmac(key, msg) };
}

/** Signature first, then the fields. Returns { code: null, body } or { code }. */
export async function openApproval(msg, sig, key) {
  if (typeof msg !== 'string' || !/^[0-9a-f]{64}$/.test(sig ?? '') || (key?.length ?? 0) < MIN_KEY) return { code: 'token_forged' };
  const want = await hmac(key, msg);
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff) return { code: 'token_forged' };
  let b; try { b = JSON.parse(msg); } catch { return { code: 'token_wrong' }; }
  const ok = b && b.v === 1 && Object.entries(LIMITS).every(([k, max]) => plain(b[k], max)) && /^[0-9a-f]{16}$/.test(b.nonce ?? '')
    && [b.iat, b.exp, b.win].every(Number.isInteger) && b.win >= 1 && b.win <= MAX_WINDOW_S && b.exp > b.iat && b.exp - b.iat <= MAX_VALID_S;
  return ok ? { code: null, body: b } : { code: 'token_wrong' };
}

/** The dock's whole check. used: Map of nonce to the second it was used. clock: { synced, now, bootEpoch }. */
export async function verifyApproval(msg, sig, key, expect, clock, used) {
  if (!clock.synced) return { code: 'clock_unknown' };
  const o = await openApproval(msg, sig, key);
  if (o.code) return o;
  const b = o.body;
  for (const [n, t] of used) if (clock.now - t > MAX_VALID_S + SKEW_S) used.delete(n);
  if (b.module !== expect.module || b.drone !== expect.drone || b.incident !== expect.incident || b.iat > clock.now + SKEW_S) return { code: 'token_wrong' };
  if (clock.now > b.exp + SKEW_S) return { code: 'token_expired' };
  if (b.iat < clock.bootEpoch || used.has(b.nonce)) return { code: 'token_replayed' };
  used.set(b.nonce, clock.now);
  return { code: null, body: b };
}

const LOW_BATT_MV = 3500;
/** The cartridge's own guard: its own key check, its own timer, closed by default (swap.cpp Cartridge). */
export class Cartridge {
  #until = 0; armed = false;
  /** lastIat: when the newest approval it took was signed. Anything signed then or earlier is refused, so it needs no clock and no list. */
  constructor(module, key, lastIat = 0) { this.module = module; this.key = key; this.lastIat = lastIat; }
  async arm(msg, sig, uptimeS, battMv = 4000) {
    this.armed = false;
    if (battMv < LOW_BATT_MV) return 'charge';
    const o = await openApproval(msg, sig, this.key);
    if (o.code) return o.code;
    if (o.body.module !== this.module) return 'token_wrong';
    if (o.body.iat <= this.lastIat) return 'token_replayed';
    this.lastIat = o.body.iat; this.armed = true; this.#until = uptimeS + o.body.win;
    return null;
  }
  mayRelease(uptimeS, battMv = 4000) {
    if (this.armed && (uptimeS >= this.#until || battMv < LOW_BATT_MV)) this.armed = false;
    return this.armed;
  }
  released() { this.armed = false; }
}

// Audit log of every approval, rejection and refusal: who, when, which incident, module and drone, and why.
// Each entry carries the hash of the one before it, so editing or removing an old entry is visible (verifyAudit).
// shortcut: the log lives in this browser's localStorage, and `sub` is typed in. Both are stand-ins. The real log is written by
// the relay, with `sub` taken from the agency sign-in, so a person at the keyboard cannot change either.
const KEY = 'aegis.audit.v1';
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

export const browserStore = () => ({
  get: () => JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '[]'),
  set: (rows) => globalThis.localStorage?.setItem(KEY, JSON.stringify(rows)),
  lock: (f) => (globalThis.navigator?.locks ? navigator.locks.request(KEY, f) : f()), // two tabs must not write over each other
});

export const memoryStore = () => { let rows = []; return { get: () => rows, set: (r) => { rows = r; } }; };

// Lot and agency are only in the hash when the entry has them, so logs written before they existed still check out.
const body = (e) => JSON.stringify([e.at, e.sub, e.incident, e.module, e.drone, e.result, e.reasons, e.warns, e.prev, ...(e.lot || e.agency ? [e.lot ?? '', e.agency ?? ''] : [])]);

/** armed, sent and released are the three flight buttons, simulated for now (drone-link.js). */
const RESULTS = ['requested', 'approved', 'rejected', 'refused', 'armed', 'sent', 'released'];
/** result: one of RESULTS. reasons: codes that blocked it. warns: codes that were allowed with a warning. */
export const appendAudit = (store, e) => (store.lock ? store.lock(() => append(store, e)) : append(store, e));
async function append(store, { at = new Date().toISOString(), sub, incident, module, drone, result, reasons = [], warns = [], lot, agency }) {
  if (!sub || !String(sub).trim()) throw new Error('an officer id is required');
  if (!RESULTS.includes(result)) throw new Error(`result must be one of ${RESULTS.join(', ')}`);
  const rows = store.get(), prev = rows.length ? rows.at(-1).hash : '';
  const e = { at, sub: String(sub).trim(), incident, module, drone, result, reasons, warns, ...(lot && { lot }), ...(agency && { agency }), prev };
  e.hash = await sha(body(e));
  store.set([...rows, e]);
  return e;
}

/** { ok: true } or { ok: false, brokenAt: index } for the first entry whose hash or link is wrong. */
export async function verifyAudit(rows) {
  let prev = '';
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].prev !== prev || rows[i].hash !== (await sha(body(rows[i])))) return { ok: false, brokenAt: i };
    prev = rows[i].hash;
  }
  return { ok: true };
}

export const toCsv = (rows) => ['at,officer,incident,module,lot,agency,drone,result,reasons,warnings',
  ...rows.map((e) => [e.at, e.sub, e.incident, e.module, e.lot, e.agency, e.drone, e.result, e.reasons.join(' '), e.warns.join(' ')].map((v) => `"${String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`).join(','))].join('\n');

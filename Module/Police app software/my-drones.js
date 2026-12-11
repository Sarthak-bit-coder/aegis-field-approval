// Drones a police team adds for itself. A lookup fills the form, a person checks every figure against the maker's page and confirms it,
// and only then does the drone join the recommendations. shortcut: kept in this browser. A real build keeps them on the agency's server.
import { DRONES, roomG } from './catalog.js';
import { withSaddle } from '../../src/data/fleet.js';
import { LINKS } from './drone-link.js';

const KEY = 'aegis.drones.v1';
/** Our mount with the universal saddle, from the slicer and estimates (cad/DRONE-FIT.md). Never weighed. */
export const MOUNT_G = withSaddle('p-saddle-any');

// What we read on the makers' own pages in December 2026. null: the maker's page did not say, so a person must fill it in.
const K = (name, massG, mtowG, payloadG, speedMs, hoverMin, maxWindMs, size, link, url, note = '') => ({ name, massG, mtowG, payloadG, speedMs, hoverMin, maxWindMs, size, link, url, note });
// The DJI link flies drones kept in a DJI dock, so the two that have none start with the maker's own app.
export const KNOWN = [
  K('DJI Matrice 30T', 3770, 4069, null, 23, 36, 12, '470 x 585 x 215 mm', 'dji', 'https://enterprise.dji.com/matrice-30/specs'),
  K('DJI Matrice 350 RTK', 6470, 9200, 2700, 23, 55, 12, '810 x 670 x 430 mm', 'hand', 'https://enterprise.dji.com/matrice-350-rtk/specs', 'The minutes are flight time, not hover.'),
  K('DJI Matrice 400', 9740, 15800, 6000, 25, 53, 12, '980 x 760 x 480 mm', 'hand', 'https://enterprise.dji.com/matrice-400/specs', 'The payload is at sea level and drops with height. The wind limit is for takeoff and landing.'),
  K('Autel EVO Max 4T', 1620, 1999, null, 23, 38, 12, '', 'hand', 'https://auteldrones.com/products/evo-max-4t', 'The wind limit is for takeoff and landing.'),
  K('Autel EVO II Dual 640T', 1137, 2000, null, 20, null, 17, '', 'hand', 'https://dronexl.co/2020/12/15/dji-mavic-2-enterprise-advanced-versus-autel-evo-ii-dual-640t', 'NOT confirmed: the takeoff limit is the older version\'s, from a news article. Ask Autel before you rely on it.'),
  K('DJI Matrice 210 V2', 4800, 6140, 1340, 20.5, 34, 12, '883 x 886 x 398 mm', 'hand', 'https://www.dji.com/support/product/matrice-200-series-v2', 'No longer made. The minutes are flight time, not hover.'),
  K('DJI Matrice 300 RTK', null, null, 2700, null, null, null, '', 'hand', 'https://www.heliguy.com/blogs/posts/dji-drone-payload-compatibility-and-maximum-payload-capacity-guide/', 'The payload limit is a dealer\'s figure. Check it with DJI.'),
  K('Freefly Astro', null, null, 1500, null, null, null, '', 'mavlink', 'https://freeflysystems.com/knowledge-base/what-is-the-maximum-payload-capacity-of-astro'),
  K('Freefly Astro Max', null, 8700, 3000, null, 39, null, '', 'mavlink', 'https://freeflysystems.com/astro/specs', 'The minutes are flight time, not hover. The takeoff limit drops with height.'),
  K('Inspired Flight IF800', null, null, 3000, null, null, null, '', 'hand', 'https://measur.ca/products/inspired-flight-if800', 'The payload limit is a dealer\'s figure, 1,500 g in normal use.'),
  K('Draganfly Commander 3XL', null, null, 9979, null, 50, null, '', 'hand', 'https://draganfly.com/commander-3-xl/', 'The minutes are flight time, not hover.'),
  K('Holybro X500 V2 kit', null, null, 1000, null, 18, null, '', 'mavlink', 'https://docs.holybro.com/drone-development-kit/px4-development-kit-x500v2', 'Weigh yours with its battery: the page gives 610 g for the kit.'),
  K('Parrot ANAFI USA', 500, 644, null, 14.7, 32, 14.7, '', 'parrot', 'https://www.parrot.com/en/drones/anafi-usa/technical-specifications', 'The minutes are flight time, not hover.'),
  K('BRINC Responder', null, null, null, null, 42, null, '', 'brinc', 'https://brincdrones.com/responder/', 'We found flight time only. Ask BRINC for the rest.'),
];
const plain = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const known = (name) => { const n = plain(name); return n.length < 3 ? null : KNOWN.find((k) => plain(k.name) === n) ?? (KNOWN.filter((k) => plain(k.name).includes(n)).length === 1 ? KNOWN.find((k) => plain(k.name).includes(n)) : null); };

// field: [label, unit, lowest, highest]. The limits only catch typing mistakes and silly answers.
export const FIELDS = {
  massG: ['Weight ready to fly', 'g', 100, 60000], mtowG: ['Most it may weigh at takeoff', 'g', 150, 100000], payloadG: ["Maker's payload limit, if any", 'g', 0, 60000],
  speedMs: ['Top speed', 'm/s', 1, 60], hoverMin: ['Minutes in the air', 'min', 1, 240], maxWindMs: ['Wind limit', 'm/s', 1, 30],
};
const num = (v) => (v === null || v === undefined || String(v).trim() === '' ? null : Number(v));

/** Room for a module: the smaller of spare takeoff weight and the maker's own limit, less the 20 % we keep back and our mount. Can be below zero. */
export const roomFor = (d) => roomG(Math.min(d.mtowG - d.massG, d.payloadG ?? Infinity), MOUNT_G);

/** The form's answers -> { drone } or { errors }. */
export function makeDrone(f, n = 1) {
  const errors = [], v = {}, name = String(f.name ?? '').trim();
  if (name.length < 2 || name.length > 40) errors.push('Give the drone a name of 2 to 40 characters.');
  for (const [k, [label, unit, lo, hi]] of Object.entries(FIELDS)) {
    v[k] = num(f[k]);
    if (v[k] === null ? k !== 'payloadG' : !(v[k] >= lo && v[k] <= hi)) errors.push(`${label}: enter a number from ${lo} to ${hi} ${unit}.`);
  }
  if (v.mtowG !== null && v.massG !== null && v.mtowG <= v.massG) errors.push('The takeoff limit must be more than the weight.');
  const at = { lat: num(f.lat), lon: num(f.lon) };
  if (at.lat === null || at.lon === null || !(Math.abs(at.lat) <= 90 && Math.abs(at.lon) <= 180)) errors.push('Enter where the drone is kept, as latitude and longitude.');
  if (!DRONES.some((d) => d.dock === f.dock)) errors.push('Choose the dock it uses.');
  if (!Object.hasOwn(LINKS, f.link ?? '')) errors.push('Choose the app that flies it.');
  const auto = f.confirmed !== true && typeof f.auto === 'string' && f.auto.trim() ? f.auto.trim().slice(0, 60) : ''; // added without a person: flagged until one checks
  if (f.confirmed !== true && !auto) errors.push("Check the figures on the maker's page and tick the box.");
  if (errors.length) return { errors };
  const marginG = v.mtowG - v.massG;
  return { drone: { id: `OWN-${n}`, own: true, name, dock: f.dock, link: f.link, at, size: String(f.size ?? '').trim().slice(0, 60), ...v, marginG, ...(v.payloadG !== null && { attachG: v.payloadG }), bracketG: MOUNT_G, limitG: roomFor(v),
    ...(auto && { unchecked: true, auto }),
    src: auto ? `figures read by ${auto}, not checked by a person yet` : `figures confirmed by ${String(f.by ?? '').trim().slice(0, 31) || 'a person'}, not tested by us`, url: /^https:\/\/[^\s"<>]{4,200}$/.test(f.url ?? '') ? f.url : '' } };
}

const good = (d) => { const r = makeDrone({ ...d, lat: d?.at?.lat, lon: d?.at?.lon, confirmed: !d?.unchecked }, 1); return !!r.drone && /^OWN-\d{1,4}$/.test(d.id) && { ...r.drone, id: d.id, src: typeof d.src === 'string' ? d.src : r.drone.src }; };
/** Saved drones are worked out again from their figures, so an edited limit in storage changes nothing. */
export function myDrones(local = globalThis.localStorage) {
  try { const a = JSON.parse(local?.getItem(KEY) ?? '[]'); return Array.isArray(a) ? a.map((d) => d && good(d)).filter(Boolean).slice(0, 20) : []; } catch { return []; }
}
export function addDrone(f, local = globalThis.localStorage) {
  const all = myDrones(local), r = makeDrone(f, Math.max(0, ...all.map((d) => Number(d.id.slice(4)))) + 1);
  if (r.errors) return r;
  if (all.length >= 20) return { errors: ['Twenty drones is the most this demo keeps. Remove one first.'] };
  if ([...DRONES, ...all].some((d) => plain(d.name) === plain(r.drone.name))) return { errors: ['There is already a drone with that name. Add its number, such as "M30T unit 2".'] };
  local.setItem(KEY, JSON.stringify([...all, r.drone]));
  return r;
}
/** A person has looked at the figures of a drone that was added automatically. */
export const confirmDrone = (id, by, local = globalThis.localStorage) => local.setItem(KEY, JSON.stringify(myDrones(local).map((d) => { if (d.id !== id || !d.unchecked) return d; const { unchecked, auto, ...x } = d; return { ...x, src: `figures confirmed by ${String(by ?? '').trim().slice(0, 31) || 'a person'}, not tested by us` }; })));
export const removeDrone = (id, local = globalThis.localStorage) => local.setItem(KEY, JSON.stringify(myDrones(local).filter((d) => d.id !== id)));
export const allDrones = (local) => [...DRONES, ...myDrones(local)];

/** Looks a drone up: our own checked list first, then the AI on the server, which searches the web. -> { spec, how } or { reason }. Never saves. */
export async function lookUp(name, fetchImpl = globalThis.fetch, url = '/api/drone-lookup') {
  const k = known(name);
  if (k) return { spec: k, how: 'list' };
  try {
    const r = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) }), j = await r.json().catch(() => ({}));
    if (r.ok && j.spec && typeof j.spec === 'object') return { spec: j.spec, how: 'ai' };
    return { reason: r.status === 503 || r.status === 404 || r.status === 405 ? 'This drone is not in our list, and the AI search is not set up on this site yet. Type the figures from the maker\'s page.' : `${j.error ?? 'The search failed'}. Type the figures from the maker's page.` };
  } catch { return { reason: "Could not reach the search. Type the figures from the maker's page." }; }
}

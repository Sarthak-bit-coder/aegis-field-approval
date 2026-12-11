// Fleet readiness: every module on every drone, the agency's warn-or-block rules, and which drone and module to send.
// Pure functions (no page, no clock unless you pass `today`), so Node tests can run them. A check result has the same shape as a
// `passport` message in firmware/PROTOCOL.md, and uses the codes in firmware/reason-codes.json.
import { MIN_CHARGE, TYPES } from '../../src/practice/logic.js';
import { CHARGE_PCT_PER_MIN } from '../../src/practice/dock.js';
import { DRONES, KITS, stock, weightClass } from './catalog.js';

export { DRONES, stock, weightClass };

// Only expiry and low charge may be set to warn. Everything else (mass, seating, token faults) always blocks.
export const DEFAULT_POLICY = { expiry: 'block', charge: 'block', minCharge: MIN_CHARGE, warnCharge: 20 };

export function checkPolicy(p) {
  const errors = [];
  for (const k of ['expiry', 'charge']) if (!['warn', 'block'].includes(p?.[k])) errors.push(`${k} must be "warn" or "block"`);
  if (!Number.isInteger(p?.minCharge) || p.minCharge < 1 || p.minCharge > 100) errors.push('minCharge must be a whole number from 1 to 100');
  if (!Number.isInteger(p?.warnCharge) || p.warnCharge < 0 || p.warnCharge > (p?.minCharge ?? 0)) errors.push('warnCharge must be a whole number from 0 up to minCharge');
  return { ok: !errors.length, errors };
}

const lastDay = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)); }; // a passport is valid through its expiry month
const dayMs = 86400000;
const toDay = (iso) => new Date(`${iso}T00:00:00Z`);
export const daysToExpiry = (expires, today) => Math.round((lastDay(expires) - toDay(today)) / dayMs);
export const rechargeMin = (charge) => (charge === null || charge >= 100 ? 0 : Math.ceil((100 - charge) / CHARGE_PCT_PER_MIN));

/** One module on one drone under the agency's rules. severity per check: ok, warn or block. */
export function checkPair(m, drone, policy = DEFAULT_POLICY, today) {
  const days = daysToExpiry(m.expires, today);
  const mass = { code: 'mass', ok: m.grams < drone.limitG, detail: `${m.grams} g ${m.grams < drone.limitG ? 'under' : 'over'} ${drone.limitG} g (${drone.name}, ${drone.src})` };
  const expiry = { code: 'expiry', ok: days >= 0, detail: days >= 0 ? `expires ${m.expires}, ${days} days left` : `expired ${m.expires}, ${-days} days ago` };
  const charge = m.lite ? { code: 'charge', ok: true, detail: 'no battery to charge' } : { code: 'charge', ok: m.charge >= policy.minCharge, detail: `${m.charge} %, minimum ${policy.minCharge} %` };
  const seat = m.lite ? { code: 'seat', ok: true, detail: 'no seat switch, so the tag reader and the scale check it' } : { code: 'seat', ok: !!m.seated, detail: m.seated ? 'seat switch closed' : 'not seated' };
  mass.severity = mass.ok ? 'ok' : 'block';
  expiry.severity = expiry.ok ? 'ok' : policy.expiry;
  charge.severity = charge.ok ? 'ok' : policy.charge === 'warn' && m.charge >= policy.warnCharge ? 'warn' : 'block';
  seat.severity = seat.ok ? 'ok' : 'block';
  const checks = [mass, expiry, charge, seat, ...(drone.unchecked ? [{ code: 'unchecked_figures', ok: false, severity: 'warn', detail: `nobody has checked the ${drone.name}'s figures yet` }] : [])], bad = checks.filter((c) => !c.ok);
  const verdict = bad.some((c) => c.severity === 'block') ? 'blocked' : bad.length ? 'warn' : 'go';
  return { module: m.id, drone: drone.id, verdict, checks, reasons: bad.map((c) => c.code) };
}

const usable = (drones) => drones.filter((d) => !d.cadOnly);

/** The readiness grid: one row per module, one cell per drone you can launch, plus days left and minutes to full charge. */
export function scorecard(modules = stock(), drones = DRONES, policy = DEFAULT_POLICY, today) {
  return modules.map((m) => ({
    module: m, days: daysToExpiry(m.expires, today), rechargeMin: rechargeMin(m.charge),
    cells: usable(drones).map((d) => checkPair(m, d, policy, today)),
  }));
}

const km = (a, b) => { // haversine, kilometres
  const R = 6371, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

// Flight planning figures, all ours: 10 minutes over the scene and 20 % of the battery kept back.
export const PLAN = { sceneMin: 10, reserve: 0.2 };
/** Hover minutes with a load. Ideal hover power grows with mass to the power 1.5 (docs/PAYLOAD-RESEARCH.md), so treat it as a rough guide. */
export const enduranceMin = (drone, loadG) => drone.hoverMin * (drone.massG / (drone.massG + drone.bracketG + loadG)) ** 1.5;

// What matters for each kind of call, adding up to 1. Our judgement, shown on the page so a person can disagree.
export const PRIORITIES = {
  BLD: { time: 0.5, kit: 0.3, margin: 0.1, stay: 0.1, why: 'heavy bleeding: minutes matter, and so does having a tourniquet' },
  NAL: { time: 0.7, kit: 0.1, margin: 0.1, stay: 0.1, why: 'not breathing: the first dose has to arrive fast' },
  FLT: { time: 0.5, kit: 0.3, margin: 0.1, stay: 0.1, why: 'in the water: fast, with something that holds a person up' },
  COM: { time: 0.2, kit: 0.2, margin: 0.1, stay: 0.5, why: 'cut off from help: staying overhead matters more than seconds' },
};
const OTHER = { time: 0.5, kit: 0.2, margin: 0.15, stay: 0.15, why: 'no special priority set for this module type' };

/** One flight: seconds to the scene, minutes it can stay there, grams spare. */
export function flight(m, drone, at) {
  const dist = at ? km(drone.at, at) : 0, toSceneS = dist * 1000 / drone.speedMs, total = enduranceMin(drone, m.grams);
  return { km: dist, toSceneS, stayMin: total * (1 - PLAN.reserve) - 2 * toSceneS / 60, spareG: drone.limitG - m.grams };
}

/**
 * Which drone and module to send. Rules first: a blocked pair, or one that cannot get there, stay and return, is never offered,
 * and a clean pair always beats a warned one. Then a score from 0 to 1 by what matters for this kind of call. A module is only
 * paired with the drone at its own dock; a module with no dock goes with any drone. `at` is the incident { lat, lon } or null.
 */
export function matchFleet({ type, at = null }, modules = stock(), drones = DRONES, policy = DEFAULT_POLICY, today) {
  const pairs = [], refused = [], w = PRIORITIES[type] ?? OTHER;
  for (const m of modules.filter((x) => x.type === type)) {
    for (const d of usable(drones)) {
      if (m.dock && d.dock && m.dock !== d.dock) continue;
      const r = { ...checkPair(m, d, policy, today), kit: m.kit ?? 'standard', lite: !!m.lite, grams: m.grams };
      if (r.verdict === 'blocked') { refused.push(r); continue; }
      const f = flight(m, d, at);
      if (f.stayMin < PLAN.sceneMin) { refused.push({ ...r, verdict: 'blocked', reasons: ['range'] }); continue; }
      pairs.push({ ...r, ...f, days: daysToExpiry(m.expires, today) });
    }
  }
  const fastest = Math.min(...pairs.map((p) => p.toSceneS)), longest = Math.max(...pairs.map((p) => p.stayMin)), most = Math.max(...pairs.map((p) => p.spareG));
  for (const p of pairs) {
    p.parts = { time: (fastest + 30) / (p.toSceneS + 30), kit: p.lite ? 0.25 : p.kit === 'light' ? 0.5 : 1, // Lite: someone must be there, and able, to open it
      margin: p.spareG / most, stay: p.stayMin / longest }; // 30 s: launch and settle, so a few metres do not decide it
    p.score = ['time', 'kit', 'margin', 'stay'].reduce((s, k) => s + w[k] * p.parts[k], 0);
  }
  const rank = { go: 0, warn: 1 };
  pairs.sort((a, b) => rank[a.verdict] - rank[b.verdict] || b.score - a.score || a.days - b.days || a.module.localeCompare(b.module)); // equal: use the stock that expires first
  const best = pairs[0] ?? null, other = pairs.find((p) => best && p.drone !== best.drone) ?? null;
  return { best, alternatives: pairs.slice(1), refused, priority: w, why: best ? explain(type, best, other, w, drones) : '' };
}

const mins = (s) => (s < 90 ? `${Math.round(s)} s` : `${(s / 60).toFixed(1)} min`);
const contents = (type, kit) => KITS[type]?.[kit];

/** Plain sentences: what this choice gains over the other drone, and what it gives up. */
export function explain(type, best, other, w, drones = DRONES) {
  const name = (id) => drones.find((d) => d.id === id)?.name ?? id, out = [`What matters here: ${w.why}.`], k = contents(type, best.kit);
  if (k) out.push(`The ${best.kit} ${(TYPES[type] ?? type).toLowerCase()} kit carries ${k.has}${k.lacks ? ` (${k.lacks})` : ''}.`);
  if (best.lite) out.push('It is a Lite module: the drone must land, and someone there opens the strap by hand.');
  if (!other) return [...out, `No other drone can take this call right now.`].join(' ');
  const gain = [], cost = [], dt = other.toSceneS - best.toSceneS, ds = best.stayMin - other.stayMin, o = contents(type, other.kit);
  if (Math.abs(dt) >= 1) (dt > 0 ? gain : cost).push(`arrives ${mins(Math.abs(dt))} ${dt > 0 ? 'sooner' : 'later'}`);
  if (Math.abs(ds) >= 1) (ds > 0 ? gain : cost).push(`can stay ${Math.abs(ds).toFixed(0)} min ${ds > 0 ? 'longer' : 'less'}`);
  if (best.kit !== other.kit && o && k) (best.kit === 'standard' ? gain : cost).push(best.kit === 'standard' ? `brings the fuller kit` : `brings less than the other kit (${o.has})`);
  out.push(`Compared with the ${name(other.drone)}, the ${name(best.drone)} ${gain.join(' and ') || 'scores about the same'}${cost.length ? `, but ${cost.join(' and ')}` : ''}.`);
  return out.join(' ');
}

/** Things to look at, worst first. Facts about the stock, whatever the policy says. */
export function alerts(modules = stock(), policy = DEFAULT_POLICY, today) {
  const out = [];
  for (const m of modules) {
    const days = daysToExpiry(m.expires, today);
    if (days < 0) out.push({ level: 'bad', module: m.id, text: `${m.id} expired ${-days} days ago (${m.expires})` });
    else if (days <= 30) out.push({ level: 'warn', module: m.id, text: `${m.id} expires in ${days} days (${m.expires})` });
    if (!m.lite && m.charge < policy.minCharge) out.push({ level: m.charge >= policy.warnCharge && policy.charge === 'warn' ? 'warn' : 'bad', module: m.id, text: `${m.id} is at ${m.charge} % charge, minimum ${policy.minCharge} %; full in about ${rechargeMin(m.charge)} min` });
    if (!m.lot || !m.agency) out.push({ level: 'warn', module: m.id, text: `${m.id} has no ${!m.lot ? 'lot number' : 'dispensing agency'}, so a recall or a medical review cannot trace it` });
    if (!m.lite && !m.seated) out.push({ level: 'bad', module: m.id, text: `${m.id} is not seated` });
  }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'bad' ? -1 : 1));
}

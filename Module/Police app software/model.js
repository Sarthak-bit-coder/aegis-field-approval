// Scored field model, built on top of the main app's suggestion model. It never creates a suggestion the keyword layer
// would not make (the layer's abstain rule stands). It adds: how well the live context backs the call (confidence and notes),
// whether the module is ready, and a flight go or no-go from the weather. Pure functions, so tests run with no network.
import { recommend, pickModule, TYPES, MODULES } from '../../src/practice/logic.js';
import { RESEARCH } from '../../src/practice/layer.js';
import { SPECS as S } from '../../src/data/specs.js';

/** go: true, false, or null when there is no weather to judge. */
export function flightCheck(weather, f = S.flight) {
  if (!weather) return { go: null, reasons: ['No weather data. Check wind and rain by hand before launch.'] };
  const r = [];
  if (weather.windMs > f.maxWindMs) r.push(`Wind ${weather.windMs.toFixed(1)} m/s is over the ${f.maxWindMs} m/s limit`);
  if (weather.gustMs > f.maxGustMs) r.push(`Gusts ${weather.gustMs.toFixed(1)} m/s are over the ${f.maxGustMs} m/s limit`);
  if (weather.precipMmH > f.maxPrecipMmH) r.push(`Rain ${weather.precipMmH.toFixed(1)} mm/h is over the ${f.maxPrecipMmH} mm/h limit`);
  if (weather.tempC < f.minTempC) r.push(`${weather.tempC.toFixed(0)} C is under the ${f.minTempC} C limit`);
  if (weather.tempC > f.maxTempC) r.push(`${weather.tempC.toFixed(0)} C is over the ${f.maxTempC} C limit`);
  return { go: r.length === 0, reasons: r.length ? r : ['Weather is inside the limits.'] };
}

const LEVELS = ['low', 'medium', 'high'];

/** ctx: result of web.fetchContext, or null when offline or switched off. */
/** ready: the cartridge the fleet rules picked (or null), for a page that knows the whole fleet. Left out: the practice dock decides. */
/** chosen: the module type a person picked, which always beats the suggestion. Every later check still applies. */
export function assess({ text, ctx = null, today, ready, chosen: own } = {}) {
  const said = recommend(String(text ?? '')), flight = flightCheck(ctx?.weather);
  const r = TYPES[own] ? { abstain: false, type: own, scores: said.scores, research: RESEARCH[own], runnerUp: null, evidence: said.scores.find((s) => s.type === own)?.hits ?? [] } : said;
  if (r.abstain) return { abstain: true, reason: r.reason, flight, notes: [], ranking: [], canApprove: false };
  let level = r.evidence.length >= 3 ? 2 : 1;
  const notes = [], t = ctx?.terrain;
  if (r.type === 'FLT' && t) {
    if (t.waterM !== null && t.waterM <= 300) { notes.push(`Water found ${t.waterM} m from the location: supports flotation.`); level = Math.min(2, level + 1); }
    else if (t.waterM === null) { notes.push(`The call mentions water but none was found within ${t.radiusM} m: confirm the location.`); level = Math.max(0, level - 1); }
    else notes.push(`Nearest water is ${t.waterM} m away.`);
  }
  if (r.type === 'FLT' && ctx?.waves != null) notes.push(`Wave height ${ctx.waves.toFixed(1)} m.`);
  if (t && t.open === 0) notes.push(`No open ground found within ${t.radiusM} m: pick a drop spot on camera.`);
  const chosen = ready === undefined ? pickModule(r.type, MODULES, today).chosen : ready(r.type);
  if (!chosen) notes.push(`No ready ${TYPES[r.type]} module: nothing to launch.`);
  const ranking = r.scores.filter((s) => s.hits.length).map((s) => ({ type: s.type, evidence: s.hits.length }));
  return { abstain: false, byPerson: !!TYPES[own], suggested: said.abstain ? null : said.type, type: r.type, name: TYPES[r.type], evidence: r.evidence, runnerUp: r.runnerUp, research: r.research,
    confidence: LEVELS[level], notes, ranking, flight, module: chosen?.id ?? null, canApprove: !!chosen && flight.go !== false };
}

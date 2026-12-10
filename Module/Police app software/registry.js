// Module registry: plug a new module type into the field app. Base modules come from the main app (logic.js, layer.js, specs,
// params). A new module adds its keywords, research note, payload mass and passports, and must fit the real limits:
// a free carousel slot, the drone's mass limit, and no keyword already owned by another module.
// shortcut: it adds to the shared in-page lists, so a registration lasts until the page reloads; persist definitions if they must survive.
import { MODULES, TYPES } from '../../src/practice/logic.js';
import { maxLimitG } from './catalog.js';
import { LEXICON, RESEARCH } from '../../src/practice/layer.js';
import { SPECS as S } from '../../src/data/specs.js';
import { P } from '../../src/params.js';
import { moduleMassG, shellG, elecG } from '../../src/practice/mass.js';

// Public reference article per module type (Wikipedia page title), shown beside the research note.
export const REFERENCE = { BLD: 'Tourniquet', NAL: 'Naloxone', COM: 'Walkie-talkie', FLT: 'Lifebuoy' };

/** def: { type, name, keywords[], research, payloadG, reference?, replaces? (passport id to swap out), modules: [{ id, expires 'YYYY-MM', charge }] } -> { ok, errors, grams }. Changes nothing. */
export function checkModuleDef(def) {
  const e = [];
  const d = def && typeof def === 'object' ? def : {};
  if (!/^[A-Z]{3}$/.test(d.type ?? '')) e.push('type must be three capital letters, like HYP');
  else if (TYPES[d.type]) e.push(`type ${d.type} already exists`);
  if (typeof d.name !== 'string' || d.name.trim().length < 3) e.push('name is required');
  const kws = Array.isArray(d.keywords) ? d.keywords : [];
  if (kws.length < 2) e.push('give at least two keywords');
  const owned = new Map(Object.entries(LEXICON).flatMap(([t, ws]) => ws.map((w) => [w, t])));
  for (const k of kws) {
    if (!/^[a-z][a-z ]{2,29}$/.test(k)) e.push(`keyword "${k}" must be 3 to 30 lowercase letters`);
    else if (owned.has(k)) e.push(`keyword "${k}" already belongs to ${owned.get(k)}`);
  }
  if (typeof d.research !== 'string' || d.research.trim().length < 10) e.push('research note is required');
  if (!(Number.isFinite(d.payloadG) && d.payloadG > 0 && d.payloadG <= 300)) e.push('payloadG must be a number from 1 to 300');
  else if (Math.round(shellG + elecG + d.payloadG) >= maxLimitG) e.push(`loaded module would reach ${Math.round(shellG + elecG + d.payloadG)} g, over the ${maxLimitG} g the strongest drone can carry`);
  const mods = Array.isArray(d.modules) ? d.modules : [];
  if (!mods.length) e.push('give at least one module passport');
  if (d.replaces && !MODULES.some((m) => m.id === d.replaces)) e.push(`replaces: no passport ${d.replaces} on the carousel`);
  const free = P.carousel.slots - MODULES.length + (d.replaces ? 1 : 0);
  if (mods.length > free) e.push(`carousel has ${P.carousel.slots} slots and ${MODULES.length} are taken: name a passport to swap out with "replaces"`);
  const ids = new Set(MODULES.map((m) => m.id));
  for (const m of mods) {
    if (!new RegExp(`^${d.type}-\\d{2}$`).test(m?.id ?? '')) e.push(`passport id must look like ${d.type}-01`);
    else if (ids.has(m.id)) e.push(`passport ${m.id} already exists`);
    else ids.add(m.id);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m?.expires ?? '')) e.push(`${m?.id}: expires must be YYYY-MM`);
    if (!(Number.isFinite(m?.charge) && m.charge >= 0 && m.charge <= 100)) e.push(`${m?.id}: charge must be 0 to 100`);
  }
  if (d.spec !== undefined && d.spec !== 1) e.push('spec must be 1, the only version of the module spec so far');
  if (d.kit !== undefined && !['light', 'standard'].includes(d.kit)) e.push('kit must be light or standard');
  for (const m of mods) for (const k of ['lot', 'agency']) if (m?.[k] !== undefined && !/^[\w .,()/-]{1,40}$/.test(m[k])) e.push(`${k} must be 1 to 40 plain characters`);
  if (d.reference !== undefined && !/^[\w(),.%-]{1,80}$/.test(d.reference)) e.push('reference must be a Wikipedia page title');
  return { ok: !e.length, errors: e, grams: Number.isFinite(d.payloadG) ? Math.round(shellG + elecG + d.payloadG) : null };
}

/** Check, then plug in. A definition that breaks any rule changes nothing. */
export function registerModule(d) {
  const { ok, errors } = checkModuleDef(d);
  if (!ok) return { ok, errors };
  const kws = d.keywords, mods = d.modules;
  LEXICON[d.type] = kws; RESEARCH[d.type] = d.research.trim(); TYPES[d.type] = d.name.trim(); S.payloadG[d.type] = d.payloadG;
  if (d.reference) REFERENCE[d.type] = String(d.reference);
  const fresh = mods.map((m) => ({ id: m.id, type: d.type, expires: m.expires, charge: m.charge, seated: true, grams: moduleMassG(d.type),
    kit: d.kit ?? 'standard', ...(m.lot && { lot: m.lot }), ...(m.agency && { agency: m.agency }) }));
  const at = d.replaces ? MODULES.findIndex((m) => m.id === d.replaces) : MODULES.length; // a swap takes the old module's slot
  MODULES.splice(at, d.replaces ? 1 : 0, ...fresh);
  return { ok: true, errors: [] };
}

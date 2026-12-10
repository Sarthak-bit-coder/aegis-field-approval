// Practice-run logic: fictional calls, a rules-based "AI" that can abstain, module passport checks,
// and one-time approval tokens signed with HMAC-SHA256. Pure functions so tests can run them in Node.

import { LEXICON, extract, points } from './layer.js';
import { moduleMassG } from './mass.js';
import { DRONES } from '../data/fleet.js';

export const DEMO_DATE = '2026-11-23'; // fixed so the demo always behaves the same
export const MASS_LIMIT_G = DRONES[0].cartridgeMaxG; // what the Skydio X10 may carry once our mount is on it, not tested
export const MIN_CHARGE = 50;
export const DRONE = 'X10-1';
// Demo key, deliberately public. A real system keeps keys on a server and inside each cartridge.
export const DEMO_KEY = 'aegis-demo-key-not-secret';

export const CALLS = [
  { id: 'INC-4100', title: 'Possible overdose', place: 'Central Park, open lawn',
    text: 'Caller says her friend is unresponsive on the grass, has blue lips, and there are pills next to him.' },
  { id: 'INC-4101', title: 'Swimmer in trouble', place: 'Lake Elizabeth, north shore',
    text: 'Man struggling in the water about 40 m from shore. No boat nearby. Bystanders cannot reach him.' },
  { id: 'INC-4102', title: 'Unclear call', place: 'Residential street',
    text: 'Caller sounded upset, said "please hurry" and hung up. Callback goes to voicemail.' },
];

export const TYPES = { BLD: 'Bleed control', NAL: 'Overdose response', COM: 'Communications', FLT: 'Flotation' };

export const KEYWORDS = LEXICON; // the separate AI layer (layer.js) owns the keywords

// Sample passports. NAL-01 is expired and COM-01 is low on charge, to show blocking. Mass is computed from the parts (mass.js).
export const MODULES = [
  { id: 'BLD-01', type: 'BLD', expires: '2028-03', charge: 92, seated: true },
  { id: 'NAL-01', type: 'NAL', expires: '2026-10', charge: 88, seated: true },
  { id: 'NAL-02', type: 'NAL', expires: '2027-09', charge: 90, seated: true },
  { id: 'COM-01', type: 'COM', expires: '2030-01', charge: 41, seated: true },
  { id: 'FLT-01', type: 'FLT', expires: '2029-06', charge: 95, seated: true },
].map((m) => ({ ...m, grams: moduleMassG(m.type) }));

/**
 * Keyword scoring. A clear phrase ("drowning") counts as two facts, others as one. Abstains below two, or when the top two tie.
 * Slot for the team's generative AI: replace this function with a model call that returns the same shape,
 * { abstain, reason } or { abstain: false, type: 'BLD'|'NAL'|'COM'|'FLT', evidence: [phrases from the call] }.
 * Keep the abstain rule, and keep the module checks and the signed approval in plain code. The model only advises.
 * A model API key must live on a small server, never in this static site or this repo.
 */
export function recommend(text) {
  const layer = extract(text);
  const scores = Object.entries(layer.hits)
    .map(([type, hits]) => ({ type, hits, points: points(hits) }))
    .sort((a, b) => b.points - a.points);
  const [best, next] = scores;
  if (best.hits.length === 0) return { abstain: true, reason: 'Nothing in the call points to one module.', scores };
  if (best.points < 2) return { abstain: true, reason: 'Only one detail in the call points to a module.', scores };
  if (best.points === next.points) return { abstain: true, reason: 'No clear winner between two module types.', scores };
  return { abstain: false, type: best.type, evidence: best.hits, runnerUp: next.hits.length ? next.type : null, scores, research: layer.research[best.type] };
}

/** Passport checks against the drone profile. Plain code decides, not the AI. */
export function checkModule(m, today = DEMO_DATE) {
  const lastDay = `${m.expires}-31`; // a passport is valid through the end of its expiry month
  const checks = [
    { ok: m.grams < MASS_LIMIT_G, label: `Mass ${m.grams} g`, rule: `under ${MASS_LIMIT_G} g (X10 with our mount, not tested)` },
    { ok: lastDay >= today, label: `Passport expires ${m.expires}`, rule: 'not expired' },
    { ok: m.charge >= MIN_CHARGE, label: `Charge ${m.charge}%`, rule: `at least ${MIN_CHARGE}%` },
    { ok: m.seated, label: m.seated ? 'Pouch seated' : 'Pouch not seated', rule: 'seat switch closed' },
  ];
  return { module: m, checks, ok: checks.every((c) => c.ok) };
}

/** Try each module of the type in order; return every result and the first one that passes. */
export function pickModule(type, modules = MODULES, today = DEMO_DATE) {
  const results = [];
  for (const m of modules.filter((x) => x.type === type)) {
    const r = checkModule(m, today);
    results.push(r);
    if (r.ok) return { results, chosen: m };
  }
  return { results, chosen: null };
}

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function hmac(key, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}

export function nonce() {
  return hex(crypto.getRandomValues(new Uint8Array(8)));
}

/** body: { incident, module, drone, expires (sim seconds), nonce } */
export async function signToken(body, key = DEMO_KEY) {
  const msg = JSON.stringify(body);
  return { body, msg, sig: await hmac(key, msg) };
}

/** What the cartridge checks before it arms. Returns { ok, reason }. */
export async function verifyToken(tok, { module, drone, now, used }, key = DEMO_KEY) {
  if ((await hmac(key, tok.msg)) !== tok.sig) return { ok: false, reason: 'signature does not match' };
  const b = JSON.parse(tok.msg);
  if (b.module !== module) return { ok: false, reason: `token is for ${b.module}, not ${module}` };
  if (b.drone !== drone) return { ok: false, reason: `token is for drone ${b.drone}` };
  if (now > b.expires) return { ok: false, reason: 'token expired' };
  if (used.has(b.nonce)) return { ok: false, reason: 'token already used' };
  return { ok: true, reason: 'signature, module, drone, expiry and one-time number all match' };
}

// The officer app's newer parts: accounts, reports, the chain from call to approval, the map, the registry and the call AI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEMO, ROLES, signIn, signOut, signUp, user } from '../Module/Police app software/auth.js';
import { addReport, reports } from '../Module/Police app software/reports.js';
import { chain, heard, needs } from '../Module/Police app software/link-call.js';
import { mapSvg, project, shapesFor } from '../Module/Police app software/map.js';
import { designFor, openModules } from '../Module/Police app software/open-modules.js';
import { compare, readCall } from '../Module/Police app software/call-ai.js';
import { readFileSync } from 'node:fs';
import { PHONE_CALLS, summarise } from '../Module/Police app software/phone.js';
import { KNOWN, MOUNT_G, addDrone, allDrones, known, lookUp, makeDrone, myDrones, removeDrone, roomFor } from '../Module/Police app software/my-drones.js';
import { Flight, LINKS, linkFor } from '../Module/Police app software/drone-link.js';
import { matchFleet, stock } from '../Module/Police app software/fleet.js';
import { assess } from '../Module/Police app software/model.js';
import { TYPES as ALL_TYPES } from '../src/practice/logic.js';
import { cleanSpec, handle as lookupHandle } from '../api/drone-lookup.js';
import { parseTerrain } from '../Module/Police app software/web.js';

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const resp = (json, ok = true, status = 200) => ({ ok, status, json: async () => json });

test('accounts: only officers, responders and dispatchers approve, and a forged session is ignored', () => {
  assert.deepEqual(Object.keys(ROLES).filter((r) => ROLES[r].approve), ['officer', 'responder', 'dispatcher']);
  const s = store(), l = store();
  assert.equal(signIn(DEMO[0].id.toUpperCase(), s, l).role, 'officer'); assert.equal(user(s).id, DEMO[0].id);
  signOut(s); assert.equal(user(s), null);
  for (const bad of ['{', 'null', '[]', '{"id":"abc","name":"A","role":"admin"}', '{"id":"abc","name":"A","role":"toString"}', '{"id":"<b>","name":"A","role":"officer"}']) { s.setItem('aegis.session', bad); assert.equal(user(s), null, bad); }
});

test('accounts: sign up says what to fix, refuses a taken ID and signs the new person in', () => {
  const s = store(), l = store();
  assert.equal(signUp({ id: 'x', name: '', role: 'admin' }, s, l).length, 3); assert.equal(user(s), null);
  assert.match(signUp({ id: DEMO[0].id, name: 'A', role: 'officer' }, s, l)[0], /taken/);
  assert.deepEqual(signUp({ id: 'badge-9', name: ' Ana ', role: 'responder' }, s, l), []); assert.equal(user(s).name, 'Ana');
  assert.match(signUp({ id: 'BADGE-9', name: 'B', role: 'other' }, s, l)[0], /taken/);
  signOut(s); assert.equal(signIn('badge-9', s, l).role, 'responder'); assert.equal(signIn('nobody', s, l), null);
});

test('reports: need words and a real place, keep the last 20, and survive damaged storage', () => {
  const l = store();
  assert.equal(addReport({ text: 'short', lat: '', lon: '999' }, l).errors.length, 2);
  for (let i = 0; i < 22; i++) addReport({ text: `Person hurt near bench ${i}`, lat: '37.5', lon: '-121.9' }, l);
  assert.equal(reports(l).length, 20); assert.equal(reports(l).at(-1).id, 'RPT-0022');
  l.setItem('aegis.reports', '{oops'); assert.deepEqual(reports(l), []);
});

const A = { abstain: false, name: 'Overdose response', evidence: ['pills'], flight: { go: true } }, P = { best: { module: 'NAL-02', drone: 'x10', verdict: 'go' } };
test('chain: the same call carries through to the module, the drone and the person, and never approves by itself', () => {
  const c = chain({ incident: 'INC-1', a: A, pick: P, slot: 2, tagOk: true, officer: 'b1' });
  assert.deepEqual(c.map((x) => x.state), ['ok', 'ok', 'ok', 'ok', 'todo']);
  assert.equal(c[0].title, 'INC-1'); assert.match(c[2].detail, /slot 3.*Nothing moves/); assert.equal(c[4].title, 'A person approves');
  assert.equal(chain({ incident: 'INC-1', a: A, pick: P, done: 'approved', officer: 'b1' })[4].detail, 'By b1');
  assert.match(chain({ a: A, pick: P, done: 'approved' })[2].detail, /Released/); assert.match(chain({ a: A, pick: P, done: 'rejected' })[2].detail, /stays in the dock/);
  assert.equal(chain({ a: { abstain: true }, pick: null })[1].state, 'warn');
  assert.equal(chain({ a: A, pick: { best: null } })[2].state, 'bad');
  assert.equal(chain({ a: { ...A, flight: { go: false } }, pick: P })[3].state, 'bad');
  assert.equal(chain({ a: { ...A, flight: { go: null } }, pick: P })[3].state, 'warn');
});

test('needs: names the next missing step, role first', () => {
  const n = (o) => needs({ a: A, best: P.best, go: true, tagOk: true, officer: 'b1', ...o });
  assert.match(n({ mayApprove: false }), /role/); assert.match(n({ a: null }), /Get suggestion/); assert.match(n({ best: null }), /No module/);
  assert.match(n({ go: false }), /weather/); assert.match(n({ tagOk: false, officer: '' }), /scan the tag and enter/); assert.match(n(), /Ready/);
});

test('heard: points out dangers in the words without choosing anything', () => {
  assert.deepEqual(heard('Man with a gun on the highway'), ['a weapon', 'moving traffic']);
  assert.deepEqual(heard('He has begun to feel better'), []);
});

test('map: the call is a triangle in the middle, north is up, and the recommended dock stays in view', () => {
  const call = { lat: 37.55, lon: -121.97 }, dock = { id: 'd', name: 'A<b>', at: { lat: 37.59, lon: -121.99 } };
  const { xy } = project(call, [dock.at]), [x, y] = xy(dock.at);
  assert.deepEqual(xy(call), [300, 170]); assert.ok(x < 300 && x > 0 && y < 170 && y > 0);
  const svg = mapSvg({ call, drones: [dock], best: 'd' });
  assert.match(svg, /class="call" d="M300 151l17 30h-34Z"/); assert.match(svg, /class="fly"/); assert.ok(!svg.includes('A<b>'));
  assert.match(mapSvg({ call: null }), /Enter a latitude/);
});

test('map: saved streets are used only around the sample calls', () => {
  const live = [{ kind: 'road', pts: [] }];
  assert.ok(shapesFor({ lat: 37.5485, lon: -121.9665 }).some((s) => s.kind === 'water'));
  assert.equal(shapesFor({ lat: 40, lon: -100 }, live), live); assert.equal(shapesFor(null, live), live);
});

test('terrain: distance is to the nearest bank, not the middle of the lake', () => {
  const at = { lat: 37, lon: -122 }, t = parseTerrain({ elements: [{ tags: { natural: 'water' }, center: { lat: 37.01, lon: -122 }, geometry: [{ lat: 37.001, lon: -122 }, { lat: 37.02, lon: -122 }, null] }] }, at, 500);
  assert.ok(Math.abs(t.waterM - 111) < 2); assert.equal(t.shapes[0].pts.length, 2);
});

test('registry: reads the live list, drops bad entries, and falls back to the saved copy', async () => {
  const good = { folder: 'modules/cold-kit', type: 'HYP', kit: 'light', name: 'Cold', author: 'a', grams: 120 };
  const r = await openModules(async () => resp({ modules: [good, { ...good, folder: '../../evil' }, { ...good, folder: 'javascript:x' }, { ...good, grams: '9' }, null] }));
  assert.equal(r.live, true); assert.deepEqual(r.modules, [good]);
  for (const f of [async () => { throw new Error('offline'); }, async () => resp({}, false, 500), async () => resp({ modules: 'x' }), async () => resp({ modules: [] })]) {
    const s = await openModules(f); assert.equal(s.live, false); assert.ok(s.modules.length >= 8);
  }
  assert.match(designFor('NAL', 'light'), /^https:\/\/github\.com\/Sarthak-bit-coder\/aegis-modules\/tree\/main\/modules\//); assert.equal(designFor('ZZZ', 'light'), null);
});

const TYPES = { BLD: 'Bleed control', NAL: 'Overdose response' }, weights = async () => JSON.parse(readFileSync(new URL('../ai/call-parser/src/weights.json', import.meta.url)));
test('call AI: agrees, disagrees, offers or stays quiet, and only ever names a module the app knows', () => {
  const said = { abstain: false, type: 'NAL' }, none = { abstain: true }, hint = (moduleHint, o) => ({ moduleHint, ...o });
  const kind = (...a) => compare(...a, TYPES).kind;
  assert.equal(kind(said, hint('NAL')), 'agrees'); assert.equal(kind(said, hint('BLD')), 'differs'); assert.equal(kind(said, hint(null)), 'quiet');
  assert.equal(kind(said, hint(null, { noModuleLikely: true })), 'differs'); assert.equal(kind(none, hint('BLD')), 'offers'); assert.equal(kind(none, hint(null)), 'quiet');
  assert.equal(kind(said, null), 'off'); assert.equal(compare(none, hint('toString'), TYPES).type, null);
});

test('call AI: a failed load leaves the keyword rules working, and the next call tries again', async () => {
  assert.equal(await readCall('hello', async () => { throw new Error('offline'); }), null);
  const r = await readCall('My son cut his arm, blood is spurting everywhere at 12 Oak Street', weights);
  assert.equal(r.moduleHint, 'BLD'); assert.equal(r.location, '12 Oak Street'); assert.equal(r.decides, false);
});

test('phone: each practice call ends in a summary that matches what the caller said', async () => {
  const want = { 'TEL-5001': ['NAL', '1420 Oak Street'], 'TEL-5002': ['BLD', null] };
  for (const c of PHONE_CALLS) {
    const text = c.lines.join(' '), said = assess({ text }), sum = Object.fromEntries(summarise(c, text, said, await readCall(text, weights), ALL_TYPES)), [type, place] = want[c.id];
    assert.equal(said.type, type); assert.equal(sum['Keyword rules'], ALL_TYPES[type]); assert.match(sum.Place, place ? new RegExp(place) : /Ask the caller/);
    assert.match(c.from, /555-01\d\d$/, 'a number kept for fiction');
  }
  const off = Object.fromEntries(summarise(PHONE_CALLS[0], 'hello', assess({ text: 'hello' }), null, ALL_TYPES));
  assert.match(off['Keyword rules'], /person chooses/); assert.equal(off.People, 'Nothing heard yet');
});

const mine = { name: 'DJI Matrice 350 RTK', massG: '6470', mtowG: '9200', payloadG: '960', speedMs: '23', hoverMin: '55', maxWindMs: '12', lat: '37.55', lon: '-121.97', dock: 'dock-01', link: 'dji', url: 'https://enterprise.dji.com/x', confirmed: true, by: 'badge-1' };
test('own drones: nothing joins without a person confirming, and the room for a module is worked out, not typed', () => {
  assert.match(makeDrone({ ...mine, confirmed: false }).errors[0], /tick the box/);
  assert.ok(makeDrone({}).errors.length >= 8);
  assert.match(makeDrone({ ...mine, mtowG: 6000 }).errors[0], /more than the weight/);
  const { drone } = makeDrone(mine);
  assert.equal(drone.limitG, 960 - MOUNT_G); assert.match(drone.src, /badge-1/);
  assert.equal(makeDrone({ ...mine, payloadG: '' }).drone.limitG, 9200 - 6470 - MOUNT_G);
  assert.equal(makeDrone({ ...mine, url: 'javascript:alert(1)' }).drone.url, '');
});

test('own drones: saved, recommended on a call, refused when too small, and an edited limit in storage does nothing', () => {
  const l = store(); assert.equal(addDrone(mine, l).drone.id, 'OWN-1'); assert.match(addDrone(mine, l).errors[0], /already/);
  const best = matchFleet({ type: 'FLT', at: { lat: 37.551, lon: -121.97 } }, stock(), allDrones(l), undefined, '2026-12-10').best;
  assert.equal(best.drone, 'OWN-1'); assert.equal(best.module, 'FLT-01'); // too heavy for both of ours
  const raw = JSON.parse(l.getItem('aegis.drones.v1')); raw[0].limitG = 99999; l.setItem('aegis.drones.v1', JSON.stringify([...raw, { id: 'X', name: 'bad' }, null]));
  assert.equal(myDrones(l).length, 1); assert.equal(myDrones(l)[0].limitG, 960 - MOUNT_G);
  addDrone({ ...mine, name: 'Parrot ANAFI USA', massG: 500, mtowG: 644, payloadG: '' }, l);
  const small = matchFleet({ type: 'NAL' }, stock(), allDrones(l).filter((d) => d.id === 'OWN-2'), undefined, '2026-12-10');
  assert.equal(small.best, null); assert.ok(small.refused.every((r) => r.reasons.includes('mass')));
  removeDrone('OWN-1', l); assert.deepEqual(myDrones(l).map((d) => d.id), ['OWN-2']);
});

test('drone lookup: our list first, then the server, and no key is said plainly', async () => {
  assert.equal(known('matrice 30t').name, 'DJI Matrice 30T'); assert.equal(known('dji'), null);
  for (const k of KNOWN) { assert.match(k.url, /^https:/); if (k.massG) assert.ok(Number.isFinite(roomFor(k))); }
  assert.equal((await lookUp('M400 x', async () => resp({}, false, 503))).spec, undefined);
  assert.match((await lookUp('Some Drone', async () => resp({}, false, 404))).reason, /not set up/);
  assert.equal((await lookUp('Some Drone', async () => resp({ spec: { massG: 1 } }))).how, 'ai');
});

test('drone lookup server: keeps numbers in range, refuses odd names, and never runs without a key', async () => {
  assert.equal((await lookupHandle({ name: 'X10' }, {})).status, 503);
  for (const name of ['', 'a', 'x'.repeat(41), '<script>', 5]) assert.equal((await lookupHandle({ name }, { ANTHROPIC_API_KEY: 'k' })).status, 400);
  const c = cleanSpec('Here: {"massG": 900, "mtowG": "2 kg", "speedMs": 900, "url": "javascript:x", "evil": 1}', 'Z');
  assert.equal(c.massG, 900); assert.equal(c.mtowG, null); assert.equal(c.speedMs, null); assert.equal(c.url, ''); assert.equal(c.evil, undefined);
  assert.equal(cleanSpec('no idea', 'Z'), null); assert.equal(cleanSpec('{"massG":null}', 'Z'), null);
  let sent; const reply = (stop_reason) => async (_, o) => { sent = JSON.parse(o.body); return resp({ stop_reason, content: [{ type: 'text', text: '{"massG": 900}' }] }); };
  assert.equal((await lookupHandle({ name: 'Autel EVO Max 4T' }, { ANTHROPIC_API_KEY: 'k' }, reply('end_turn'))).json.spec.massG, 900);
  assert.equal(sent.tools[0].name, 'web_search');
  assert.equal((await lookupHandle({ name: 'Autel EVO Max 4T' }, { ANTHROPIC_API_KEY: 'k' }, reply('pause_turn'))).status, 502);
});

test('flight buttons: only after an approval, only in order, and release needs a clear spot and an open time window', () => {
  const to = { lat: 37.55, lon: -121.97 };
  assert.throws(() => new Flight({ link: 'dji', to, approved: false, drop: () => true }), /approve/);
  for (const link of Object.keys(LINKS)) {
    let drops = 0; const f = new Flight({ link, to, approved: true, drop: () => ++drops === 1 });
    assert.equal(f.press('release', { clear: true }).ok, false); assert.equal(f.press('send').ok, false);
    assert.equal(f.press('arm').ok, true); assert.match(f.press('send').sent, /37\.55/);
    assert.match(f.press('release').why, /tick the box/); assert.equal(drops, 0);
    assert.equal(f.press('release', { clear: true }).ok, true); assert.equal(f.press('release', { clear: true }).ok, false); assert.equal(drops, 1);
  }
  const late = new Flight({ link: 'hand', to, approved: true, drop: () => false }); late.press('arm'); late.press('send');
  assert.match(late.press('release', { clear: true }).why, /time ran out/); assert.equal(late.next, null);
  assert.equal(linkFor({ id: 'X10-1' }), 'skydio'); assert.equal(linkFor({ id: 'OWN-1', link: 'parrot' }), 'parrot');
});

test('flying a Lite module: no drop in the air, only a landed hand-over after the tick', () => {
  const f = new Flight({ link: 'dji', to: { lat: 37.5, lon: -121.9 }, approved: true, lite: true, drop: () => assert.fail('a Lite module has no latch') });
  f.press('arm'); f.press('send');
  assert.match(f.press('release').why, /landed/); assert.match(f.press('release', { clear: true }).sent, /^Nothing/); assert.equal(f.next, null);
});

// Fleet readiness rules, drone matching, alerts and the audit log. Covers Module/Police app software/fleet.js and audit.js
// (tests/police.test.js covers the single-drone passport check; protocol.test.js covers the message shapes).
import test from 'node:test';
import assert from 'node:assert/strict';
import { MODULES } from '../src/practice/logic.js';
import { DRONES, PLAN, PRIORITIES, DEFAULT_POLICY, stock, checkPolicy, checkPair, daysToExpiry, rechargeMin, scorecard, matchFleet, alerts, enduranceMin, weightClass } from '../Module/Police app software/fleet.js';
import { checkTag, tagText } from '../Module/Police app software/flow.js';
import { KITS, kitMassG, maxLimitG } from '../Module/Police app software/catalog.js';
import { appendAudit, verifyAudit, memoryStore, toCsv } from '../Module/Police app software/audit.js';

const TODAY = '2026-12-08';
const mod = (id) => MODULES.find((m) => m.id === id);
const drone = (id) => DRONES.find((d) => d.id === id);
const warn = { ...DEFAULT_POLICY, expiry: 'warn', charge: 'warn' };

test('policy: only expiry and charge may be warn, and the numbers must make sense', () => {
  assert.ok(checkPolicy(DEFAULT_POLICY).ok && checkPolicy(warn).ok);
  assert.ok(!checkPolicy({ ...DEFAULT_POLICY, expiry: 'ignore' }).ok);
  assert.ok(!checkPolicy({ ...DEFAULT_POLICY, minCharge: 0 }).ok);
  assert.ok(!checkPolicy({ ...DEFAULT_POLICY, warnCharge: 60 }).ok); // above the minimum
  assert.ok(!checkPolicy(undefined).ok);
});

test('expiry: valid through the last day of the month, in whole days', () => {
  assert.equal(daysToExpiry('2026-12', '2026-12-31'), 0);
  assert.equal(daysToExpiry('2026-12', '2027-01-01'), -1);
  assert.equal(daysToExpiry('2026-12', TODAY), 23);
  assert.equal(rechargeMin(100), 0);
  assert.ok(rechargeMin(50) > rechargeMin(90));
});

test('pair check: a good module on the X10 is go and has no reasons', () => {
  const r = checkPair(mod('NAL-02'), drone('X10-1'), DEFAULT_POLICY, TODAY);
  assert.equal(r.verdict, 'go'); assert.deepEqual(r.reasons, []);
  assert.deepEqual(r.checks.map((c) => c.code), ['mass', 'expiry', 'charge', 'seat']);
});

test('pair check: mass is a hard block on a lighter drone whatever the policy', () => {
  for (const p of [DEFAULT_POLICY, warn]) {
    const r = checkPair(mod('FLT-01'), drone('M4TD-1'), p, TODAY);
    assert.equal(r.verdict, 'blocked'); assert.ok(r.reasons.includes('mass'));
  }
  assert.equal(checkPair({ ...mod('NAL-02'), grams: drone('M4TD-1').limitG - 1 }, drone('M4TD-1'), DEFAULT_POLICY, TODAY).verdict, 'go'); // a light enough cartridge is fine
});

test('pair check: expiry blocks or warns as the agency sets it', () => {
  assert.equal(checkPair(mod('NAL-01'), drone('X10-1'), DEFAULT_POLICY, TODAY).verdict, 'blocked');
  const w = checkPair(mod('NAL-01'), drone('X10-1'), warn, TODAY);
  assert.equal(w.verdict, 'warn'); assert.deepEqual(w.reasons, ['expiry']);
});

test('pair check: low charge warns only between the warn floor and the minimum', () => {
  const low = { ...mod('COM-01'), grams: 100 };
  assert.equal(checkPair(low, drone('X10-1'), DEFAULT_POLICY, TODAY).verdict, 'blocked');
  assert.equal(checkPair(low, drone('X10-1'), warn, TODAY).verdict, 'warn'); // 41 %, floor 20 %
  assert.equal(checkPair({ ...low, charge: 19 }, drone('X10-1'), warn, TODAY).verdict, 'blocked');
});

test('pair check: an unseated cartridge always blocks', () => {
  const r = checkPair({ ...mod('NAL-02'), seated: false }, drone('X10-1'), warn, TODAY);
  assert.equal(r.verdict, 'blocked'); assert.deepEqual(r.reasons, ['seat']);
});

test('pair check: reasons are exactly the failed checks, as the protocol requires', () => {
  for (const m of MODULES) for (const d of DRONES) for (const p of [DEFAULT_POLICY, warn]) {
    const r = checkPair(m, d, p, TODAY);
    assert.deepEqual(r.reasons, r.checks.filter((c) => !c.ok).map((c) => c.code));
  }
});

test('scorecard: one row per module, a cell per launchable drone, a CAD-only drone left out', () => {
  const cad = { id: 'CAD-1', name: 'CAD only', limitG: 999, src: 'CAD only', cadOnly: true, at: { lat: 0, lon: 0 } };
  const rows = scorecard(MODULES, [...DRONES, cad], DEFAULT_POLICY, TODAY);
  assert.equal(rows.length, MODULES.length);
  assert.ok(rows.every((r) => r.cells.map((c) => c.drone).join() === 'X10-1,M4TD-1'));
  const onM4td = rows.filter((r) => r.cells.find((c) => c.drone === 'M4TD-1').verdict === 'go').map((r) => r.module.id);
  const room = drone('M4TD-1').limitG, want = MODULES.filter((m) => m.grams < room && !['NAL-01', 'COM-01'].includes(m.id)).map((m) => m.id);
  assert.deepEqual(onM4td, want); // COM-01 is low on charge, NAL-01 is expired, the rest is down to mass
});

test('match: the nearer drone wins between two clean pairs', () => {
  const nearM4td = drone('M4TD-1').at, nearX10 = drone('X10-1').at;
  const light = MODULES.map((m) => ({ ...m, grams: 80 })); // no real module is light enough for the 4TD yet
  assert.equal(matchFleet({ type: 'NAL', at: nearM4td }, light, DRONES, DEFAULT_POLICY, TODAY).best.drone, 'M4TD-1');
  assert.equal(matchFleet({ type: 'NAL', at: nearX10 }, light, DRONES, DEFAULT_POLICY, TODAY).best.drone, 'X10-1');
});

test('match: the heavy cartridge goes only on the drone that can carry it, and refusals say why', () => {
  const m = matchFleet({ type: 'FLT', at: drone('M4TD-1').at }, [{ ...mod('FLT-01'), grams: 200 }], DRONES, DEFAULT_POLICY, TODAY);
  assert.equal(m.best.drone, 'X10-1'); // the M4TD is nearer but cannot carry it
  assert.ok(m.refused.some((r) => r.drone === 'M4TD-1' && r.reasons.includes('mass')));
});

test('match: a clean pair beats a warned pair even when the warned one is nearer', () => {
  const m = matchFleet({ type: 'NAL', at: drone('M4TD-1').at }, MODULES, DRONES, warn, TODAY);
  assert.equal(m.best.verdict, 'go'); assert.equal(m.best.module, 'NAL-02');
  assert.ok(m.alternatives.some((a) => a.module === 'NAL-01' && a.verdict === 'warn'));
});

test('match: nothing is offered when every pair is blocked, and the CAD-only drone is never offered', () => {
  assert.equal(matchFleet({ type: 'COM' }, MODULES, DRONES, DEFAULT_POLICY, TODAY).best, null); // low charge
  const cad = { id: 'CAD-1', name: 'CAD only', limitG: 999, src: 'CAD only', cadOnly: true, at: drone('M4TD-1').at };
  const m = matchFleet({ type: 'NAL', at: drone('M4TD-1').at }, MODULES, [...DRONES, cad], warn, TODAY);
  assert.ok([m.best, ...m.alternatives].every((p) => p.drone !== 'CAD-1'));
});

test('alerts: expired and low charge are bad, a month away is a warning, worst first', () => {
  const soon = { id: 'SOON-01', type: 'NAL', expires: '2026-12', charge: 90, seated: true, grams: 100, agency: 'A' };
  const a = alerts([...MODULES, soon], DEFAULT_POLICY, TODAY);
  assert.ok(a.some((x) => x.module === 'NAL-01' && x.level === 'bad' && /expired/.test(x.text)));
  assert.ok(a.some((x) => x.module === 'COM-01' && x.level === 'bad' && /charge/.test(x.text)));
  assert.ok(a.some((x) => x.module === 'SOON-01' && x.level === 'warn' && /23 days/.test(x.text)));
  assert.ok(a.some((x) => x.module === 'SOON-01' && /no lot number/.test(x.text))); // a recall could not trace it
  const levels = a.map((x) => x.level), firstWarn = levels.indexOf('warn');
  assert.ok(firstWarn === -1 || !levels.slice(firstWarn).includes('bad'));
});

test('audit: entries chain, and any edit or removal is caught', async () => {
  const s = memoryStore();
  const base = { sub: 'badge-4471', incident: 'INC-4100', module: 'NAL-02', drone: 'X10-1' };
  await appendAudit(s, { ...base, result: 'approved', at: '2026-12-08T10:00:00Z' });
  await appendAudit(s, { ...base, result: 'refused', reasons: ['token_replayed'], at: '2026-12-08T10:05:00Z' });
  await appendAudit(s, { ...base, result: 'rejected', at: '2026-12-08T10:09:00Z' });
  assert.deepEqual(await verifyAudit(s.get()), { ok: true });
  const edited = s.get().map((e, i) => (i === 1 ? { ...e, result: 'approved' } : e));
  assert.deepEqual(await verifyAudit(edited), { ok: false, brokenAt: 1 });
  assert.equal((await verifyAudit(s.get().filter((_, i) => i !== 0))).ok, false);
  assert.equal((await verifyAudit(s.get().slice(0, 2))).ok, true); // cutting the end off is not caught: the relay copy covers that
});

test('audit: an officer id and a valid result are required, and csv quotes are escaped', async () => {
  const s = memoryStore();
  await assert.rejects(appendAudit(s, { sub: ' ', incident: 'I', module: 'M', drone: 'D', result: 'approved' }));
  await assert.rejects(appendAudit(s, { sub: 'a', incident: 'I', module: 'M', drone: 'D', result: 'maybe' }));
  await appendAudit(s, { sub: 'Officer "Q"', incident: 'I', module: 'M', drone: 'D', result: 'approved' });
  assert.match(toCsv(s.get()), /"Officer ""Q"""/);
  await appendAudit(s, { sub: '=HYPERLINK(1)', incident: 'I', module: 'M', drone: 'D', result: 'approved' });
  assert.match(toCsv(s.get()), /"'=HYPERLINK/); // a name must not run as a formula in a spreadsheet
});

test('audit: lot and agency are part of the chain', async () => {
  const s = memoryStore();
  await appendAudit(s, { sub: 'a', incident: 'I', module: 'M', drone: 'D', result: 'approved', lot: 'L1', agency: 'PD' });
  assert.equal((await verifyAudit(s.get())).ok, true);
  assert.equal((await verifyAudit([{ ...s.get()[0], lot: 'L2' }])).ok, false);
});

// ---- drones, kits and the recommender ----
test('kits: every purpose has a light and a standard kit, and the light one is lighter, and some drone can carry it', () => {
  assert.deepEqual(Object.keys(KITS).sort(), ['BLD', 'COM', 'FLT', 'NAL']);
  for (const [t, k] of Object.entries(KITS)) {
    assert.ok(kitMassG(t, 'light') < kitMassG(t, 'standard'), t);
    assert.ok(kitMassG(t, 'light') < maxLimitG, t);
    assert.ok(k.light.lacks, `${t}: the light kit must say what it leaves out`);
  }
});

test('drones: the mount comes out of the takeoff margin, and the limits match the website data', async () => {
  for (const d of DRONES) assert.ok(d.limitG + d.bracketG <= Math.min(d.marginG, d.attachG ?? Infinity) && d.limitG > 0 && /^https:/.test(d.url));
  const { DRONES: theirs } = await import('../src/data/fleet.js'), byId = { x10: 'X10-1', m4td: 'M4TD-1' };
  for (const d of theirs) assert.equal(drone(byId[d.id]).limitG, d.cartridgeMaxG, d.name);
});

test('weight class is worked out from grams, so a label cannot get past the scale', () => {
  assert.equal(weightClass(drone('M4TD-1').limitG - 1), 'light');
  assert.equal(weightClass(drone('M4TD-1').limitG), 'standard');
  const liar = { ...mod('FLT-01'), kit: 'light', weightClass: 'light' };
  assert.equal(checkPair(liar, drone('M4TD-1'), DEFAULT_POLICY, TODAY).verdict, 'blocked');
});

test('stock: ids are unique, five to a dock, and each has a lot and an agency', () => {
  const s = stock();
  assert.equal(new Set(s.map((m) => m.id)).size, s.length);
  for (const d of DRONES) assert.equal(s.filter((m) => m.dock === d.dock).length, 5);
  assert.ok(s.every((m) => m.lot && m.agency && m.grams > 50));
});

test('recommender: priorities add up to 1, scores stay in 0 to 1, and a module never leaves its dock', () => {
  for (const w of Object.values(PRIORITIES)) assert.ok(Math.abs(w.time + w.kit + w.margin + w.stay - 1) < 1e-9);
  for (const type of Object.keys(PRIORITIES)) for (const d of DRONES) {
    const r = matchFleet({ type, at: d.at }, undefined, undefined, warn, TODAY);
    for (const p of [r.best, ...r.alternatives].filter(Boolean)) {
      assert.ok(p.score > 0 && p.score <= 1.0000001, `${p.module} ${p.score}`);
      assert.equal(stock().find((m) => m.id === p.module).dock, DRONES.find((x) => x.id === p.drone).dock);
    }
  }
});

test('recommender: says what the choice gains and what it gives up', () => { // masses given here, so the test is about the reasoning
  const item = (id, dock, kit, grams) => ({ id, type: 'BLD', dock, kit, grams, expires: '2028-08', charge: 95, seated: true });
  const two = [item('BLD-01', 'dock-01', 'standard', 230), item('BLD-11', 'dock-02', 'light', 80)], at = (d) => matchFleet({ type: 'BLD', at: drone(d).at }, two, DRONES, DEFAULT_POLICY, TODAY);
  const nearLight = at('M4TD-1'), nearFull = at('X10-1');
  assert.equal(nearLight.best.module, 'BLD-11');
  assert.match(nearLight.why, /no tourniquet/); assert.match(nearLight.why, /sooner/); assert.match(nearLight.why, /but brings less/);
  assert.equal(nearFull.best.module, 'BLD-01'); assert.match(nearFull.why, /fuller kit/);
});

test('recommender: a scene it cannot reach, work and return from is refused', () => {
  const r = matchFleet({ type: 'NAL', at: { lat: 38.2, lon: -121.97 } }, undefined, undefined, DEFAULT_POLICY, TODAY);
  assert.equal(r.best, null); assert.ok(r.refused.some((x) => x.reasons.includes('range')));
});

test('endurance: more load means less time, and no drone beats its maker\'s figure', () => {
  for (const d of DRONES) { assert.ok(enduranceMin(d, 200) < enduranceMin(d, 100)); assert.ok(enduranceMin(d, 0) < d.hoverMin); }
  assert.ok(PLAN.reserve >= 0.2);
});

test('tags: every cartridge in every dock can be scanned and matched, and an unknown one cannot', () => {
  for (const m of stock()) assert.equal(checkTag(tagText(m.id), m.id).ok, true, m.id);
  assert.match(checkTag('aegis:BLD-99', 'BLD-01').reason, /not a known module/);
});

test('Lite module: fits the 4TD, has nothing to charge or seat, and the app says a person opens it', () => {
  const lite = stock().filter((m) => m.lite), room = drone('M4TD-1');
  assert.ok(lite.length >= 2 && lite.every((m) => m.grams < room.limitG && m.charge === null));
  const r = matchFleet({ type: 'NAL', at: room.at }, stock(), [room], DEFAULT_POLICY, TODAY);
  assert.equal(r.best.lite, true); assert.match(r.why, /must land.*opens the strap by hand/);
  assert.equal(checkPair({ ...lite[0], expires: '2020-01' }, room, DEFAULT_POLICY, TODAY).verdict, 'blocked'); // the date still counts
  assert.equal(alerts(lite, DEFAULT_POLICY, TODAY).length, 0);
  const full = { ...stock().find((m) => m.id === 'NAL-02') }, same = matchFleet({ type: 'NAL' }, [{ ...full, id: 'L', lite: true }, full], [drone('X10-1')], DEFAULT_POLICY, TODAY);
  assert.equal(same.best.module, 'NAL-02'); // all else equal, the module that can open itself goes first
});

test('Lite module: the app and the website use the same empty weight', async () => {
  const { LITE } = await import('../src/data/fleet.js'), { LITE_G } = await import('../Module/Police app software/catalog.js');
  assert.equal(LITE_G, LITE.emptyG);
});

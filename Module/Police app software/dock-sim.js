// A dock that speaks firmware/PROTOCOL.md, so the app runs with no hardware. Same steps, order and refusals as the firmware's
// Dock::run. Times and currents come from the practice run's dock (src/practice/dock.js). Used by the page, the relay and the tests.
import { STEP_WIRES, LIFT_SECS, SLOT_DEG, phases, nominal } from '../../src/practice/dock.js';
import { SPECS as S } from '../../src/data/specs.js';
import { checkPair, checkPolicy, DEFAULT_POLICY } from './fleet.js';
import { openApproval, verifyApproval, Cartridge } from './approval.js';

const SECS = { ...LIFT_SECS, nfc: 1, weigh: 2, token: 1 };
const PHASE = { endstop: 'releasing', release: 'releasing' }; // the release servo holds the slide open on the way up

/**
 * faults, any of: jam (step name), brownout (step name), tag: 'wrong' | 'blank', extraG, moving, noClock, cartridgeSilent, cartBattMv.
 */
export class SimDock {
  constructor({ id, drone, modules, key, cartridgeKey = key, policy = DEFAULT_POLICY, now = () => Math.floor(Date.now() / 1000), bootEpoch = now() }) {
    Object.assign(this, { id, drone, key, cartridgeKey, policy, now, bootEpoch });
    this.used = new Map(); this.seq = 0; this.faults = {}; this.state = 'idle'; this.latchOpens = 0; this.cartridges = new Map();
    this.load(modules);
  }
  /** Fill the five slots. A cartridge seen before keeps its memory of used approvals. */
  load(modules) {
    this.slots = modules.slice(0, 5);
    for (const m of this.slots) if (!m.lite && !this.cartridges.has(m.id)) this.cartridges.set(m.id, new Cartridge(m.id, this.cartridgeKey));
  }
  msg(type, body) { return { v: 1, type, dock: this.id, seq: ++this.seq, ...body }; }
  fault(code, detail) { return this.msg('fault', { code, detail, recoverable: true }); }
  today() { return new Date(this.now() * 1000).toISOString().slice(0, 10); }
  status() {
    return this.msg('status', { state: this.state, clock: { synced: !this.faults.noClock, epoch: this.now() }, drone: this.drone.id,
      slots: this.slots.map((m, slot) => ({ slot, module: m?.id ?? null, present: !!m })), rails: { v5: this.faults.brownout ? 4.1 : 5, v12: 12 }, fw: 'sim' });
  }
  passports() {
    return this.slots.flatMap((m, slot) => {
      if (!m) return [];
      const r = checkPair(m, this.drone, this.policy, this.today());
      return [this.msg('passport', { slot, module: m.id, moduleType: m.type, drone: this.drone.id, grams: m.grams, expires: m.expires, charge: m.charge, seated: !!m.seated, ...(m.lite && { lite: true }),
        kit: m.kit, lot: m.lot, agency: m.agency, checks: r.checks.map(({ code, ok, detail }) => ({ code, ok, detail })), verdict: r.verdict, reasons: r.reasons })];
    });
  }
  /** One message in, the dock's answers out. */
  async handle(m) {
    if (!m || typeof m !== 'object' || m.v !== 1) return [this.fault('token_wrong', 'unknown protocol version')];
    if (m.dock !== this.id) return [];
    if (m.type === 'policy') {
      const p = { expiry: m.rules?.expiry ?? 'block', charge: m.rules?.charge ?? 'block', minCharge: m.minCharge ?? 50, warnCharge: m.warnCharge ?? 20 };
      if (!checkPolicy(p).ok) return [this.fault('token_wrong', 'policy refused: it breaks the limits, so the old one stays')];
      this.policy = p;
      return this.passports();
    }
    if (m.type !== 'approval') return [this.fault('token_wrong', 'unknown message type')];
    if (this.state !== 'idle') return [this.fault('overlap', 'a swap is already running')]; // set below before the first await
    this.state = 'swapping';
    try { return [await this.#swap(m)]; } finally { this.state = 'idle'; }
  }
  async #swap({ msg, sig }) {
    const f = this.faults, steps = [], rail = { a5: 0, a12: 0, cap5: S.buck.ratedA * S.buck.derate, cap12: S.psu.ratedA * S.psu.derate };
    const o = await openApproval(msg, sig, this.key);
    if (o.code) return this.fault(o.code, 'approval refused before any movement'); // an unsigned message moves nothing
    const a = o.body, base = { incident: a.incident, module: a.module, drone: a.drone, sub: a.sub };
    let t = 0;
    const refuse = (blockedAt, ...reasons) => this.msg('release_result', { ...base, ok: false, blockedAt, reasons, steps, rail });
    if (f.noClock) return refuse('pick', 'clock_unknown');
    if (a.drone !== this.drone.id) return refuse('pick', 'token_wrong');
    const slot = this.slots.findIndex((x) => x?.id === a.module), m = this.slots[slot];
    if (!m) return refuse('pick', 'no_cartridge');
    const gate = checkPair(m, this.drone, this.policy, this.today());
    if (gate.verdict === 'blocked') return refuse('pick', ...gate.checks.filter((c) => c.severity === 'block').map((c) => c.code));

    const run = (name, secs, detail) => {
      if (f.moving) return 'overlap';
      if (f.brownout === name) return 'brownout';
      if (f.jam === name) return 'jam';
      const a5 = phases(nominal())[PHASE[name] ?? 'charging'];
      rail.a5 = Math.max(rail.a5, a5); rail.a12 = Math.max(rail.a12, 2 * S.stepper.supplyA12V + (a5 * S.buck.outV) / S.buck.efficiency / S.psu.v);
      t += secs; steps.push({ name, tMs: Math.round(t * 1000), wire: STEP_WIRES[name], detail });
      return null;
    };
    const deg = slot * SLOT_DEG;
    for (const [name, secs, detail] of [['carousel', 4 + deg / 45, `to slot ${slot} (${deg}° from home)`], ['lift', SECS.lift, 'up to the tag reader, below the drone']]) {
      const bad = run(name, secs, detail); if (bad) return refuse(name, bad);
    }
    if (f.tag) return refuse('nfc', 'tag');
    let bad = run('nfc', SECS.nfc, `tag matches ${m.id}`); if (bad) return refuse('nfc', bad);
    const grams = m.grams + (f.extraG ?? 0);
    if (Math.abs(grams - m.grams) > S.loadCell.tolG) return refuse('weigh', 'weigh');
    if (grams >= this.drone.limitG) return refuse('weigh', 'mass');
    bad = run('weigh', SECS.weigh, `${grams} g measured, passport ${m.grams} g`); if (bad) return refuse('weigh', bad);
    const clock = { synced: true, now: this.now(), bootEpoch: this.bootEpoch };
    const v = await verifyApproval(msg, sig, this.key, { module: m.id, drone: this.drone.id, incident: a.incident }, clock, this.used);
    if (v.code) return refuse('token', v.code);
    const cart = m.lite ? null : this.cartridges.get(m.id); // a Lite module has nothing to arm. The dock knows that from its own list, never from a message
    if (cart && f.cartridgeSilent) return refuse('token', 'link_lost');
    const armed = cart && await cart.arm(msg, sig, t, f.cartBattMv);
    if (armed) return refuse('token', armed);
    bad = run('token', SECS.token, `${cart ? 'dock and cartridge both' : 'dock'} checked the signature, module, drone, time and one-time number${cart ? '' : '. A Lite module has nothing to arm'}`); if (bad) return refuse('token', bad);
    for (const [name, detail] of [['endstop', 'slide held open, lift up to the top stop'], ['release', 'slide let go, lift down, scale reads empty: the latch holds']]) {
      bad = run(name, SECS[name], detail); if (bad) { cart?.released(); return refuse(name, bad); }
    }
    this.latchOpens++;
    return this.msg('release_result', { ...base, ok: true, blockedAt: null, reasons: [], warns: gate.reasons, steps, rail });
  }
  /** Over the scene: does the cartridge drop its payload now? uptimeS counts from the swap's start. Works with the dock and the link gone. */
  drop(moduleId, uptimeS, battMv) {
    const c = this.cartridges.get(moduleId), ok = !!c?.mayRelease(uptimeS, battMv);
    if (ok) c.released();
    return ok;
  }
}

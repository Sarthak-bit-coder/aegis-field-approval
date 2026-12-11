// Dock simulator: runs one launch the way the dock firmware would, from passport pick to latch release.
// It reads the same numbers the Parts, Wiring and Dock tabs show (params, specs, wiring, computed masses) and refuses
// a launch at the first step that breaks a rule. Pure functions, so Node tests and the 100-run sim can drive it.
import { P } from '../params.js';
import { SPECS as S } from '../data/specs.js';
import { MODULES, DRONE, pickModule, signToken, verifyToken, nonce } from './logic.js';
import { moduleMassG } from './mass.js';
import { checkTag, tagText } from '../../Module/Police app software/flow.js';

export const SLOT_DEG = 360 / P.carousel.slots;
export const MAX_DEG = (P.carousel.slots - 1) * SLOT_DEG; // 288: the charge-rail loop never winds more than this from home
export const CHARGE_PCT_PER_MIN = (S.cupCharge.perCupA / (S.cartBattery.mAh / 1000)) * 100 / 60; // 400 mA into 400 mAh
// The src/data/wiring.js link that carries each step, so this code and the Wiring tab cannot drift apart (tests check it).
export const STEP_WIRES = { carousel: 'w6', lift: 'w5', nfc: 'r1', weigh: 'w8', token: 'r2', endstop: 'w9', release: 'w11' };
// Seconds at the firmware's lift speed, 209 mm in about 34 s (firmware/src/main.cpp): 82 mm to the tag reader, 127 mm on to the top, then
// all the way down before the dock reports the swap as done. Worked out, not timed on hardware.
export const LIFT_SECS = { lift: 14, endstop: 21, release: 35 };
// Notes the design already carries; they do not block a launch but a person should read them.
export const WARNINGS = S.cartBattery.vMax < S.latchServo.vMin
  ? [`Latch servo ${S.latchServo.model} needs ${S.latchServo.vMin} V but the cartridge cell gives ${S.cartBattery.vMin} to ${S.cartBattery.vMax} V, so it runs from a boost converter: set that to 5.0 V before connecting it.`] : [];

export const nominal = () => ({
  rel: S.releaseServo.stallA, ctl: S.controller.peakA, cups: S.cupCharge.perCupA * S.cupCharge.cups,
});
// 5 V draw per phase.
export const phases = (c) => ({ releasing: c.rel + c.ctl + c.cups, charging: c.ctl + c.cups });
const PHASE = { endstop: 'releasing', release: 'releasing' }; // every other step runs in the charging phase

/**
 * type: module type to fetch. idleMin: minutes the cups have been charging. Faults for testing:
 * tag 'right'|'wrong'|'blank', extraG (module heavier than its passport), scaleErrG (scale noise), token 'good'|'forged',
 * overlap (firmware bug: carousel starts while the lift is still moving). currents/eff/psuV/stepperA let the sim jitter the circuit.
 * Returns { ok, blockedAt, reason, steps, violations, warnings, rail, chosen }.
 */
export async function runDock({ type, idleMin = 0, tag = 'right', extraG = 0, scaleErrG = 0, token = 'good', overlap = false,
  currents = nominal(), eff = S.buck.efficiency, psuV = S.psu.v, stepperA = S.stepper.supplyA12V, today } = {}) {
  const steps = [], violations = [], busy = new Set();
  const cap5 = S.buck.ratedA * S.buck.derate, cap12 = S.psu.ratedA * S.psu.derate;
  const rail = { a5: 0, a12: 0, cap5, cap12 };
  let t = 0;
  const out = (more) => ({ ok: false, blockedAt: null, reason: '', steps, violations, warnings: WARNINGS, rail, ...more });
  const stop = (blockedAt, reason) => out({ blockedAt, reason });

  // One mechanism step. Refuses to start while another mechanism moves, and checks both rails for the step's phase.
  const step = (name, secs, detail) => {
    const clash = [...busy].filter((x) => x !== name);
    if (clash.length) { violations.push(`${name} started while ${clash.join(' and ')} still moving`); return false; }
    const ph = PHASE[name] ?? 'charging', a = phases(currents)[ph], a12 = 2 * stepperA + (a * S.buck.outV) / eff / psuV;
    rail.a5 = Math.max(rail.a5, a); rail.a12 = Math.max(rail.a12, a12);
    if (a > cap5) violations.push(`5 V ${ph} ${a.toFixed(2)} A is over ${cap5} A`);
    if (a12 > cap12) violations.push(`12 V ${ph} ${a12.toFixed(2)} A is over ${cap12} A`);
    t += secs; steps.push({ name, t, wire: STEP_WIRES[name], detail });
    return !violations.length;
  };

  const mods = MODULES.map((m) => ({ ...m, charge: Math.min(100, m.charge + idleMin * CHARGE_PCT_PER_MIN) }));
  const { results, chosen } = pickModule(type, mods, today);
  steps.push({ name: 'pick', t, detail: results.map((r) => `${r.module.id} ${r.ok ? 'ready' : 'blocked'}`).join(', ') || 'no module of that type' });
  if (!chosen) return stop('pick', `no ready ${type} module`);

  const slot = MODULES.findIndex((m) => m.id === chosen.id), deg = slot * SLOT_DEG;
  if (deg > MAX_DEG) return stop('carousel', `slot ${slot} is ${deg}° from home, past the ${MAX_DEG}° limit`);
  if (overlap) busy.add('lift');
  const seq = (name, secs, detail) => step(name, secs, detail) ? null : stop(violations.some((v) => v.includes('still moving')) ? 'sequence' : 'power', violations.at(-1));
  let r = seq('carousel', 4 + deg / 45, `to slot ${slot} (${deg}° from home)`)
    ?? seq('lift', LIFT_SECS.lift, 'up to the tag reader, below the drone');
  if (r) return r;

  const text = tag === 'right' ? tagText(chosen.id) : tag === 'wrong' ? tagText(MODULES.find((m) => m.id !== chosen.id).id) : '';
  const nv = checkTag(text, chosen.id);
  if ((r = seq('nfc', 1, nv.reason))) return r;
  if (!nv.ok) return stop('nfc', nv.reason);

  const measured = Math.round(moduleMassG(chosen.type) + extraG + scaleErrG);
  if ((r = seq('weigh', 2, `${measured} g measured, passport ${chosen.grams} g`))) return r;
  if (Math.abs(measured - chosen.grams) > S.loadCell.tolG) return stop('weigh', `module weighs ${measured} g, passport says ${chosen.grams} g`);

  let tok = await signToken({ incident: 'DOCK', module: chosen.id, drone: DRONE, expires: t + 600, nonce: nonce() });
  if (token === 'forged') tok = { ...tok, sig: nonce().repeat(4) };
  const v = await verifyToken(tok, { module: chosen.id, drone: DRONE, now: t, used: new Set() });
  if ((r = seq('token', 1, v.reason))) return r;
  if (!v.ok) return stop('token', v.reason);

  r = seq('endstop', LIFT_SECS.endstop, 'slide held open, lift up to the top stop')
    ?? seq('release', LIFT_SECS.release, 'slide let go, lift down, scale reads empty: the latch holds');
  return r ?? out({ ok: true, reason: 'released', chosen });
}

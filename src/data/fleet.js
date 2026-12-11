// Drones, module families and what fits what. One source for the Drone tab, the site pages, the docs and the tests.
// Every mass is either a slicer figure (src/data/prints.json) or an estimate marked as one. Nothing has been weighed or flown.
import { P } from '../params.js';
import prints from './prints.json' with { type: 'json' };
import { SPECS } from './specs.js';

const grams = (id) => { const p = prints.find((x) => x.id === id); if (!p) throw new Error(`no print line ${id}`); return p.grams; };
/** Every printed piece of one module, and of the mount every drone shares (cad/out/print.json). */
const SHELL = ['p-tub', 'p-lid', 'p-cradle', 'p-hook'], MOUNT = ['p-mount-core', 'p-latch-slide', 'p-mount-foot'];
const each = (id) => grams(id) * (id === 'p-mount-foot' ? 4 : 1);
const withSaddle = (saddle) => Math.round(MOUNT.reduce((n, p) => n + each(p), 0) + grams(saddle) + P.mount.legsG + P.mount.strapsG + P.mount.padsG);

export const mountG = (id) => withSaddle(P.mount.drones[id].saddle);

/** Takeoff margin = published max takeoff weight minus the heavier published weight. A maker's attachment limit, where there is one,
 *  caps it. Our mount is an attachment too, so it comes out of whichever is lower. */
const drone = (id, name, X, extra) => {
  const marginG = Math.round((X.mtowKg - X.massKg.at(-1)) * 1000), bracketG = mountG(id);
  return { id, name, massG: Math.round(X.massKg.at(-1) * 1000), mtowG: Math.round(X.mtowKg * 1000), marginG, bracketG, cartridgeMaxG: Math.min(marginG, extra.attachLimitG ?? Infinity) - bracketG, ...extra };
};
export const DRONES = [
  drone('x10', 'Skydio X10', P.x10, { attachLimitG: P.drone.attachLimitG, speedMs: 16, hoverMin: 35, binds: "Skydio's 385 g attachment limit", src: 'https://www.skydio.com/x10/technical-specs', status: 'Published by Skydio: 2,160 g heaviest version, 2,750 g max takeoff, 385 g attachments' }),
  drone('m4td', 'DJI Matrice 4TD', P.m4td, { speedMs: 15, hoverMin: 47, binds: "DJI's max takeoff weight", src: 'https://enterprise.dji.com/dock-3/specs', status: 'Published by DJI: 1,850 g, 2,090 g max takeoff. DJI is restricted for many US agencies' }),
];

/** The printed box, frame, latch and electronics are the same in every module. Light and standard differ only in the contents. */
export const electronicsG = Object.values(SPECS.cartElectronicsG).reduce((a, b) => a + b, 0);
/** Grams read from a real scale, by the ids on the Parts page. Empty until the team weighs something. */
export const WEIGHED = {};
export const commonG = SHELL.reduce((s, id) => s + grams(id), 0);
/** An empty module: estimated, not weighed. */
export const emptyG = Math.round(commonG + electronicsG);
/** The Lite module: one open basket under the same lid, with a tag and a strap. No servo, battery or board. Screws, tag and strap are estimates. */
export const LITE = { shellG: Math.round(grams('p-lite-basket') + grams('p-lid')), otherG: 22 };
LITE.emptyG = Math.round(grams('p-lite-basket') + grams('p-lid') + LITE.otherG);
export const VERSIONS = { L: { name: 'Light' }, S: { name: 'Standard' } };

// Standard payload grams come from specs.js (the dock and the passports use those). Light ones are estimates of lighter bench items.
const family = (type, name, purpose, standard, light) => ({ type, name, purpose, versions: { L: light, S: { payloadG: SPECS.payloadG[type], ...standard } } });
export const FAMILIES = [
  family('BLD', 'Bleed control', 'Stop severe bleeding', { contents: 'Windlass tourniquet' }, { contents: 'Compressed gauze (34 g, published by North American Rescue)', payloadG: SPECS.lightG.BLD }),
  family('NAL', 'Overdose response', 'Reverse an opioid overdose', { contents: 'Two nasal sprays, gloves and a face shield (printed dummies on the bench)', payloadG: 42 }, { contents: 'One nasal spray (printed dummy on the bench)', payloadG: SPECS.lightG.NAL }),
  family('COM', 'Communications', 'Let a stranded person talk to responders', { contents: 'Old phone or radio' }, { contents: 'Small two-way radio board, speaker and microphone', payloadG: SPECS.lightG.COM }),
  family('FLT', 'Flotation', 'Keep a person in the water afloat', { contents: 'Weighted flotation dummy' }, { contents: 'Small manual-inflate float', payloadG: SPECS.lightG.FLT }),
];

export const MODULE_VERSIONS = FAMILIES.flatMap((f) => Object.entries(f.versions).map(([v, c]) => ({
  id: `${f.type}-${v}`, type: f.type, version: v, name: `${f.name}, ${VERSIONS[v].name.toLowerCase()}`, family: f.name, purpose: f.purpose, ...c,
  massG: Math.round(commonG + electronicsG + c.payloadG),
})));

/** Grams left under the drone's takeoff limit with its mount and this module on board. Negative = it does not fit. */
export const marginG = (d, m) => d.cartridgeMaxG - m.massG;
export const fits = (d, m) => marginG(d, m) >= 0;
export const fitTable = () => MODULE_VERSIONS.map((m) => ({ ...m, fits: Object.fromEntries(DRONES.map((d) => [d.id, { ok: fits(d, m), marginG: marginG(d, m) }])) }));

/** Other drones, by the weight the maker lets them carry. Same numbers and sources as cad/DRONE-FIT.md. Only the X10 and 4TD have a saddle of their own. */
const other = (name, limitG, how, src, saddle = 'p-saddle-any') => ({ name, limitG, how, src, saddle });
export const CARRY = [
  other('DJI Mavic 3T', 130, 'takeoff limit minus drone weight', 'https://enterprise.dji.com/mavic-3-enterprise/specs'),
  other('Parrot ANAFI USA', 144, 'takeoff limit minus drone weight', 'https://www.parrot.com/en/drones/anafi-usa/technical-specifications'),
  other('DJI Matrice 4T', 200, 'stated by DJI', 'https://enterprise.dji.com/matrice-4-series/specs', 'p-saddle-m4td'),
  other('DJI Matrice 4TD', 240, 'takeoff limit minus drone weight, not confirmed', 'https://enterprise.dji.com/dock-3/specs', 'p-saddle-m4td'),
  other('DJI Matrice 30T', 299, 'takeoff limit minus drone weight', 'https://www.dji.com/support/product/matrice-30'),
  other('Autel EVO Max 4T', 379, 'takeoff limit minus drone weight', 'https://auteldrones.com/products/evo-max-4t'),
  other('Skydio X10', 385, 'attachment limit stated by Skydio', 'https://www.skydio.com/x10/technical-specs', 'p-saddle-x10'),
  other('Holybro X500 V2 kit', 1000, 'stated by Holybro', 'https://docs.holybro.com/drone-development-kit/px4-development-kit-x500v2'),
  other('Freefly Astro', 1500, 'stated by Freefly', 'https://freeflysystems.com/knowledge-base/what-is-the-maximum-payload-capacity-of-astro'),
  other('DJI Matrice 350 RTK', 2700, 'stated by DJI', 'https://enterprise-insights.dji.com/blog/dji-matrice-400-vs.-m350-rtk-detailed-upgrade-overview'),
  other('DJI Matrice 400', 6000, 'stated by DJI', 'https://enterprise.dji.com/matrice-400/specs'),
].map((d) => { const room = d.limitG - withSaddle(d.saddle); return { ...d, fullG: room - emptyG, liteG: room - LITE.emptyG }; }); // grams left for the contents

/** Balance point of the module itself: mm below the centre of its shell. The shell, latch and electronics count as centred in the shell;
 *  the frame and contents sit in the middle of the pouch. Arithmetic, not a measurement. */
export const balancePoint = (m) => (grams('p-cradle') + m.payloadG) * (P.cartridge.h + P.cartridge.cradle[2]) / 2 / m.massG;

/**
 * How far the centre of gravity moves with a cartridge on, in mm. `down` assumes the drone's own centre is at half its height and the
 * module hangs under the mount; `along` is the shift if the cartridge sits `offMm` off centre. Arithmetic, not a measurement.
 */
export function cgShift(d, m, offMm = 5) {
  const X = P[d.id], total = d.massG + d.bracketG + m.massG, arm = X.height / 2 + P.mount.drop;
  return { down: m.massG * arm / total, along: m.massG * offMm / total };
}

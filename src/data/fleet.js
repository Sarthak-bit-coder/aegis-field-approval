// Drones, module families and what fits what. One source for the Drone tab, the site pages, the docs and the tests.
// Every mass is either a slicer figure (src/data/prints.json) or an estimate marked as one. Nothing has been weighed or flown.
import { P } from '../params.js';
import prints from './prints.json' with { type: 'json' };
import { SPECS } from './specs.js';

const grams = (id) => { const p = prints.find((x) => x.id === id); if (!p) throw new Error(`no print line ${id}`); return p.grams; };
/** Every printed piece of one module, and of the mount every drone shares (cad/out/print.json). */
const SHELL = ['p-tub', 'p-lid', 'p-cradle', 'p-hook'], MOUNT = ['p-mount-core', 'p-latch-slide', 'p-mount-foot'];
const each = (id) => grams(id) * (id === 'p-mount-foot' ? 4 : 1);
export const withSaddle = (saddle) => Math.round(MOUNT.reduce((n, p) => n + each(p), 0) + grams(saddle) + P.mount.legsG + P.mount.strapsG + P.mount.padsG);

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

/** There is one module design. A light and a standard kit differ only in what is in the pouch. */
export const electronicsG = Object.values(SPECS.cartElectronicsG).reduce((a, b) => a + b, 0);
/** Grams read from a real scale, by the ids on the Parts page. Empty until the team weighs something. */
export const WEIGHED = {};
export const commonG = SHELL.reduce((s, id) => s + grams(id), 0) - SPECS.printSupportG;
/** An empty module: estimated, not weighed. */
export const emptyG = Math.round(commonG + electronicsG);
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

/** Drones by the weight the maker lets them carry. Same numbers and sources as cad/DRONE-FIT.md. Only the X10 and Matrice 4 have a saddle of their own.
 *  `police` is one public record that a department has or had the drone, not a promise to lend it or approve this module. */
const other = (name, limitG, how, src, saddle, police = null) => ({ name, limitG, how, src, saddle, police });
export const CARRY = [
  other('DJI Mavic 3T', 130, 'takeoff limit 1,050 g minus 920 g', 'https://enterprise.dji.com/mavic-3-enterprise/specs', 'p-saddle-any', ['El Monte PD, CA', 'https://elmonteca.gov/DocumentCenter/View/6261/Military-Equipment-Inventory_2023-Update']),
  other('Parrot ANAFI USA', 144, 'takeoff limit 644 g minus 500 g', 'https://www.parrot.com/en/drones/anafi-usa/technical-specifications', 'p-saddle-any'),
  other('DJI Matrice 4T', 200, 'stated by DJI', 'https://enterprise.dji.com/matrice-4-series/specs', 'p-saddle-m4td', ['El Cerrito PD, CA, two ordered', 'https://www.elcerrito.gov/DocumentCenter/View/23356/2026-Military-Equipment-Inventory']),
  other('DJI Matrice 4TD', 240, 'takeoff limit 2,090 g minus 1,850 g', 'https://enterprise.dji.com/dock-3/specs', 'p-saddle-m4td', ['Sacramento PD, CA, planned purchase', 'https://www.cityofsacramento.gov/content/dam/portal/police/Transparency/Military-Use-Reports/2025-2026/2026_0611_0800_%20AMEUR%202026%20Draft%20Report.pdf']),
  other('DJI Matrice 30T', 299, 'takeoff limit 4,069 g minus 3,770 g', 'https://www.dji.com/support/product/matrice-30', 'p-saddle-any', ['El Monte PD, CA', 'https://elmonteca.gov/DocumentCenter/View/6261/Military-Equipment-Inventory_2023-Update']),
  other('Autel EVO Max 4T', 379, 'takeoff limit 1,999 g minus 1,620 g', 'https://auteldrones.com/products/evo-max-4t', 'p-saddle-any', ['El Monte PD, CA', 'https://elmonteca.gov/DocumentCenter/View/6261/Military-Equipment-Inventory_2023-Update']),
  other('Skydio X10', 385, 'stated by Skydio', 'https://www.skydio.com/products/attachments', 'p-saddle-x10', ['Sedgwick County Sheriff, KS', 'https://dronexl.co/2025/11/13/dji-skydio-sedgwick-pd-upgrade-drone-fleet']),
  other('Autel EVO II Dual 640T', 863, 'NOT confirmed: 2,000 g is the older version\'s takeoff limit, minus 1,137 g', 'https://dronexl.co/2020/12/15/dji-mavic-2-enterprise-advanced-versus-autel-evo-ii-dual-640t', 'p-saddle-any', ['El Monte PD, CA', 'https://elmonteca.gov/DocumentCenter/View/6261/Military-Equipment-Inventory_2023-Update']),
  other('Holybro X500 V2 kit', 1000, 'stated by Holybro with a 5,000 mAh battery', 'https://docs.holybro.com/drone-development-kit/px4-development-kit-x500v2', 'p-saddle-any'),
  other('DJI Matrice 210 V2, no longer made', 1340, 'stated by DJI', 'https://www.dji.com/support/product/matrice-200-series-v2', 'p-saddle-any', ['Sedgwick County Sheriff, KS, flew a Matrice 210, now replaced', 'https://dronexl.co/2025/11/13/dji-skydio-sedgwick-pd-upgrade-drone-fleet']),
  other('Freefly Astro', 1500, 'stated by Freefly', 'https://freeflysystems.com/knowledge-base/what-is-the-maximum-payload-capacity-of-astro', 'p-saddle-any'),
  other('DJI Matrice 300 RTK', 2700, 'listed by a DJI dealer', 'https://www.heliguy.com/blogs/posts/dji-drone-payload-compatibility-and-maximum-payload-capacity-guide/', 'p-saddle-any', ['Santa Monica PD, CA', 'https://www.santamonica.gov/media/Police/Documents/AB%20481%20Annual%20Report%202024%20-%20Final.pdf']),
  other('DJI Matrice 350 RTK', 2700, 'stated by DJI', 'https://enterprise-insights.dji.com/blog/dji-matrice-400-vs.-m350-rtk-detailed-upgrade-overview', 'p-saddle-any', ['El Monte PD, CA', 'https://elmonteca.gov/DocumentCenter/View/6261/Military-Equipment-Inventory_2023-Update']),
  other('Freefly Astro Max', 3000, 'stated by Freefly', 'https://freeflysystems.com/astro/specs', 'p-saddle-any'),
  other('Inspired Flight IF800', 3000, 'listed by a dealer, 1,500 g in normal use', 'https://measur.ca/products/inspired-flight-if800', 'p-saddle-any'),
  other('DJI Matrice 400', 6000, 'stated by DJI', 'https://enterprise.dji.com/matrice-400/specs', 'p-saddle-any'),
  other('Draganfly Commander 3XL', 9979, '22 lb, stated by Draganfly', 'https://draganfly.com/commander-3-xl/', 'p-saddle-any'),
].map((d) => ({ ...d, roomG: d.limitG - withSaddle(d.saddle) - emptyG })); // grams left for the contents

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

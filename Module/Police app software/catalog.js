// The fleet's data: drones, kits (a light and a standard version of each purpose) and the cartridges in each dock.
// Chat B's CAD and budget read the kit masses from here. Every figure says where it came from; none has been measured by the team.
import { MODULES } from '../../src/practice/logic.js';
import { SPECS as S } from '../../src/data/specs.js';
import { shellG, elecG } from '../../src/practice/mass.js';

/**
 * marginG: published max takeoff weight minus the heaviest published weight. attachG: the maker's own limit for an attachment.
 * The smaller one binds, and our drone mount (latch, saddle, legs, straps, pads) comes out of it. What is left is limitG, the room for a
 * cartridge. Same figures as src/data/fleet.js; tests compare them. Skydio's page, read December 2026: 2.75 kg max, 2.16 kg heaviest.
 * speedMs: with obstacle sensing on, because a dock launch flies itself. hoverMin: maker's lab figure with nothing attached.
 */
export const DRONES = [
  { id: 'X10-1', name: 'Skydio X10', dock: 'dock-01', marginG: 590, attachG: 385, bracketG: 152, massG: 2160, speedMs: 16, hoverMin: 35, maxWindMs: 12.8,
    src: 'published attachment limit, not tested by us', url: 'https://www.skydio.com/x10/technical-specs', at: { lat: 37.5503, lon: -121.9700 } },
  { id: 'M4TD-1', name: 'DJI Matrice 4TD', dock: 'dock-02', marginG: 240, bracketG: 155, massG: 1850, speedMs: 15, hoverMin: 47, maxWindMs: 12,
    src: 'published takeoff margin, not tested by us', url: 'https://enterprise.dji.com/dock-3/specs', at: { lat: 37.5440, lon: -121.9885 } },
].map((d) => ({ ...d, limitG: Math.min(d.marginG, d.attachG ?? Infinity) - d.bracketG }));
/** The most any drone here can carry. A module heavier than this is for the bench only. */
export const maxLimitG = Math.max(...DRONES.map((d) => d.limitG));

// Payload masses marked "estimate" are guesses to design against. Weigh the real items before trusting a verdict that is close.
export const KITS = {
  BLD: { light: { payloadG: S.lightG.BLD, has: 'compressed packing gauze', lacks: 'no tourniquet', src: 'published by North American Rescue' },
    standard: { payloadG: S.payloadG.BLD, has: 'a tourniquet', lacks: '', src: 'trainer tourniquet, about 2.7 oz' } },
  NAL: { light: { payloadG: S.lightG.NAL, has: 'one naloxone spray', lacks: 'no second dose', src: 'printed trainer spray' },
    standard: { payloadG: 42, has: 'two naloxone sprays, gloves and a face shield', lacks: '', src: 'estimate' } },
  COM: { light: { payloadG: S.lightG.COM, has: 'a small two-way radio board, speaker and microphone', lacks: 'no screen', src: 'estimate' },
    standard: { payloadG: S.payloadG.COM, has: 'a phone', lacks: '', src: 'estimate' } },
  FLT: { light: { payloadG: S.lightG.FLT, has: 'a small float the person inflates', lacks: 'they must be able to pull the tab', src: 'estimate' },
    standard: { payloadG: S.payloadG.FLT, has: 'a full flotation aid', lacks: '', src: 'ballast estimate' } },
};

/**
 * The Lite module: an open basket, a tag and a strap. It has no battery, board or latch, so it cannot be armed and cannot drop anything:
 * the drone lands and a person opens the strap. 68 g from the slicer and estimates (cad/DRONE-FIT.md), never weighed.
 */
export const LITE_G = 68;
/** A light and a standard kit use the same box and pouch frame. Only the contents differ. */
export const kitMassG = (type, kit, lite = false) => Math.round((lite ? LITE_G : shellG + elecG) + KITS[type][kit].payloadG);
/** A label worked out from the grams, never a check: a typed label must not be able to overrule the scale. */
export const weightClass = (grams, drones = DRONES) => (grams < Math.min(...drones.map((d) => d.limitG)) ? 'light' : 'standard');

// Made-up passports, except the masses. Dock 1 is the practice run's carousel (logic.js). Dock 2 serves the 4TD.
const EXTRA = { 'BLD-01': 'light', 'NAL-01': 'light', 'NAL-02': 'light', 'COM-01': 'light', 'FLT-01': 'light' };
const DOCK2 = [
  { id: 'BLD-11', type: 'BLD', kit: 'light', expires: '2028-08', charge: 94 },
  { id: 'NAL-11', type: 'NAL', kit: 'light', expires: '2027-11', charge: 97 },
  { id: 'NAL-12', type: 'NAL', kit: 'light', expires: '2027-03', lite: true },
  { id: 'COM-11', type: 'COM', kit: 'light', expires: '2030-06', charge: 91 },
  { id: 'NAL-13', type: 'NAL', kit: 'light', expires: '2028-02', lite: true }, // the two Lite ones are all the 4TD has room for
];
const stamp = (m) => ({ lot: `DEMO-${m.id}`, agency: 'Example PD (made up)', ...m });

/** Every cartridge in the fleet now. A function, because a plugged-in module changes dock 1's list. */
export const stock = () => [
  ...MODULES.map((m) => { const kit = m.kit ?? EXTRA[m.id] ?? 'standard'; return stamp({ ...m, dock: 'dock-01', kit, ...(KITS[m.type] && { grams: kitMassG(m.type, kit) }) }); }),
  ...DOCK2.map((m) => stamp({ ...m, dock: 'dock-02', seated: !m.lite, charge: m.charge ?? null, grams: kitMassG(m.type, m.kit, m.lite) })),
];

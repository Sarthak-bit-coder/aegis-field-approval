// The fleet's data: drones, kits (a light and a standard version of each purpose) and the cartridges in each dock.
// Chat B's CAD and budget read the kit masses from here. Every figure says where it came from; none has been measured by the team.
import { MODULES } from '../../src/practice/logic.js';
import { SPECS as S } from '../../src/data/specs.js';
import { shellG, elecG } from '../../src/practice/mass.js';
import { CARRY, emptyG, withSaddle } from '../../src/data/fleet.js';

/** Part of every drone's limit we leave unused, so a first flight is not at the edge (cad/DRONE-FIT.md). */
export const KEEP_BACK = 0.2;
/** Room for a loaded module: the limit, less what we keep back, less our mount. Can be below zero. */
export const roomG = (limit, mount) => Math.floor(limit * (1 - KEEP_BACK)) - mount;

/**
 * marginG: published max takeoff weight minus the heaviest published weight. attachG: the maker's own limit for an attachment.
 * The smaller one binds. We keep 20 % of it back, and our drone mount (latch, saddle, legs, straps, pads) comes out of the rest. What is
 * left is limitG, the room for a cartridge. Weights come from src/data/fleet.js. Skydio's page, read December 2026: 2.75 kg max, 2.16 kg
 * heaviest. speedMs: the X10's is with obstacle sensing on; for the Matrice 350 it is our own planning figure, under DJI's 23 m/s. hoverMin: maker's lab figure with nothing attached.
 */
export const DRONES = [
  { id: 'X10-1', name: 'Skydio X10', dock: 'dock-01', marginG: 590, attachG: 385, bracketG: withSaddle('p-saddle-x10'), massG: 2160, speedMs: 16, hoverMin: 35, maxWindMs: 12.8,
    src: 'published attachment limit, not tested by us', url: 'https://www.skydio.com/x10/technical-specs', at: { lat: 37.5503, lon: -121.9700 } },
  { id: 'M350-1', name: 'DJI Matrice 350 RTK', dock: 'dock-02', marginG: 2730, attachG: 2700, bracketG: withSaddle('p-saddle-any'), massG: 6470, speedMs: 15, hoverMin: 55, maxWindMs: 12,
    src: 'payload limit stated by DJI, not tested by us', url: 'https://enterprise.dji.com/matrice-350-rtk/specs', at: { lat: 37.5440, lon: -121.9885 } },
].map((d) => ({ ...d, limitG: roomG(Math.min(d.marginG, d.attachG ?? Infinity), d.bracketG) }));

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

/** There is one module. A light and a standard kit differ only in what is in its pouch. */
export const kitMassG = (type, kit) => Math.round(shellG + elecG) + KITS[type][kit].payloadG;

/** Drones the maker lets carry our mount and empty module, lightest first, for the fleet page. contentsG: room for contents with 20 % kept back. */
export const CATALOG = CARRY.filter((d) => d.roomG > 0).map((d) => ({ ...d, sure: !/^(NOT|listed)/.test(d.how), contentsG: Math.max(0, roomG(d.limitG, withSaddle(d.saddle)) - emptyG) }));
/** A label worked out from the grams, never a check: a typed label must not be able to overrule the scale. */
export const weightClass = (grams, drones = DRONES) => (grams < Math.min(...drones.map((d) => d.limitG)) ? 'light' : 'standard');

// Made-up passports, except the masses. Dock 1 is the practice run's carousel (logic.js). Dock 2 serves the bigger drone, so it holds the standard kits.
const EXTRA = { 'BLD-01': 'light', 'NAL-01': 'light', 'NAL-02': 'light', 'COM-01': 'light', 'FLT-01': 'light' };
const DOCK2 = [
  { id: 'BLD-11', type: 'BLD', kit: 'standard', expires: '2028-08', charge: 94 },
  { id: 'NAL-11', type: 'NAL', kit: 'standard', expires: '2027-11', charge: 97 },
  { id: 'NAL-12', type: 'NAL', kit: 'light', expires: '2027-03', charge: 88 },
  { id: 'COM-11', type: 'COM', kit: 'standard', expires: '2030-06', charge: 91 },
  { id: 'FLT-11', type: 'FLT', kit: 'standard', expires: '2029-04', charge: 96 },
];
const stamp = (m) => ({ lot: `DEMO-${m.id}`, agency: 'Example PD (made up)', ...m });

/** Every cartridge in the fleet now. A function, because a plugged-in module changes dock 1's list. */
export const stock = () => [
  ...MODULES.map((m) => { const kit = m.kit ?? EXTRA[m.id] ?? 'standard'; return stamp({ ...m, dock: 'dock-01', kit, ...(KITS[m.type] && { grams: kitMassG(m.type, kit) }) }); }),
  ...DOCK2.map((m) => stamp({ ...m, dock: 'dock-02', seated: true, grams: kitMassG(m.type, m.kit) })),
];

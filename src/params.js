// All dimensions in millimeters. They follow the CAD in cad/ (npm run cad brings its parts in); nothing has been printed or measured yet.
// Coordinates: Y up, origin at the lift axis on the floor under the base.
// Ask before changing any dimension: the site and the CAD must stay in sync.

export const P = {
  base: { w: 600, d: 420, t: 20, cornerBrackets: 8, offsetX: -40 },
  deck: { w: 420, d: 420, t: 6, heightAboveBase: 360, post: 20, opening: [90, 150] },
  // Heights above the base top. slotHeight and seatHeight: bottom of the pouch frame in a cup and when latched.
  // platformRest: top of the lift platform when it is down. It travels 209 mm and meets a module 16 mm up.
  lift: { screwLength: 300, travel: 209, slotHeight: 176, seatHeight: 369, platformRest: 160, rodDia: 8, rodLength: 300, rodSpacing: 178 },
  carousel: { dia: 382, slots: 5, slotRadius: 137, cup: [140, 80], centerOffset: 137, bearing: 152.4 },
  drone: { plate: 300, plateT: 8, attachLimitG: 385, dropperRef: [160, 67], dropperRefG: 257 }, // Skydio numbers unverified
  // Skydio X10 published envelope (skydio.com/x10/technical-specs, read 2026-11-27): unfolded with propellers
  // 790 x 650 x 145 mm; 2.11 to 2.16 kg with battery; max takeoff 2.75 kg (skydio.com/x10/technical-specs, read 2026-12-09). The shape inside the envelope is a guess.
  x10: { length: 790, width: 650, height: 145, massKg: [2.11, 2.16], mtowKg: 2.75, body: [140, 90, 300], rotorR: 140, legH: 50 },
  // DJI Matrice 4TD (Dock 3 aircraft), enterprise.dji.com/dock-3/specs read 2026-11-30: 377.7 x 416.2 x 212.5 mm without
  // propellers; 1,850 g; max takeoff 2,090 g; wheelbase 498.5 mm diagonal, 341.6 mm front to rear. Shape, propeller
  // radius and where a bracket could attach are guesses. DJI drones are restricted for many US agencies.
  m4td: { length: 377.7, width: 416.2, height: 212.5, massKg: [1.85, 1.85], mtowKg: 2.09, wheelbase: 498.5, frontRear: 341.6,
    body: [150, 95, 280], rotorR: 135, legH: 70 },
  // The drone mount: a latch core on its own four legs, a slide, and a saddle that changes with the drone. Every drone stands at the
  // same height. height: feet to belly. drop: belly to the middle of the module. strapZ: strap position fore and aft of centre.
  // legsG, strapsG and padsG are estimates; the printed pieces are in the print list.
  mount: { height: 134.5, drop: 61.5, foot: 222, strapW: 25, slide: 5, legsG: 14, strapsG: 14, padsG: 8, drones: { x10: { saddle: 'p-saddle-x10', strapZ: 45 }, m4td: { saddle: 'p-saddle-m4td', strapZ: 40 } } },
  cartridge: {
    l: 130, w: 70, h: 60, fillet: 6, targetMassG: 250,
    cradle: [110, 70, 40],   // pouch frame: length, width, depth. The same for light and standard modules
  },
  layout: { liftTowerX: 110 },
  bed: { name: 'Anycubic Kobra 3 Max', x: 420, y: 420, z: 500, warnOver: 400 },
};

export const baseTop = P.base.t;
export const deckY = baseTop + P.deck.heightAboveBase;

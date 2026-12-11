// Spec numbers the bench checks (tests/sim.test.js) run on. Each has a source; prices and specs checked 2026-11-30.
// Reseller numbers vary, so each check uses the conservative end of the range. Measure on the bench before trusting any of them.

export const SPECS = {
  // Dock 5 V rail
  releaseServo: { model: 'MG90S', stallA: 0.7, src: 'protosupplies.com MG90S: measured stall about 700 mA' },
  controller: { model: 'ESP32 DevKitC-32E', peakA: 0.25, src: 'Espressif ESP32 datasheet: Wi-Fi TX up to about 240 mA' },
  cupCharge: { perCupA: 0.4, cups: 5, src: 'TP4056 datasheet: I = 1200 / Rprog; 3 kΩ gives 400 mA' },
  buck: { outV: 5, ratedA: 10, derate: 0.8, efficiency: 0.88, src: '12 V to 5 V 10 A (50 W) buck modules; run at 80% of rating' },
  psu: { v: 12, ratedA: 5, derate: 0.8, src: '12 V 5 A (60 W) adapter; run at 80% of rating' },
  // Steppers: 17HS4401-class NEMA 17, 0.40 N·m holding, 1.5 Ω coils, run at 1.0 A RMS on TMC2209
  stepper: { holdingNm: 0.40, usableFraction: 0.5, coilOhm: 1.5, runA: 1.0, supplyA12V: 0.6, src: '17HS4401 listings: 40 N·cm holding, 1.5 to 1.7 A; usable torque at speed taken as half of holding' },
  leadScrew: { leadMm: 8, efficiency: 0.3, src: 'T8 x 8 trapezoidal screw with brass nut; 0.25 to 0.4 efficiency is typical, 0.3 used' },
  // Cartridge power and the dock scale. shortcut: charge is treated as constant current to 100%; a real TP4056 tapers above about 80%.
  cartBattery: { mAh: 400, vMin: 3.3, vMax: 4.2, src: '400 mAh 1S LiPo (parts list); 1S cell is 3.3 V empty to 4.2 V full' },
  latchServo: { model: 'MG90S', vMin: 4.8, vMax: 6, src: 'MG90S listings: 4.8 to 6 V; the wiring notes already flag this against the 1S LiPo' },
  loadCell: { errG: 5, tolG: 15, src: '1 kg cell with HX711: about 5 g noise assumed; the dock refuses a module more than 15 g off its passport' },
  // Go or no-go limits for the field app. UNVERIFIED team placeholders: confirm each number against the Skydio X10 spec sheet and local flight rules.
  flight: { maxWindMs: 10, maxGustMs: 12, minTempC: -10, maxTempC: 40, maxPrecipMmH: 2, src: 'placeholders, not manufacturer figures' },
  // Mechanics
  drone: { massKg: 2.14, friction: 0.35, src: 'Skydio X10 published 2.11 to 2.14 kg with battery; PLA on PLA sliding friction about 0.3 to 0.4' },
  // Cup charge pins: low-force pogo pins. Standard Mill-Max pins are 60 gf at mid-stroke and 95 gf at full stroke, so two of them
  // can push up 190 g, more than the lightest module weighs. Low-force springs (about 35 gf) keep it seated.
  pogo: { count: 2, midStrokeGf: 35, src: 'mill-max.com: standard 25 gf initial, 60 gf mid-stroke, 95 gf full; lower-force springs available' },
  // Module masses (grams). Every line matches the table in cad/DRONE-FIT.md: seller listings and estimates, empty pouch included, payloads are team estimates.
  cartElectronicsG: { esp32c3: 2.5, lipo: 9, tp4056: 2, mg90s: 13.4, boost: 2.5, tagLedsAndSwitch: 2.6, wiresAndTape: 5, studsScrewsAndContacts: 27, emptyPouch: 10 },
  printSupportG: 2.6, // throw-away support in the pouch frame print, from the slicer; it does not fly
  // Payloads are estimates: trainer tourniquet about 2.7 oz; printed spray 6 g. The COM phone (100 g) and FLT ballast (82 g)
  // were set to match the practice-run passports; weigh the real items and update both.
  payloadG: { BLD: 77, NAL: 6, COM: 100, FLT: 222 },
  // The light version of each: compressed gauze (34 g, published by North American Rescue); the rest are estimates.
  lightG: { BLD: 34, NAL: 6, COM: 36, FLT: 110 },
};

export const g = 9.81;

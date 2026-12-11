// Module masses computed from the print list and the spec numbers, so passports follow the parts instead of being typed in.
// logic.js (passports) and dock.js (load-cell check) read this; tests/sim.test.js computes the same sum on its own.
import prints from '../data/prints.json' with { type: 'json' };
import { SPECS as S } from '../data/specs.js';

const SHELL = ['p-tub', 'p-lid', 'p-cradle', 'p-hook'];
const grams = (id) => prints.find((p) => p.id === id).grams;

export const shellG = SHELL.reduce((s, id) => s + grams(id), 0) - S.printSupportG;
export const elecG = Object.values(S.cartElectronicsG).reduce((a, b) => a + b, 0);
/** The demo dock holds the light version of each module, because those are the ones the X10 can lift. A plugged-in module has one version. */
export const moduleMassG = (type) => Math.round(shellG + elecG + (S.lightG[type] ?? S.payloadG[type]));

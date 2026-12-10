// Aegis call parser: turns a (made-up) 911 call transcript into structured fields. Free, local, no network.
// It only describes the call. It never approves a release, picks a drone or prepares a module: the officer app's keyword
// rules plus the weight, charge and expiry checks still decide everything, and the officer still chooses.
//
//   import { parseCall } from './parser.js';  parseCall(text) -> see SCHEMA in README.md
import { features, normalise } from './features.js';

const LEX = {
  injuries: [
    ['severe bleeding', /bleed|blood|hemorrhag|spurt|gush|pouring|soak/], ['gunshot wound', /\bshot\b|gunshot|gunfire|shots fired/],
    ['stab or cut wound', /stab|slash|slic|gash|lacerat|machete|knife|cut (his|her|their|my)/], ['amputation', /amputat|severed|lost a finger|cut off (his|her)/],
    ['crush or impalement', /crush|mangled|impale|rebar/], ['not breathing', /not breathing|stopped breathing|barely breathing|gurgl|every few seconds/],
    ['unresponsive', /unresponsive|will not wake|can not wake|passed out|not waking|nodding|slumped|collapsed/], ['blue or gray skin', /\bblue\b|gray|grey/],
    ['in the water', /drown|went under|going under|in the water|struggling|swept|face down|capsiz/], ['chest pain', /chest pain/],
    ['seizure', /seizure/], ['possible fracture', /broke|fractur|bone sticking/], ['burn', /\bburn/],
  ],
  hazards: [
    ['weapon', /knife|gun|shoot|shot|armed|machete|weapon/], ['fire', /fire|smoke|flame|wildfire/], ['traffic', /highway|traffic|road|crash|i-\d+|interstate/],
    ['water', /water|river|lake|current|surf|waves|ice|flood|harbor|bay|ocean|pond|quarry/], ['weather', /dark|storm|snow|lightning|fog|cold|freezing/],
    ['gas', /\bgas (leak|smell)|smell gas|gas in/], ['electrical', /power line|sparking|wire/], ['animal', /\bdog\b|bear|snake/],
    ['terrain', /cliff|ledge|steep|ridge|canyon|cave|(?:the|a|old|collapsed) mine\b|peak|summit|mountain|rocks/], ['needles or drugs', /needle|syringe|fentanyl|heroin/],
  ],
  callTypes: [
    ['shooting', /\bshot\b|shooting|gunfire|shots fired/], ['stabbing or assault', /stab|slash|attack|machete/],
    ['overdose', /overdos|narcan|fentanyl|heroin|pills|needle|oxy|snort|pressed pill|using/], ['water rescue', /drown|went under|capsiz|rip current|through the ice|swept|into the (river|water|surf)/],
    ['lost or stranded', /lost|stranded|stuck|trapped|missing|cut off|no signal|no reception|no cell|snowed in/],
    ['traffic collision', /crash|wreck|hit by a|collision/], ['fire', /on fire|flames|wildfire/], ['medical', /chest pain|seizure|stroke|fever|asthma|diabetic|allerg|faint/],
    ['injury', /bleed|blood|cut|wound|fell|impale/], ['crime report', /stole|stolen|broke into|shoplift|suspicious|keyed/], ['disturbance', /party|fight|yelling|drunk/],
  ],
};
// Phrases the app's keyword layer can match. Found ones are returned so the officer sees why.
export const MODULE_KEYWORDS = {
  BLD: ['bleeding', 'blood', 'stabbed', 'shot', 'gunshot', 'wound', 'gash', 'tourniquet', 'amputated', 'hemorrhaging', 'spurting', 'slashed', 'impaled', 'laceration', 'artery', 'mangled'],
  NAL: ['overdose', 'overdosed', 'narcan', 'naloxone', 'fentanyl', 'heroin', 'pills', 'needle', 'oxy', 'not breathing', 'blue lips', 'pinpoint pupils', 'unresponsive', 'snorted', 'nodding'],
  FLT: ['drowning', 'went under', 'going under', 'capsized', 'rip current', 'through the ice', 'swept away', 'in the water', 'can not swim', 'overboard', 'struggling in the water'],
  COM: ['lost', 'stranded', 'no signal', 'no reception', 'no cell service', 'phone is dying', 'radio is dead', 'trapped', 'missing', 'lost contact', 'cut off', 'stopped answering'],
};

const PLACE = /\b(\d{1,5} [A-Z0-9][\w.]*(?: [A-Z][\w.]*)* (?:Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Lane|Ln|Way|Blvd|Court|Ct)\b|(?:corner of|intersection of) [\w ]+? and \w+|(?:highway|route|i-|interstate|exit) ?\d+[\w ]*?(?=[,.!]|$| near| at)|mile marker \d+|apartment \w+(?: on \w+)?|room \d+)/i;
const AT_PLACE = /\b(?:at|near|by|on) (the [a-z0-9' ]{3,40}?(?:park|lot|station|school|gym|beach|pier|bridge|campground|site|court|library|mall|fairgrounds|ramp|dock \w|dock|trail|trailhead|summit trail|lake|river|quarry|yard|platform|fields|marina|farm|motel|creek|bay|harbor|mountain|peak|ridge|canyon)\b[a-z0-9 ]*?)(?=[,.!?]|$| and| we| he| she| they| there)/i;

export function findLocation(text) {
  const s = String(text ?? '');
  const m = s.match(PLACE) ?? s.match(AT_PLACE);
  return m ? m[1].trim().replace(/\s+/g, ' ') : null;
}

let MODEL = null;
/** Load weights once. In Node pass nothing; in the browser pass the parsed weights.json. */
export function loadModel(w) { MODEL = w; return MODEL; }

function classify(text) {
  if (!MODEL) throw new Error('call parser: weights not loaded (call loadModel)');
  const fs = features(text), n = Math.sqrt(fs.length || 1);
  const z = MODEL.bias.slice();
  for (const f of fs) { const w = MODEL.weights[f]; if (w) for (let k = 0; k < z.length; k++) z[k] += w[k] / n; }
  const m = Math.max(...z), ex = z.map((v) => Math.exp(v - m)), sum = ex.reduce((a, c) => a + c, 0);
  return MODEL.labels.map((l, k) => [l, ex[k] / sum]).sort((a, c) => c[1] - a[1]);
}

/** threshold: how sure the model must be before it names a module hint; below it, hint is null and the officer decides. */
export function parseCall(text, { threshold = 0.85 } = {}) {
  const raw = String(text ?? '').slice(0, 2000), low = raw.toLowerCase(), norm = ' ' + normalise(raw).join(' ') + ' ';
  // Every pattern must start at a word start, so "police" is not "ice" and "causing" is not "using".
  const tags = (list) => list.filter(([, re]) => new RegExp('\\b(?:' + re.source + ')', re.flags).test(low)).map(([name]) => name);
  const probs = classify(raw), [top, p] = probs[0];
  const keywordsFound = Object.fromEntries(Object.entries(MODULE_KEYWORDS).map(([m, ks]) => [m, ks.filter((k) => norm.includes(' ' + k + ' ') || norm.includes(' ' + k))]).filter(([, v]) => v.length));
  return {
    callType: tags(LEX.callTypes)[0] ?? 'unclear',
    injuries: tags(LEX.injuries),
    hazards: tags(LEX.hazards),
    location: findLocation(raw),
    moduleHint: p >= threshold && top !== 'NONE' ? top : null,      // a hint for the officer, never a decision
    noModuleLikely: top === 'NONE' && p >= threshold,
    confidence: +p.toFixed(3),
    ranking: probs.map(([m, q]) => ({ module: m, p: +q.toFixed(3) })),
    keywordsFound,
    decides: false,                                                  // the parser can never approve, release or choose hardware
    source: 'local-classifier',
  };
}

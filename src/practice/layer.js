// Separate AI layer for the suggestion model: pulls keywords out of a call and attaches research points.
// Pure functions, no network. The suggestion model (logic.js recommend) reads this layer and keeps the abstain rule.
// Measured on made-up calls by tests/bench/ai-benchmark.mjs; results are in docs/OFFICER-TEST-REPORT.md.
// shortcut: phrase matching with one-clause negation, no typo repair or stemming beyond a plural s; swap for a model call if real calls miss.

export const LEXICON = {
  BLD: ['bleeding', 'blood', 'stab', 'cut', 'wound', 'gunshot', 'stabbed', 'shot', 'shooting', 'gushing', 'spurting', 'gash', 'laceration', 'severed',
    'losing a lot of blood', 'torn off', 'knife', 'chainsaw', 'axe', 'saw', 'glass', 'to the bone', 'pale', 'explosion', 'crash'],
  NAL: ['overdose', 'unresponsive', 'blue lips', 'pills', 'not breathing', 'needle', 'overdosed', 'heroin', 'fentanyl', 'opioid', 'oxycodone', 'percocet',
    'methadone', 'syringe', 'pinpoint pupils', 'lips are blue', 'blue in the face', 'turning purple', 'gurgling', 'barely breathing', 'stopped breathing', 'breathing really slow',
    'drugs', 'snorted', 'rehab', 'passed out', 'unconscious', 'slumped', 'collapsed', 'will not wake', "can't wake", 'nobody can wake', 'keep her awake', 'keep him awake', 'not responding', 'will not respond', 'drowsy', 'limp', 'lips', 'pain patches'],
  COM: ['no phone', 'stranded', 'trapped', 'lost', 'no signal', 'no reception', 'phone is dying', 'phone battery', 'cell tower', 'radio is dead', 'radio is broken', 'lines are down', 'cut off', 'no way to reach',
    "can't contact", 'cannot talk', "can't get a call", 'nobody can hear', 'isolated', 'stuck', 'wandered off', 'separated', 'hiker', 'climber', 'trail', 'ridge', 'canyon', 'ravine', 'mountain', 'desert', 'woods', 'cabin', 'radio'],
  FLT: ['water', 'swimmer', 'drowning', 'reservoir', 'river', 'shore', 'struggling', 'in the water', 'going under', 'overboard', "can't swim", 'rip current', 'fell through the ice', 'kayak', 'boat sinking', 'drifting out', 'lake', 'pond', 'canal', 'bay', 'sea',
    'pier', 'current', 'waves', 'beach', 'surfer', 'paddleboarder', 'jet ski', 'flipped', 'sinking', 'marina', 'float', 'floating'],
};

// Phrases clear enough to count as two facts. Anything else needs a second detail before the layer suggests a module.
// Registered community modules have none, so they always need two.
export const STRONG = new Set(['bleeding', 'gunshot', 'stabbed', 'gushing', 'spurting', 'laceration', 'severed', 'losing a lot of blood', 'torn off', 'shot', 'shooting',
  'overdose', 'overdosed', 'heroin', 'fentanyl', 'opioid', 'pinpoint pupils', 'syringe', 'lips are blue', 'blue lips',
  'stranded', 'no phone', 'no signal', 'no reception', 'phone is dying', 'radio is dead', 'radio is broken', 'cut off', "can't contact", 'cannot talk', "can't get a call",
  'drowning', 'in the water', 'going under', 'overboard', "can't swim", 'rip current', 'fell through the ice', 'boat sinking', 'drifting out', 'swimmer']);
export const points = (hits) => hits.reduce((n, p) => n + (STRONG.has(p) ? 2 : 1), 0);

// Why each module type fits. Team notes for the demo, not medical advice; a clinician must confirm before real use.
export const RESEARCH = {
  BLD: 'Heavy bleeding: a tourniquet or pressure dressing buys time before crews arrive. Unverified, confirm with a medical director.',
  NAL: 'Suspected opioid overdose: unresponsive, blue lips; nasal naloxone is the usual first aid. Unverified, confirm with a medical director.',
  COM: 'Person cut off from help: a one-way phone or radio lets dispatch talk to them. Unverified.',
  FLT: 'Person in open water: a throw float gives something to hold until rescuers arrive. Unverified.',
};

// A negator just before the phrase ("no bleeding", "not bleeding") cancels it. Phrases that start with a negator ("no phone", "not breathing") match whole.
const NEG = /\b(no|not|isn't|without|never)\s+(\w+\s+)?$/;

/** { hits: {type: [phrase]}, negated: [phrase], research: {type: text} } */
export function extract(text) {
  const low = String(text ?? '').toLowerCase().replace(/\s+/g, ' ');
  const hits = {}, negated = [];
  for (const [type, words] of Object.entries(LEXICON)) {
    hits[type] = [];
    for (const phrase of words) {
      const m = new RegExp(`\\b${phrase}s?\\b`).exec(low);
      if (!m) continue;
      if (NEG.test(low.slice(0, m.index))) negated.push(phrase);
      else hits[type].push(phrase);
    }
  }
  return { hits, negated, research: RESEARCH };
}

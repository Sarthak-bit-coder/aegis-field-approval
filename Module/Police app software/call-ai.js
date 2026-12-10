// The call AI: a small classifier we trained on made-up calls (ai/call-parser). It runs inside the page, so the words of a call never
// leave this device, and it is free. Keyword rules go first. The AI adds a second reading: it agrees, it disagrees, or, when the
// keywords are not clear, it offers a module for a person to choose. It can never choose, approve or move anything.
import { loadModel, parseCall } from '../../ai/call-parser/src/parser.js';

let loaded;
/** The trained weights are 380 KB, so they load on their own and only once. */
const weights = () => import('../../ai/call-parser/src/weights.json');
const load = (get) => (loaded ??= get().then((m) => loadModel(m.default ?? m)).catch((e) => { loaded = undefined; throw e; }));

/** -> the AI's reading, or null when it could not load: the keyword rules then work alone. */
export async function readCall(text, get = weights) {
  try { await load(get); return parseCall(text); } catch { return null; }
}

/**
 * Compares the two readings. said: result of assess(). read: result of readCall(). types: modules the app knows.
 * -> { kind: 'off' | 'agrees' | 'differs' | 'offers' | 'quiet', type, words }. type is what the AI points to, or null.
 */
export function compare(said, read, types) {
  if (!read) return { kind: 'off', type: null, words: 'The call AI could not load, so only the keyword rules read this call.' };
  const type = Object.hasOwn(types, read.moduleHint ?? '') ? read.moduleHint : null, mine = said.abstain ? null : said.type;
  if (!mine) return type ? { kind: 'offers', type, words: `The call AI reads this as ${types[type]}. You decide.` }
    : { kind: 'quiet', type, words: read.noModuleLikely ? 'The call AI sees nothing here that a module would help with.' : 'The call AI is not sure either.' };
  if (type === mine) return { kind: 'agrees', type, words: 'The call AI read it the same way.' };
  if (type || read.noModuleLikely) return { kind: 'differs', type, words: `The call AI ${type ? `reads this as ${types[type]}` : 'sees nothing a module would help with'}. Check the call again before you approve.` };
  return { kind: 'quiet', type, words: 'The call AI is not sure, so check the call yourself.' };
}

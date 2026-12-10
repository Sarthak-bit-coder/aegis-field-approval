// Tag rules for the officer app. Pure functions so Node tests and the sim can run them.
// shortcut: the tag holds plain text "aegis:<module id>", which anyone can copy to a blank tag. The signed approval token,
// not the tag, is what protects the latch; upgrade to a signed or challenge-response tag (NTAG 424 DNA) before real use.
import { stock } from './catalog.js';

export const tagText = (id) => `aegis:${id}`;

/** Does a scanned tag text match the module that was loaded? Returns { ok, reason }. */
export function checkTag(text, moduleId) {
  const m = /^aegis:([A-Z]{3}-\d{2})$/.exec(String(text ?? '').trim());
  if (!m) return { ok: false, reason: 'not an Aegis tag' };
  if (!stock().some((x) => x.id === m[1])) return { ok: false, reason: `${m[1]} is not a known module` };
  if (m[1] !== moduleId) return { ok: false, reason: `tag is for ${m[1]}, not ${moduleId}` };
  return { ok: true, reason: `tag matches ${moduleId}` };
}

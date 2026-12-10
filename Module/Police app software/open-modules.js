// The public module registry (github.com/Sarthak-bit-coder/aegis-modules). Reads the live list, and falls back to the copy saved
// with the app when GitHub cannot be reached. The list is text from outside, so every entry is checked before it is used.
import saved from './open-modules.json' with { type: 'json' };
import { MODULES_REPO } from './links.js';

const LIVE = 'https://raw.githubusercontent.com/Sarthak-bit-coder/aegis-modules/main/index.json';
const text = (s, n) => typeof s === 'string' && s.length > 0 && s.length <= n;
const good = (m) => !!m && typeof m.folder === 'string' && /^modules\/[a-z\d]+(-[a-z\d]+)*$/.test(m.folder) && /^[A-Z]{3}$/.test(m.type) && ['light', 'standard'].includes(m.kit)
  && text(m.name, 60) && text(m.author, 39) && Number.isFinite(m.grams) && m.grams > 0 && m.grams < 2000;

/** -> { live, modules }. Never throws. */
export async function openModules(get = fetch) {
  try {
    const r = await get(LIVE, { signal: AbortSignal.timeout(6000), credentials: 'omit', referrerPolicy: 'no-referrer' });
    const modules = r.ok ? (await r.json()).modules.slice(0, 200).filter(good) : [];
    if (modules.length) return { live: true, modules };
  } catch { /* offline: use the saved copy */ }
  return { live: false, modules: saved.modules.filter(good) };
}
export const designUrl = (m) => `${MODULES_REPO}/tree/main/${m.folder}`;
/** The open design for a cartridge in the dock, or null when there is none. */
export const designFor = (type, kit) => { const m = saved.modules.find((x) => x.type === type && x.kit === kit); return m ? designUrl(m) : null; };

// Rules for sharing a module: everything the dock checks (registry.js), plus who made it, what is inside and the licence.
// Pure functions, used by the Build a module page, modules/check.mjs and the tests.
import { checkModuleDef } from './registry.js';
import { DRONES, weightClass } from './catalog.js';
import { MODULES_REPO } from './links.js';

export const LICENSE = 'CERN-OHL-P-2.0';
const FIELDS = ['spec', 'type', 'name', 'author', 'license', 'contents', 'kit', 'keywords', 'research', 'payloadG', 'reference', 'replaces', 'modules'];
const PASSPORT = ['id', 'expires', 'charge', 'lot', 'agency'];

/** One shared definition -> { ok, errors, grams }. Changes nothing. */
export function checkShared(def) {
  const d = def && typeof def === 'object' && !Array.isArray(def) ? def : {};
  const r = checkModuleDef(d), e = [...r.errors];
  for (const k of Object.keys(d)) if (!FIELDS.includes(k)) e.push(`"${k}" is not a field in the spec`);
  if (d.spec !== 1) e.push('spec is required, and must be 1');
  if (!/^[A-Za-z\d](?:[A-Za-z\d-]{0,38})$/.test(d.author ?? '')) e.push('author must be your GitHub username');
  if (d.license !== LICENSE) e.push(`license must be ${LICENSE}, so anyone can build the module`);
  if (!Array.isArray(d.contents) || !d.contents.length || d.contents.length > 12 || !d.contents.every((c) => typeof c === 'string' && /^[^<>]{3,60}$/.test(c))) e.push('contents must list 1 to 12 items, each 3 to 60 characters');
  if (String(d.name ?? '').length > 60) e.push('name must be 60 characters or fewer');
  if (String(d.research ?? '').length > 400) e.push('research must be 400 characters or fewer');
  for (const m of Array.isArray(d.modules) ? d.modules : []) {
    for (const k of Object.keys(m ?? {})) if (!PASSPORT.includes(k)) e.push(`"${k}" is not a passport field`);
    for (const k of ['lot', 'agency']) if (!m?.[k]) e.push(`${m?.id ?? 'passport'}: ${k} is required. Use a made-up one for a design`);
  }
  return { ok: !e.length, errors: [...new Set(e)], grams: r.grams };
}

/** files: [{ file, def }] -> { errors: [{ file, error }], index }. Also refuses two files that claim the same type or keyword. */
export function checkAll(files) {
  const errors = [], index = [], owner = new Map();
  for (const { file, def } of files) {
    const bad = (error) => errors.push({ file, error });
    if (!/^[a-z\d]+(-[a-z\d]+)*\.json$/.test(file)) bad('file name must be lowercase words joined by dashes, like cold-blanket.json');
    const r = checkShared(def);
    r.errors.forEach(bad);
    if (!r.ok) continue;
    for (const key of [`type ${def.type}`, ...new Set(def.keywords.map((k) => `keyword "${k}"`))]) {
      if (owner.has(key)) bad(`${key} is already used by ${owner.get(key)}`); else owner.set(key, file);
    }
    index.push({ file, type: def.type, name: def.name, author: def.author, spec: def.spec, grams: r.grams, weightClass: weightClass(r.grams), drones: DRONES.filter((x) => r.grams < x.limitG).map((x) => x.id) });
  }
  return { errors, index };
}

/** The open registry's "new file" page on GitHub with the definition filled in. GitHub makes the visitor's own copy and offers the pull request. */
export const shareUrl = (def) => `${MODULES_REPO}/new/main?filename=${encodeURIComponent(`modules/${def.name.toLowerCase().replace(/[^a-z\d]+/g, '-').replace(/^-|-$/g, '')}/module.json`)}&value=${encodeURIComponent(`${JSON.stringify(def, null, 2)}\n`)}`;

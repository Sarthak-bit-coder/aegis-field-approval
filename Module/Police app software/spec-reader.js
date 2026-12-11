// Reads a drone's spec sheet on this device and pulls out the figures the fleet needs. It looks for the words makers use and the number and
// unit after them, so it never guesses: a figure it cannot find stays empty. The file never leaves the page.
import { FIELDS, known } from './my-drones.js';

// What makers call each figure, most exact first. Order matters: a takeoff weight must not be read as the drone's own weight.
const WORDS = {
  mtowG: [/max(?:imum|\.)?\s*(?:allowable\s*)?take-?\s?off\s*(?:weight|mass)/, /\bmtow\b/, /take-?\s?off\s*(?:weight|mass)\s*limit/],
  payloadG: [/max(?:imum|\.)?\s*payload(?:\s*(?:capacity|weight|mass))?/, /payload\s*(?:capacity|limit|weight|mass)/, /attachment\s*(?:limit|weight)/],
  hoverMin: [/hover(?:ing)?\s*time/, /(?:max(?:imum|\.)?\s*)?flight\s*time/, /endurance/],
  maxWindMs: [/wind\s*(?:speed\s*)?resistance/, /max(?:imum|\.)?\s*wind(?:\s*speed)?/, /wind\s*(?:speed\s*)?(?:limit|tolerance)/],
  speedMs: [/max(?:imum|\.)?\s*(?:horizontal\s*|level\s*|ground\s*|flight\s*)?speed/, /top\s*speed/],
  massG: [/(?:aircraft\s*|total\s*|empty\s*|operating\s*)?weight/, /\bmass\b/],
};
const G = [['kg|kilograms?', 1000], ['lbs?|pounds?', 453.592], ['oz|ounces?', 28.3495], ['g|grams?', 1]], V = [['m\\/s|mps|metres? per second|meters? per second', 1], ['km\\/h|kph|kmh', 1 / 3.6], ['mph', 0.44704], ['kn|kts?|knots?', 0.514444]], T = [['min(?:ute)?s?', 1], ['h|hrs?|hours?', 60]];
const UNITS = { massG: G, mtowG: G, payloadG: G, speedMs: V, maxWindMs: V, hoverMin: T };
const ALL = Object.values(WORDS).flat().map((r) => r.source);

function value(slice, key) { // the first number that carries a unit this figure can have
  const hits = UNITS[key].flatMap(([u, by]) => { const m = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:(?:±|\\+\\/-)\\s*\\d+(?:\\.\\d+)?\\s*)?(?:${u})(?![a-z/])`).exec(slice); return m ? [{ i: m.index, v: Number(m[1]) * by }] : []; }).sort((a, b) => a.i - b.i);
  return hits[0] ?? null;
}

/** text -> { spec, missing }. spec has the same shape as a looked-up drone. missing: keys with no figure. */
export function readSpec(text, file = '') {
  const raw = String(text ?? '').slice(0, 200000), spec = { name: '', size: '', url: '', note: '' };
  const low = raw.toLowerCase().replace(/(\d),(?=\d{3}(?!\d))/g, '$1').replace(/[_"{}[\]|]+/g, ' ').replace(/\s+/g, ' ');
  let left = low;
  for (const key of Object.keys(WORDS)) {
    spec[key] = null;
    for (const r of WORDS[key]) {
      for (const m of left.matchAll(new RegExp(r.source, 'g'))) {
        if (key === 'speedMs' && /(?:wind|ascent|descent|climb)\W*$/.test(left.slice(0, m.index))) continue;
        if (key === 'massG' && /(?:payload|battery|gimbal|charger|remote|controller|package|shipping|dock)\s*$/.test(left.slice(0, m.index))) continue;
        const from = m.index + m[0].length, next = new RegExp([...ALL, '\\|'].join('|')).exec(left.slice(from, from + 110)), hit = value(left.slice(from, from + (next ? next.index : 110)), key), [, , lo, hi] = FIELDS[key];
        if (!hit || hit.v < lo || hit.v > hi) continue;
        spec[key] = key.endsWith('G') ? Math.round(hit.v) : Math.round(hit.v * 10) / 10;
        left = left.slice(0, m.index) + '|'.repeat(from - m.index) + left.slice(from); // used words are marked, so they are not read twice and still end the search before them
        break;
      }
      if (spec[key] !== null) break;
    }
  }
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean), label = /^\W*(?:product\s*name|model(?:\s*name)?|drone|aircraft|name)\W*[:=\t]\W*(.{2,60})$/i;
  const named = lines.map((l) => label.exec(l)?.[1]).find(Boolean) ?? lines.find((l) => l.length <= 40 && /[a-z]/i.test(l)) ?? file.replace(/\.\w+$/, '');
  const tidy = named.replace(/[",;]+$/, '').replace(/\b(?:specifications?|specs|data\s*sheet)\b.*$/i, '').trim().slice(0, 40);
  spec.name = known(tidy)?.name ?? tidy;
  spec.url = /https:\/\/[^\s"<>)]{4,200}/.exec(raw)?.[0] ?? '';
  return { spec, missing: Object.keys(FIELDS).filter((k) => k !== 'payloadG' && spec[k] === null) };
}

export const MAX_FILE = 10 * 1024 * 1024;
/** File -> its text. PDFs are opened by pdf.js in this page, which loads only when it is needed. Throws with a plain sentence. */
export async function fileText(file) {
  if (file.size > MAX_FILE) throw new Error('That file is over 10 MB. Use the maker\'s spec sheet on its own.');
  const name = file.name.toLowerCase();
  if (/\.(txt|csv|json|md|tsv)$/.test(name)) return file.text();
  if (/\.(png|jpe?g|webp|heic|gif)$/.test(name)) throw new Error('This reader cannot read photos. Upload the maker\'s spec sheet as a PDF or text file, or type the drone\'s name and look it up.');
  if (!name.endsWith('.pdf')) throw new Error('Use a PDF, TXT, CSV or JSON file.');
  const pdf = await import('pdfjs-dist');
  pdf.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;
  let doc; try { doc = await pdf.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise; } catch { throw new Error('That PDF could not be opened. It may be damaged or locked.'); }
  let out = '';
  for (let i = 1; i <= Math.min(doc.numPages, 20); i++) for (const t of (await (await doc.getPage(i)).getTextContent()).items) out += t.str + (t.hasEOL ? '\n' : ' ');
  if (out.trim().length < 20) throw new Error('That PDF holds only pictures, so there is no text to read. Try the maker\'s text version.');
  return out;
}

const A = ['Heron', 'Kestrel', 'Osprey', 'Plover', 'Swift', 'Tern'];
/** A made-up drone as a spec sheet, worded and measured differently each time, to test the reader. rnd: 0 to 1, like Math.random. */
export function randomSheet(rnd = Math.random) {
  const pick = (a) => a[Math.floor(rnd() * a.length)], int = (a, b) => Math.round(a + rnd() * (b - a));
  const mass = int(90, 700) * 10, mtow = Math.round(mass * (1.12 + rnd() * 0.35) / 10) * 10, speed = int(12, 26), wind = int(8, 15), mins = int(22, 58);
  const g = (x) => pick([`${x} g`, `${x / 1000} kg`, x > 999 ? `${Math.floor(x / 1000)},${String(x % 1000).padStart(3, '0')} g` : `${x} g`]), v = (x) => pick([`${x} m/s`, `${(x * 3.6).toFixed(1)} km/h`, `${(x / 0.44704).toFixed(1)} mph`]);
  const rows = [[pick(['Weight', 'Aircraft weight', 'Weight (with battery)']), g(mass)], [pick(['Max takeoff weight', 'Maximum take-off weight', 'MTOW']), g(mtow)], [pick(['Max speed', 'Maximum horizontal speed', 'Top speed']), v(speed)], [pick(['Hover time', 'Max hovering time', 'Flight time']), `${mins} ${pick(['min', 'minutes'])}`], [pick(['Max wind speed resistance', 'Wind resistance', 'Max wind']), v(wind)]];
  for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
  const name = `${pick(A)} ${int(100, 999)} test drone`;
  return { name, text: `${name}\nMade-up drone for testing. It does not exist.\n${rows.map((r) => r.join(pick([': ', ' ', '\t']))).join('\n')}\n`, figures: { massG: mass, mtowG: mtow, speedMs: speed, hoverMin: mins, maxWindMs: wind } };
}

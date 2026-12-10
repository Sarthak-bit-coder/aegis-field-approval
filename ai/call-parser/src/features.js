// Text features shared by training and the runtime parser. Pure, no dependencies, runs in Node and the browser.
// Word unigrams and bigrams catch phrases; character 3- and 4-grams inside words survive typos and unseen word forms
// ("hemorrhaging" shares "hem", "rrh" with nothing, but "bleedin" shares "lee", "eed" with "bleeding").
const FILLERS = new Set(['um', 'uh', 'like', 'okay', 'please', 'hello', 'oh', 'god', 'inaudible']);

export function normalise(text) {
  return String(text ?? '').toLowerCase().replace(/can't|cannot/g, 'can not').replace(/won't/g, 'will not').replace(/n't\b/g, ' not')
    .replace(/[^a-z0-9' ]+/g, ' ').replace(/'/g, '').split(/\s+/).filter((w) => w && !FILLERS.has(w));
}

export function features(text) {
  const w = normalise(text), out = new Map();
  const add = (f) => out.set(f, 1);
  for (let i = 0; i < w.length; i++) {
    add('w:' + w[i]);
    if (i) add('b:' + w[i - 1] + '_' + w[i]);
    const p = `<${w[i]}>`;
    if (w[i].length > 2) for (const n of [3, 4]) for (let j = 0; j + n <= p.length; j++) add('c:' + p.slice(j, j + n));
  }
  return [...out.keys()];
}

// "Build a module" page: checks a definition against the registry's real rules and shows which drones could carry it.
import { checkAll, checkShared, shareUrl } from './community.js';
import { DRONES } from './catalog.js';
import { openModules, designUrl } from './open-modules.js';
import { linkSet } from './links.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const shared = Object.entries(import.meta.glob(['../../modules/*.json', '!../../modules/index.json'], { eager: true, import: 'default' })).map(([path, def]) => ({ file: path.split('/').pop(), def }));
const { index } = checkAll(shared);

function check() {
  let def;
  try { def = JSON.parse($('def').value); } catch { $('out').innerHTML = '<p><span class="pill bad">No</span>That is not valid JSON.</p>'; return; }
  const r = checkShared(def);
  $('out').innerHTML = r.ok
    ? `<p><span class="pill ok">Passes</span>It would weigh about ${r.grams} g loaded.</p><ul class="checks">${DRONES.map((d) => `<li><span class="pill ${r.grams < d.limitG ? 'ok' : 'bad'}">${r.grams < d.limitG ? 'Fits' : 'Too heavy'}</span>${esc(d.name)}, room for ${d.limitG} g</li>`).join('')}</ul><p><a href="${esc(shareUrl(def))}" target="_blank" rel="noopener noreferrer">Share on GitHub</a> <span class="muted small">Needs a GitHub account. What you share is public and free for anyone to build.</span></p>`
    : `<ul class="checks">${r.errors.map((e) => `<li><span class="pill bad">Fix</span>${esc(e)}</li>`).join('')}</ul>`;
}
$('def').value = JSON.stringify(shared[0]?.def ?? {}, null, 2);
$('shared').innerHTML = index.map((m) => `<li><button type="button" data-file="${esc(m.file)}">Open</button> <b>${esc(m.name)}</b> (${esc(m.type)}) by ${esc(m.author)}, ${m.grams} g, fits ${m.drones.map((id) => esc(DRONES.find((d) => d.id === id).name)).join(' and ')}</li>`).join('') || '<li>None yet.</li>';
$('shared').addEventListener('click', (e) => {
  const s = shared.find((x) => x.file === e.target.dataset?.file);
  if (s) { $('def').value = JSON.stringify(s.def, null, 2); check(); $('def').focus(); }
});
$('check').addEventListener('click', check);
$('def').addEventListener('input', check);
check();

$('linkset').innerHTML = linkSet();

// The public registry, filtered by drone. Fit is worked out here from the mass, not taken from the list.
let all = [], only = null;
const bar = (m, d) => `<div><span class="small muted">${esc(d.name)}</span><div class="gauge${m.grams < d.limitG ? '' : ' over'}" style="--limit:70%"><i style="width:${Math.min(100, (70 * m.grams) / d.limitG).toFixed(1)}%"></i></div><span class="small">${m.grams < d.limitG ? `Fits, ${d.limitG - m.grams} g to spare` : `${m.grams - d.limitG} g too heavy`}</span></div>`;
function drawOpen() {
  const shown = all.filter((m) => !only || m.grams < DRONES.find((d) => d.id === only).limitG);
  $('open').innerHTML = shown.map((m) => `<li><div><b>${esc(m.name)}</b><br><span class="small muted">${m.grams} g loaded, by ${esc(m.author)}</span></div>${DRONES.map((d) => bar(m, d)).join('')}<a href="${esc(designUrl(m))}" target="_blank" rel="noopener noreferrer" aria-label="Open design: ${esc(m.name)}">Open design</a></li>`).join('') || '<li>No shared module fits that drone yet.</li>';
  for (const b of $('open-pick').children) b.setAttribute('aria-pressed', String((b.dataset.drone || null) === only));
}
$('open-pick').innerHTML = [['', 'All modules'], ...DRONES.map((d) => [d.id, `Fits the ${d.name}`])].map(([id, t]) => `<button type="button" data-drone="${id}">${esc(t)}</button>`).join('');
$('open-pick').addEventListener('click', (e) => { const b = e.target.closest('[data-drone]'); if (b) { only = b.dataset.drone || null; drawOpen(); } });
openModules().then((r) => { all = r.modules; $('open-src').textContent = r.live ? 'live from GitHub' : 'saved copy, GitHub could not be reached'; drawOpen(); });

// Fleet readiness page: draws the grid, alerts, drone recommender, agency rules and the approval log.
// All decisions come from fleet.js and audit.js; this file only draws and wires.
import { TYPES } from '../../src/practice/logic.js';
import { stock, checkPolicy, scorecard, matchFleet, alerts, enduranceMin } from './fleet.js';
import { CATALOG, KITS, kitMassG } from './catalog.js';
import { today, loadPolicy } from './settings.js';
import { FIELDS, MOUNT_G, addDrone, allDrones, lookUp, removeDrone, confirmDrone } from './my-drones.js';
import { fileText, randomSheet, readSpec } from './spec-reader.js';
import { drawLink, watchBot } from './bot-app.js';
import { LINKS, linkFor } from './drone-link.js';
import { user } from './auth.js';
import { verifyAudit, toCsv, browserStore } from './audit.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const PILL = { go: ['ok', 'GO'], warn: ['warn', 'WARN'], blocked: ['bad', 'BLOCKED'] };
const pill = (v) => `<span class="pill ${PILL[v][0]}">${PILL[v][1]}</span>`;

let policy = loadPolicy(), DRONES = allDrones();

function drawGrid() {
  const rows = scorecard(stock(), DRONES, policy, today), drones = DRONES.filter((d) => !d.cadOnly);
  $('today').textContent = `as of ${today}`;
  const home = (r, d) => r.module.dock === d.dock;
  $('sum').innerHTML = drones.map((d, i) => { const own = rows.filter((r) => home(r, d)); return `<p><b>${own.filter((r) => r.cells[i].verdict !== 'blocked').length} of ${own.length}</b>modules ready for the ${esc(d.name)}</p>`; }).join('');
  $('grid').innerHTML = `<caption class="muted small">Module passports against each drone's cartridge limit</caption>
    <thead><tr><th scope="col">Module</th><th scope="col">Expiry</th><th scope="col">Charge</th>${drones.map((d) => `<th scope="col">${esc(d.name)}<br><span class="muted small">room for ${Math.max(0, d.limitG)} g after a ${d.bracketG} g mount; ${esc(d.src)}</span></th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr><th scope="row">${esc(r.module.id)}<br><span class="muted small">${esc(TYPES[r.module.type] ?? r.module.type)}, ${esc(r.module.kit)} kit, ${r.module.grams} g<br>in ${esc(r.module.dock)}, lot ${esc(r.module.lot)}</span></th>
      <td>${esc(r.module.expires)}<br><span class="muted small">${r.days >= 0 ? `${r.days} days left` : `expired ${-r.days} days ago`}</span></td>
      <td>${r.module.charge} %<br><span class="muted small">${r.rechargeMin ? `full in ${r.rechargeMin} min` : 'full'}</span></td>
      ${r.cells.map((c, i) => `<td>${pill(c.verdict)}${home(r, drones[i]) ? '' : '<span class="muted small">if moved</span>'}${c.checks.filter((k) => !k.ok).map((k) => `<br><span class="small">${esc(k.code)}: ${esc(k.detail)}</span>`).join('')}</td>`).join('')}</tr>`).join('')}</tbody>`;
}

function drawAlerts() {
  const a = alerts(stock(), policy, today);
  $('alerts').innerHTML = a.length
    ? a.map((x) => `<li><span class="pill ${x.level === 'bad' ? 'bad' : 'warn'}">${x.level === 'bad' ? 'ACT' : 'WATCH'}</span>${esc(x.text)}</li>`).join('')
    : '<li><span class="pill ok">OK</span>Nothing needs attention.</li>';
}

function recommend() {
  const at = { lat: parseFloat($('pair-lat').value), lon: parseFloat($('pair-lon').value) };
  const place = Number.isFinite(at.lat) && Number.isFinite(at.lon) && Math.abs(at.lat) <= 90 && Math.abs(at.lon) <= 180 ? at : null;
  const m = matchFleet({ type: $('pair-type').value, at: place }, stock(), DRONES, policy, today);
  const name = (id) => DRONES.find((d) => d.id === id)?.name ?? id;
  const bar = (label, v) => `<li><span>${label}</span><meter min="0" max="1" value="${v.toFixed(3)}" aria-label="${label}"></meter><span class="muted small">${Math.round(v * 100)}</span></li>`;
  const facts = (p) => `${place ? `${p.km.toFixed(1)} km, about ${p.toSceneS < 90 ? `${Math.round(p.toSceneS)} s` : `${(p.toSceneS / 60).toFixed(1)} min`} of flight. ` : ''}Can stay about ${p.stayMin.toFixed(0)} min. ${p.spareG} g to spare.`;
  const line = (p) => `${pill(p.verdict)}<b>${esc(name(p.drone))}</b> with <b>${esc(p.module)}</b> (${esc(p.kit)} kit, ${p.grams} g)${p.reasons.length ? `. Warning: ${esc(p.reasons.join(', '))}` : ''}`;
  $('pair-out').innerHTML = (m.best ? `<p class="lead">${line(m.best)}</p><p>${esc(m.why)}</p><p class="muted small">${facts(m.best)}</p>
      <ul class="meters">${bar('Time to scene', m.best.parts.time)}${bar('Kit contents', m.best.parts.kit)}${bar('Weight margin', m.best.parts.margin)}${bar('Time on scene', m.best.parts.stay)}</ul>
      <p class="muted small">100 is the best option available for that measure. Times ignore wind and launch, and use the makers' lab figures.</p>` : '<p><span class="pill bad">NONE</span>No drone and module of this type can launch right now.</p>')
    + (m.alternatives.length ? `<h3>Other options</h3><ul class="checks">${m.alternatives.map((p) => `<li>${line(p)}<br><span class="muted small">${facts(p)}</span></li>`).join('')}</ul>` : '')
    + (m.refused.length ? `<h3>Refused</h3><ul class="checks">${m.refused.map((r) => `<li>${pill('blocked')}${esc(name(r.drone))} with ${esc(r.module)}: ${esc(r.reasons.map((x) => (x === 'range' ? 'too far to fly there, stay 10 minutes and return' : x)).join(', '))}</li>`).join('')}</ul>` : '');
}

function drawDrones() {
  const row = (label, f) => `<tr><th scope="row">${label}</th>${DRONES.map((d) => `<td>${f(d)}</td>`).join('')}</tr>`;
  $('drones').innerHTML = `<thead><tr><th scope="col">Compared</th>${DRONES.map((d) => `<th scope="col">${esc(d.name)}</th>`).join('')}</tr></thead><tbody>
    ${row('Speed we plan with', (d) => `${d.speedMs} m/s`)}${row('Time in the air, nothing attached', (d) => `${d.hoverMin} min (lab)`)}
    ${row('Time in the air with the heaviest kit it can lift', (d) => { const g = Math.max(0, ...Object.keys(KITS).flatMap((t) => ['light', 'standard'].map((k) => kitMassG(t, k))).filter((x) => x < d.limitG)); return g ? `about ${enduranceMin(d, g).toFixed(0)} min with ${g} g (estimate)` : 'cannot lift any kit yet'; })}${row('Room for a cartridge', (d) => (d.limitG > 0 ? `${d.limitG} g` : `none, ${-d.limitG} g short`))}${row('Flown with', (d) => esc(LINKS[linkFor(d)].name))}
    ${row('Wind limit', (d) => `${d.maxWindMs} m/s`)}${row('Kits it can carry', (d) => Object.keys(KITS).flatMap((t) => ['light', 'standard'].filter((k) => kitMassG(t, k) < d.limitG).map((k) => `${esc(TYPES[t])}, ${k}`)).join('<br>') || 'none')}
    ${row('Source', (d) => (d.url ? `<a href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">maker's specifications</a>` : 'no link given') + (d.own ? `<br><span class="muted small">${esc(d.src)}</span>` : ''))}</tbody>`;
}

function drawKits() {
  $('kits').innerHTML = `<thead><tr><th scope="col">Purpose</th><th scope="col">Kit</th><th scope="col">Carries</th><th scope="col">Loaded mass</th><th scope="col">Fits</th></tr></thead><tbody>${Object.entries(KITS).flatMap(([t, ks]) => Object.entries(ks).map(([k, v]) => {
    const g = kitMassG(t, k); return `<tr><th scope="row">${esc(TYPES[t])}</th><td>${k}</td><td>${esc(v.has)}${v.lacks ? `<br><span class="muted small">${esc(v.lacks)}</span>` : ''}</td><td>${g} g<br><span class="muted small">payload ${v.payloadG} g, ${esc(v.src)}</span></td><td>${DRONES.every((d) => g < d.limitG) ? 'every drone' : esc(DRONES.filter((d) => g < d.limitG).map((d) => d.name).join(', ') || 'none')}</td></tr>`; })).join('')}</tbody>`;
}

/** The drones worth asking for, with how sure we are of each limit. The weights come from the CAD's list. */
function drawCatalog() {
  const kits = Object.keys(KITS).flatMap((t) => ['light', 'standard'].map((k) => [`${TYPES[t]}, ${k}`, KITS[t][k].payloadG])), link = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>`;
  $('catalog').innerHTML = `<thead><tr><th scope="col">Drone</th><th scope="col">Most it may carry</th><th scope="col">Left for contents</th><th scope="col">Kits it can carry</th><th scope="col">Police use on record</th><th scope="col">Add</th></tr></thead><tbody>${CATALOG.map((d) => {
    const can = kits.filter(([, g]) => g < d.contentsG).map(([n]) => n);
    return `<tr><th scope="row">${esc(d.name)}</th><td>${d.limitG} g ${d.sure ? '' : '<span class="pill warn">Verify</span>'}<br><span class="muted small">${link(d.src, d.how)}</span></td><td>${d.contentsG} g</td><td>${can.length === kits.length ? 'every kit' : esc(can.join('; ')) || 'none'}</td><td>${d.police ? link(d.police[1], d.police[0]) : 'none found'}</td><td>${DRONES.some((x) => x.name === d.name) ? 'in the fleet' : `<button type="button" data-use="${esc(d.name)}" aria-label="Use the ${esc(d.name)}">Use</button>`}</td></tr>`; }).join('')}</tbody>`;
}

function drawPolicy() {
  $('pol-expiry').value = policy.expiry; $('pol-charge').value = policy.charge;
  $('pol-min').value = policy.minCharge; $('pol-warn').value = policy.warnCharge;
}

function savePolicy() {
  const p = { expiry: $('pol-expiry').value, charge: $('pol-charge').value, minCharge: Number($('pol-min').value), warnCharge: Number($('pol-warn').value) };
  const v = checkPolicy(p);
  if (!v.ok) { $('pol-out').innerHTML = `<ul class="checks">${v.errors.map((e) => `<li><span class="pill bad">No</span>${esc(e)}</li>`).join('')}</ul>`; return; }
  policy = p; localStorage.setItem('aegis.policy.v1', JSON.stringify(p));
  $('pol-out').innerHTML = '<p><span class="pill ok">Saved</span>The grid and the recommender use these rules now.</p>';
  drawGrid(); drawAlerts(); recommend();
}

// A damaged log is reported and left alone. Nothing can be approved on top of it either: adding to it fails.
const readLog = () => { try { const r = browserStore().get(); return Array.isArray(r) ? r : null; } catch { return null; } };

function drawAudit() {
  const rows = readLog();
  if (!rows) { $('audit-out').innerHTML = '<p><span class="pill bad">Damaged</span>The saved log cannot be read. Approvals are stopped in this browser until it is dealt with.</p>'; return; }
  $('audit').innerHTML = `<caption class="muted small">Newest first. Kept in this browser only.</caption>
    <thead><tr><th scope="col">Time</th><th scope="col">Officer</th><th scope="col">Incident</th><th scope="col">Module</th><th scope="col">Drone</th><th scope="col">Result</th><th scope="col">Reasons</th></tr></thead>
    <tbody>${rows.length ? rows.slice().reverse().map((e) => `<tr><td>${esc(e.at.replace('T', ' ').slice(0, 19))}</td><td>${esc(e.sub)}</td><td>${esc(e.incident)}</td><td>${esc(e.module)}</td><td>${esc(e.drone)}</td>
      <td><span class="pill ${['approved', 'armed', 'sent', 'released'].includes(e.result) ? 'ok' : e.result === 'requested' ? 'warn' : 'bad'}">${esc(e.result.toUpperCase())}</span></td><td>${esc([...e.reasons, ...e.warns.map((w) => `${w} (warned)`)].join(', '))}</td></tr>`).join('')
      : '<tr><td colspan="7" class="muted">No approvals yet. Approve or reject a launch on the other page and it shows up here.</td></tr>'}</tbody>`;
}

async function verify() {
  const rows = readLog();
  if (!rows) return drawAudit();
  const r = await verifyAudit(rows);
  $('audit-out').innerHTML = r.ok ? '<p><span class="pill ok">Unchanged</span>Every entry links to the one before it.</p>'
    : `<p><span class="pill bad">Changed</span>Entry ${r.brokenAt + 1} does not match its link. The log was edited or an entry was removed.</p>`;
}

function download() {
  const rows = readLog();
  if (!rows) return drawAudit();
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: url, download: 'aegis-approval-log.csv' }).click();
  URL.revokeObjectURL(url);
}

const own = (k) => $(`own-${k}`);
function drawOwn() {
  const mine = DRONES.filter((d) => d.own);
  $('own-list').innerHTML = mine.length ? `<ul class="checks">${mine.map((d) => `<li><b>${esc(d.name)}</b> ${d.limitG > 0 ? `has ${d.limitG} g of room for a module` : `cannot carry a module: our ${d.bracketG} g mount alone is too much`}. ${d.unchecked ? `<span class="pill warn">Not checked</span> <button type="button" data-check="${d.id}">I checked its figures</button> ` : ''}<button type="button" data-drop="${d.id}" aria-label="Remove ${esc(d.name)}">Remove</button></li>`).join('')}</ul>` : '';
}
function redraw() { DRONES = allDrones(); drawOwn(); drawCatalog(); drawDrones(); drawKits(); drawGrid(); recommend(); }
/** Fills the form from a lookup and clears the tick, so a person looks again. */
async function find() {
  const name = own('name').value.trim(); own('out').innerHTML = '';
  if (name.length < 3) { own('found').innerHTML = '<p><span class="pill bad">Name?</span>Type at least three letters.</p>'; return; }
  own('find').disabled = true; own('found').innerHTML = '<p class="muted">Looking...</p>';
  const r = await lookUp(name); own('find').disabled = false;
  own('ok').checked = false;
  if (!r.spec) { own('found').innerHTML = `<p><span class="pill warn">Not found</span>${esc(r.reason)}</p>`; return; }
  for (const k of Object.keys(FIELDS)) own(k).value = r.spec[k] ?? '';
  own('url').value = r.spec.url ?? ''; if (r.how === 'list') own('name').value = r.spec.name; if (r.spec.link) own('link').value = r.spec.link;
  own('found').dataset.size = r.spec.size ?? '';
  const gaps = Object.entries(FIELDS).filter(([k]) => k !== 'payloadG' && r.spec[k] == null).map(([, [l]]) => l.toLowerCase());
  own('found').innerHTML = `<p><span class="pill ${gaps.length ? 'warn' : 'ok'}">${r.how === 'ai' ? 'AI search' : 'Our list'}</span>${r.spec.size ? `Size ${esc(r.spec.size)}. ` : ''}${esc(r.spec.note ?? '')} ${gaps.length ? `Still missing: ${esc(gaps.join(', '))}.` : ''} ${own('url').value.startsWith('https://') ? `<a href="${esc(own('url').value)}" target="_blank" rel="noopener noreferrer">Open the maker's page</a>` : ''}</p>`;
}
/** A spec sheet's words -> a drone in the fleet. If a figure is missing the form is filled in instead, and a person types the rest. */
function upload(text, file) {
  const { spec, missing } = readSpec(text, file), r = addDrone({ ...spec, lat: own('lat').value, lon: own('lon').value, dock: own('dock').value, link: spec.link ?? 'hand', auto: `the spec reader from ${file}` });
  const got = Object.entries(FIELDS).filter(([k]) => spec[k] !== null).map(([k, [l, u]]) => `<li><span class="pill ok">Read</span>${esc(l)}: ${spec[k]} ${u}</li>`).join('');
  if (r.errors) {
    for (const k of Object.keys(FIELDS)) own(k).value = spec[k] ?? ''; own('name').value = spec.name; own('url').value = spec.url; own('ok').checked = false;
    const why = missing.length ? `Not in the file: ${missing.map((k) => FIELDS[k][0].toLowerCase()).join(', ')}. Type ${missing.length > 1 ? 'them' : 'it'} below.` : r.errors.join(' ');
    $('up-out').innerHTML = `<p><span class="pill warn">Not added yet</span>${esc(why)}</p><ul class="checks">${got}</ul>`; return;
  }
  redraw();
  const d = r.drone, best = Object.keys(TYPES).map((type) => matchFleet({ type, at: null }, stock(), [d], policy, today).best).filter(Boolean).sort((a, b) => a.reasons.length - b.reasons.length || a.grams - b.grams);
  $('up-out').innerHTML = `<p><span class="pill ok">Added</span><b>${esc(d.name)}</b> is in the fleet. ${d.limitG > 0 ? `It has ${d.limitG} g of room for a module after our ${MOUNT_G} g mount.` : `Our ${MOUNT_G} g mount alone is over its limit, so no module can go on it.`} ${best.length ? `It can carry ${esc([...new Set(best.map((b) => b.module))].join(', '))}.` : d.limitG > 0 ? 'No module in its dock is light enough and ready.' : ''}</p><ul class="checks">${got}</ul><p class="small">Check these against the maker's page, then press "I checked its figures".</p>`;
}
async function uploadFile(e) {
  const f = e.target.files[0]; if (!f) return;
  $('up-out').innerHTML = '<p class="muted">Reading...</p>';
  try { upload(await fileText(f), f.name); } catch (x) { $('up-out').innerHTML = `<p><span class="pill bad">Stopped</span>${esc(x.message)}</p>`; }
  e.target.value = '';
}
function saveOwn(ev) {
  ev.preventDefault();
  const r = addDrone({ name: own('name').value, ...Object.fromEntries(Object.keys(FIELDS).map((k) => [k, own(k).value])), lat: own('lat').value, lon: own('lon').value, dock: own('dock').value, link: own('link').value, url: own('url').value.trim(), size: own('found').dataset.size, confirmed: own('ok').checked, by: user()?.id });
  own('out').innerHTML = r.errors ? `<ul class="checks">${r.errors.map((x) => `<li><span class="pill bad">Fix</span>${esc(x)}</li>`).join('')}</ul>`
    : `<p><span class="pill ok">Added</span>${esc(r.drone.name)} ${r.drone.limitG > 0 ? `has ${r.drone.limitG} g of room for a module, after our ${MOUNT_G} g mount` : `is saved, but our ${MOUNT_G} g mount alone is over its limit, so no module can go on it`}. The mount figure is an estimate: we have not designed a saddle for this drone.</p>`;
  if (!r.errors) redraw();
}

if (!globalThis.crypto?.subtle) {
  $('app').innerHTML = '<p class="card">This page checks the log with the browser\'s Web Crypto API, which needs HTTPS or localhost.</p>';
} else {
  $('pair-type').innerHTML = Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${esc(v)} (${k})</option>`).join('');
  $('pair-go').addEventListener('click', recommend);
  $('pol-save').addEventListener('click', savePolicy);
  $('audit-verify').addEventListener('click', verify);
  $('audit-csv').addEventListener('click', download);
  own('known').innerHTML = CATALOG.map((k) => `<option value="${esc(k.name)}">`).join('');
  own('fields').innerHTML = Object.entries(FIELDS).map(([k, [l, u]]) => `<label class="field" for="own-${k}">${esc(l)}, ${u}<input id="own-${k}" inputmode="decimal" autocomplete="off"></label>`).join('');
  own('dock').innerHTML = DRONES.filter((d) => !d.own).map((d) => `<option value="${d.dock}">${d.dock}, with the ${esc(d.name)}'s modules</option>`).join('');
  own('link').innerHTML = Object.entries(LINKS).map(([k, l]) => `<option value="${k}">${esc(l.name)}</option>`).join(''); own('link').value = 'hand';
  own('find').addEventListener('click', find); $('own').addEventListener('submit', saveOwn);
  drawLink($('bot-link')); watchBot(redraw);
  $('up-file').addEventListener('change', uploadFile);
  $('up-random').addEventListener('click', () => { const s = randomSheet(); upload(s.text, 'a random made-up sheet'); $('up-out').insertAdjacentHTML('beforeend', `<details><summary>The sheet it read</summary><pre class="mono">${esc(s.text)}</pre></details>`); });
  own('list').addEventListener('click', (e) => { if (e.target.dataset.check) { confirmDrone(e.target.dataset.check, user()?.id); redraw(); } if (e.target.dataset.drop) { removeDrone(e.target.dataset.drop); redraw(); } });
  $('catalog').addEventListener('click', (e) => { const n = e.target.dataset.use; if (n) { own('name').value = n; own('name').scrollIntoView({ block: 'center' }); own('name').focus({ preventScroll: true }); find(); } });
  drawOwn(); drawCatalog(); drawPolicy(); drawDrones(); drawKits(); drawGrid(); drawAlerts(); recommend(); drawAudit();
}

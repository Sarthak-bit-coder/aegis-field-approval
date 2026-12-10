// Fleet readiness page: draws the grid, alerts, drone recommender, agency rules and the approval log.
// All decisions come from fleet.js and audit.js; this file only draws and wires.
import { TYPES } from '../../src/practice/logic.js';
import { DRONES, stock, weightClass, checkPolicy, scorecard, matchFleet, alerts, enduranceMin } from './fleet.js';
import { KITS, kitMassG } from './catalog.js';
import { today, loadPolicy } from './settings.js';
import { verifyAudit, toCsv, browserStore } from './audit.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const PILL = { go: ['ok', 'GO'], warn: ['warn', 'WARN'], blocked: ['bad', 'BLOCKED'] };
const pill = (v) => `<span class="pill ${PILL[v][0]}">${PILL[v][1]}</span>`;

let policy = loadPolicy();

function drawGrid() {
  const rows = scorecard(stock(), DRONES, policy, today), drones = DRONES.filter((d) => !d.cadOnly);
  $('today').textContent = `as of ${today}`;
  const home = (r, d) => r.module.dock === d.dock;
  $('sum').innerHTML = drones.map((d, i) => { const own = rows.filter((r) => home(r, d)); return `<p><b>${own.filter((r) => r.cells[i].verdict !== 'blocked').length} of ${own.length}</b>modules ready for the ${esc(d.name)}</p>`; }).join('');
  $('grid').innerHTML = `<caption class="muted small">Module passports against each drone's cartridge limit</caption>
    <thead><tr><th scope="col">Module</th><th scope="col">Expiry</th><th scope="col">Charge</th>${drones.map((d) => `<th scope="col">${esc(d.name)}<br><span class="muted small">room for ${d.limitG} g after a ${d.bracketG} g bracket; ${esc(d.src)}</span></th>`).join('')}</tr></thead>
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
    ${row('Speed, obstacle sensing on', (d) => `${d.speedMs} m/s`)}${row('Hover time, nothing attached', (d) => `${d.hoverMin} min (lab)`)}
    ${row('Hover time with the heaviest kit it can lift', (d) => { const g = Math.max(...Object.keys(KITS).flatMap((t) => ['light', 'standard'].map((k) => kitMassG(t, k))).filter((x) => x < d.limitG)); return `about ${enduranceMin(d, g).toFixed(0)} min with ${g} g (estimate)`; })}${row('Room for a cartridge', (d) => `${d.limitG} g`)}
    ${row('Wind limit', (d) => `${d.maxWindMs} m/s`)}${row('Kits it can carry', (d) => Object.keys(KITS).flatMap((t) => ['light', 'standard'].filter((k) => kitMassG(t, k) < d.limitG).map((k) => `${esc(TYPES[t])}, ${k}`)).join('<br>'))}
    ${row('Source', (d) => `<a href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">maker's specifications</a>`)}</tbody>`;
}

function drawKits() {
  $('kits').innerHTML = `<thead><tr><th scope="col">Purpose</th><th scope="col">Kit</th><th scope="col">Carries</th><th scope="col">Loaded mass</th><th scope="col">Fits</th></tr></thead><tbody>${Object.entries(KITS).flatMap(([t, ks]) => Object.entries(ks).map(([k, v]) => {
    const g = kitMassG(t, k); return `<tr><th scope="row">${esc(TYPES[t])}</th><td>${k}</td><td>${esc(v.has)}${v.lacks ? `<br><span class="muted small">${esc(v.lacks)}</span>` : ''}</td><td>${g} g<br><span class="muted small">payload ${v.payloadG} g, ${esc(v.src)}</span></td><td>${weightClass(g) === 'light' ? 'every drone' : esc(DRONES.filter((d) => g < d.limitG).map((d) => d.name).join(', ') || 'none')}</td></tr>`; })).join('')}</tbody>`;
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
      <td><span class="pill ${e.result === 'approved' ? 'ok' : e.result === 'requested' ? 'warn' : 'bad'}">${esc(e.result.toUpperCase())}</span></td><td>${esc([...e.reasons, ...e.warns.map((w) => `${w} (warned)`)].join(', '))}</td></tr>`).join('')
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

if (!globalThis.crypto?.subtle) {
  $('app').innerHTML = '<p class="card">This page checks the log with the browser\'s Web Crypto API, which needs HTTPS or localhost.</p>';
} else {
  $('pair-type').innerHTML = Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${esc(v)} (${k})</option>`).join('');
  $('pair-go').addEventListener('click', recommend);
  $('pol-save').addEventListener('click', savePolicy);
  $('audit-verify').addEventListener('click', verify);
  $('audit-csv').addEventListener('click', download);
  drawPolicy(); drawDrones(); drawKits(); drawGrid(); drawAlerts(); recommend(); drawAudit();
}

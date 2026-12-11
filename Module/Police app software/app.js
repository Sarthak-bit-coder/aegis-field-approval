// Officer approval site. Reads a call, shows the AI layer's suggestion, checks the module passport, checks the NFC tag,
// then lets a person approve. Approval signs a one-time token that the cartridge verifies before it arms.
// All decisions come from ../../src/practice (same code as the dispatch practice run); this file only draws and wires.
import { CALLS, TYPES, DEMO_KEY } from '../../src/practice/logic.js';
import { checkTag, tagText } from './flow.js';
import { WARNINGS } from '../../src/practice/dock.js';
import { stock, matchFleet } from './fleet.js';
import { today, loadPolicy } from './settings.js';
import { signApproval } from './approval.js';
import { SimDock } from './dock-sim.js';
import * as relay from './relay.js';
import reasonList from '../../firmware/reason-codes.json';
import { fetchContext, fetchReference, validLoc } from './web.js';
import { assess } from './model.js';
import { askSecondOpinion } from './second-opinion.js';
import { registerModule, REFERENCE } from './registry.js';
import { appendAudit, browserStore } from './audit.js';
import { designFor } from './open-modules.js';
import { chain, heard, needs } from './link-call.js';
import { mapSvg, shapesFor } from './map.js';
import { compare, readCall } from './call-ai.js';
import { reports } from './reports.js';
import { ROLES, user } from './auth.js';
import { watchBot } from './bot-app.js';
import { PHONE_CALLS, summarise } from './phone.js';
import { allDrones } from './my-drones.js';
import { Flight, LINKS, linkFor } from './drone-link.js';
import { carouselSvg, turnTo } from './carousel-view.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const because = (codes) => codes.map((c) => reasonList.codes[c]?.text ?? c).join('. ');
let DRONES = allDrones(); // our two, plus the ones this team added on the fleet page
const droneName = (id) => DRONES.find((d) => d.id === id)?.name ?? id;
const nfcOk = 'NDEFReader' in globalThis && globalThis.isSecureContext;
let S, abort, ver = 0, ringing = 0; // S: state for the current call; ver: newest suggestion request, so a slow answer cannot overwrite a newer one
// The fictional scenes sit at real map points so live weather and map data have somewhere to look.
const SAMPLE_LOC = { 'INC-4100': [37.5485, -121.9665], 'INC-4101': [37.556, -121.964], 'INC-4102': [37.549, -121.989] };
const me = user(), mayApprove = !me || ROLES[me.role].approve; // nobody signed in: a preview, where a visitor plays the officer
// The keywords alone leave this one open, so it shows the call AI's part.
const EXTRA = { id: 'INC-4103', title: 'Worker hurt', text: 'Construction worker impaled on rebar through the leg.', loc: [37.5532, -121.9748] };
const calls = [...CALLS, EXTRA, ...reports().map((r) => ({ ...r, loc: [r.lat, r.lon] }))];

const MARK = { ok: 'M7 12.5l3.5 3.5 6.5-7.5', bad: 'M8 8l8 8M16 8l-8 8', warn: 'M12 6.5v6.5M12 17v.01', todo: '' };
const SAY = { ok: 'done', bad: 'stopped', warn: 'needs a look', todo: 'to do' };
const place = () => { const n = (id) => ($(id).value.trim() === '' ? NaN : Number($(id).value)), l = { lat: n('lat'), lon: n('lon') }; return validLoc(l) ? l : null; };
/** Redraws what depends on the whole call: the chain, the line above Approve and the map. */
function ready() {
  const a = S.a, best = a && !a.abstain ? S.pick?.best ?? null : null, who = officer();
  const slot = best ? stock().filter((m) => m.dock === DRONES.find((d) => d.id === best.drone).dock).findIndex((m) => m.id === best.module) : -1;
  $('chain').innerHTML = chain({ incident: S.incident, a, pick: S.pick, slot, droneName, tagOk: S.tagOk, officer: who, mayApprove, done: S.done, hint: S.ai?.kind === 'offers' ? TYPES[S.ai.type] : '' })
    .map((x) => `<li class="${x.state}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="${MARK[x.state]}"/></svg><b>${esc(x.title)}<span class="sr">, ${SAY[x.state]}</span></b>${esc(x.detail)}</li>`).join('');
  $('need').textContent = S.done ? '' : needs({ a, best, go: a?.flight?.go, tagOk: S.tagOk, officer: who, mayApprove });
  const call = place();
  $('map').innerHTML = mapSvg({ call, drones: DRONES, shapes: shapesFor(call, S.shapes), best: best?.drone });
}
/** The module's weight against this drone's limit, drawn like the homepage's. */
const gauge = (g, limit, name) => `<div class="gauge${g < limit ? '' : ' over'}" role="img" aria-label="${g} g of the ${limit} g the ${esc(name)} can carry" style="--limit:80%"><i style="width:${Math.min(100, (80 * g) / limit).toFixed(1)}%"></i></div>`;

function log(msg, cls = '') {
  const sec = Math.floor((Date.now() - S.t0) / 1000);
  $('log').insertAdjacentHTML('beforeend', `<li class="${cls}"><time>${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}</time><span>${msg}</span></li>`);
  $('log').scrollTop = 1e6;
}
const enable = (on) => { for (const id of ['scan', 'sim-ok', 'sim-bad', 'write']) $(id).disabled = !on; $('scan').disabled = !on || !nfcOk; $('write').disabled = !on || !nfcOk; };

function reset() {
  abort?.abort(); ver++;
  S = { t0: Date.now(), mod: null, tagOk: false, a: null, pick: null, done: null, shapes: [] };
  $('ai').innerHTML = '<p class="muted">Pick a call, then press Get suggestion.</p>';
  $('ctx').innerHTML = '<p class="muted">Weather and map data load with the suggestion.</p>'; $('reference').innerHTML = ''; $('second-out').innerHTML = '';
  $('mod').innerHTML = '<p class="muted">Passports are checked after a suggestion.</p>';
  $('nfc').innerHTML = ''; $('tok').innerHTML = ''; $('log').innerHTML = ''; $('dock').innerHTML = '<p class="muted">Runs after approval: carousel, lift, tag, scale, signature, then up to the drone.</p>';
  $('fly').hidden = true; $('turn').hidden = true; $('dock-kind').textContent = 'simulated'; $('fly-out').innerHTML = '';
  enable(false); $('approve').disabled = true; $('reject').disabled = true;
  $('nfc-note').textContent = 'Scanning opens once a module is ready.';
  log('Ready.');
}

/** The Telegram bot made a drone. Show it, and run its call on its own, unless the officer is in the middle of something. Never approves. */
function fromBot(x, drone) {
  DRONES = allDrones();
  const run = () => { $('bot').querySelector('button')?.remove(); hangUp(); document.querySelectorAll('#samples button').forEach((b) => b.setAttribute('aria-pressed', 'false')); $('call-text').value = x.call.text; $('lat').value = x.form.lat; $('lon').value = x.form.lon; reset(); S.incident = x.call.id; log(`The Telegram bot sent ${esc(drone.name)} and a made-up call.`); analyse(); };
  $('bot').hidden = false;
  $('bot').innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 14l20 20M34 14 14 34" stroke="currentColor" stroke-width="3"/><g fill="none" stroke="currentColor" stroke-width="3"><circle cx="11" cy="11" r="7"/><circle cx="37" cy="11" r="7"/><circle cx="11" cy="37" r="7"/><circle cx="37" cy="37" r="7"/></g><rect x="18" y="18" width="12" height="12" rx="3" fill="#ff6b2c"/></svg>
    <div><p class="lead">${x.module ? `I recommend this module: <b>${esc(x.module)}</b>` : 'No module fits this drone'}</p><p class="small">${x.module ? `${esc(x.moduleName)}, ${esc(x.grams)} g. ` : ''}${esc(drone.name)} is made up, sent by your Telegram bot, and has ${Math.max(0, drone.limitG)} g of room. It is in the fleet now.${x.call ? ' The suggestion below compares the whole fleet, so it may pick another drone.' : ''}</p></div>${x.call ? '<button type="button">Open its call</button>' : ''}`;
  if (!x.call) return ready();
  $('bot').querySelector('button').addEventListener('click', run);
  if (!S.a && $('phone-out').hidden) run(); else ready();
}

function pickCall(i) {
  hangUp();
  document.querySelectorAll('#samples button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.i === i)));
  $('call-text').value = calls[i].text;
  [$('lat').value, $('lon').value] = calls[i].loc ?? SAMPLE_LOC[calls[i].id] ?? ['', ''];
  reset();
  S.incident = calls[i].id;
  log(`Call ${calls[i].id} loaded.`);
  ready();
}

const pill = (ok, t) => `<span class="pill ${ok ? 'ok' : 'bad'}">${t}</span>`;
function ctxHtml(ctx, a) {
  const w = ctx?.weather, t = ctx?.terrain, f = a.flight;
  return `<p>${f.go === null ? pill(false, 'Unknown') : f.go ? pill(true, 'Go') : pill(false, 'No-go')}${f.reasons.map(esc).join('; ')}</p>`
    + (w ? `<p class="small muted">Now: ${w.tempC.toFixed(0)} C, wind ${w.windMs.toFixed(1)} m/s, gusts ${w.gustMs.toFixed(1)} m/s, rain ${w.precipMmH.toFixed(1)} mm/h (Open-Meteo, ${esc(w.time)} UTC).</p>` : '')
    + (t ? `<p class="small muted">Map: nearest water ${t.waterM === null ? `none within ${t.radiusM} m` : `${t.waterM} m`}, ${t.open} open spaces nearby (OpenStreetMap).</p>` : '')
    + (ctx?.waves != null ? `<p class="small muted">Wave height ${ctx.waves.toFixed(1)} m (Open-Meteo marine).</p>` : '')
    + (ctx?.errors ?? []).map((e) => `<p class="small">${e.startsWith('map data') ? '<span class="pill warn">Not checked</span>Nearby water and open ground: ' : pill(false, 'Offline')}${esc(e)}</p>`).join('');
}

/** The first n stay in view; the rest sit behind a line the officer can open. */
const fold = (items, n) => items.slice(0, n).join('') + (items.length > n ? `<details><summary>${items.length - n} other option${items.length - n > 1 ? 's' : ''} checked</summary>${items.slice(n).join('')}</details>` : '');

const alsoHeard = (text) => { const h = heard(text); return h.length ? `<p class="small"><span class="pill warn">Also heard</span>${esc(h.join(', '))}. Check before you send anyone.</p>` : ''; };
/** What the trained reader made of the same words, shown beside the keyword result. */
const aiNote = ({ kind, type, words }, read) => {
  const [c, t] = { agrees: ['ok', 'AI agrees'], differs: ['bad', 'AI disagrees'], offers: ['warn', 'AI suggests'], quiet: ['warn', 'AI unsure'], off: ['warn', 'AI off'] }[kind];
  const saw = [read?.injuries.length && `People: ${read.injuries.join(', ')}.`, read?.location && `Place: ${read.location}.`].filter(Boolean).join(' ');
  return `<p class="small" id="call-ai"><span class="pill ${c}">${t}</span>${esc(words)}${saw ? ` <span class="muted">${esc(saw)}</span>` : ''}</p>${kind === 'offers' ? `<div class="row"><button type="button" class="primary" data-type="${esc(type)}">Choose ${esc(TYPES[type])}</button></div>` : ''}`;
};
/** A person can always choose the module, whether the AI spoke or not. */
const chooser = (now) => `<div class="row" role="group" aria-label="Choose the module yourself"><span class="muted small">${now ? 'Not right? Choose yourself:' : 'Choose a module:'}</span>${Object.entries(TYPES).filter(([t]) => t !== now).map(([t, n]) => `<button type="button" data-type="${esc(t)}">${esc(n)}</button>`).join('')}</div>`;

/** A team's own drone may have a lower wind limit than the app's general one, so it is left out when the wind is over it. */
const canFly = (w) => DRONES.filter((d) => !(d.own && w && Math.max(w.windMs, w.gustMs) > d.maxWindMs));
const analyse = async (picked) => { const my = ver + 1; try { await suggest(picked); } finally { if (my === ver) ready(); } };
async function suggest(picked) {
  const text = $('call-text').value, my = ++ver;
  S.mod = null; S.tagOk = false; S.a = null; S.pick = null; S.ai = null; S.done = null; enable(false); $('approve').disabled = true; $('reject').disabled = true;
  $('fly').hidden = true; $('turn').hidden = true; $('dock-kind').textContent = 'simulated'; $('fly-out').innerHTML = ''; $('nfc').innerHTML = ''; $('tok').innerHTML = ''; $('reference').innerHTML = ''; $('second-out').innerHTML = ''; $('mod').innerHTML = '<p class="muted">Passports are checked after a suggestion.</p>';
  S.incident ??= 'INC-FIELD';
  const web = $('use-web').checked, reading = readCall(text);
  let ctx = null;
  if (web) {
    $('ctx').innerHTML = '<p class="muted">Fetching live conditions...</p>';
    ready();
    ctx = await fetchContext(place());
    if (my !== ver) return; // a newer press took over while this one waited
  } else $('ctx').innerHTML = '<p class="muted">Live data is off, so weather is not checked. Check wind and rain by hand.</p>';
  const at = place();
  S.shapes = ctx?.terrain?.shapes ?? [];
  const a = S.a = assess({ text, ctx, chosen: picked, ready: (type) => (S.pick = matchFleet({ type, at }, stock(), canFly(ctx?.weather), loadPolicy(), today)).best && { id: S.pick.best.module } });
  const read = await reading;
  if (my !== ver) return;
  S.ai = compare(a, read, TYPES);
  $('ctx').innerHTML = ctxHtml(ctx, a);
  for (const d of DRONES) if (!canFly(ctx?.weather).includes(d)) log(`${esc(d.name)} left out: the wind is over its ${d.maxWindMs} m/s limit.`, 'bad');
  for (const e of ctx?.errors ?? []) log(`Live data: ${esc(e)}`, 'bad');
  if (a.abstain) {
    $('ai').innerHTML = `<p><b>The keywords do not settle this one.</b> ${esc(a.reason)} This call is yours to decide: choose a module below, or send the drone with its camera only. Every check still runs.</p>${aiNote(S.ai, read)}${alsoHeard(text)}${chooser(S.ai.type)}`;
    return log(`Keywords not clear: ${esc(a.reason.toLowerCase())} ${S.ai.kind === 'offers' ? `The call AI suggests ${esc(TYPES[S.ai.type])}.` : ''} The officer chooses.`);
  }
  let html = esc(text);
  for (const w of new Set(a.evidence)) html = html.replace(new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`, 'i'), (m) => `<mark>${m}</mark>`);
  $('ai').innerHTML = `<p><b>${esc(a.name)}</b> ${a.byPerson ? '<span class="pill ok">your choice</span>' : pill(a.confidence !== 'low', `${a.confidence} confidence`)}</p><p class="small" style="margin:0">Call: ${html}</p>
    ${a.byPerson ? `<p class="small">You chose this. The keyword rules ${a.suggested === a.type ? 'agree' : a.suggested ? `suggested ${esc(TYPES[a.suggested])}` : 'had no suggestion'}.</p>`
      : `<p class="small">Evidence: ${a.evidence.map((h) => `<mark>${esc(h)}</mark>`).join(', ')}. Runner-up: ${a.runnerUp ? esc(TYPES[a.runnerUp]) : 'none'}.</p>`}
    ${aiNote(S.ai, read)}${alsoHeard(text)}${a.notes.map((n) => `<p class="small">${esc(n)}</p>`).join('')}
    <p class="small muted">Research: ${esc(a.research)}</p>
    <div class="row"><button type="button" id="second">Ask for an AI second opinion</button></div>${chooser(a.type)}`;
  log(a.byPerson ? `A person chose ${esc(a.name)}. The keyword rules ${a.suggested ? `suggested ${esc(TYPES[a.suggested])}` : 'had no suggestion'}. The call AI ${S.ai.type ? `pointed to ${esc(TYPES[S.ai.type])}` : 'had no suggestion'}.` : `Keywords point to ${a.name} (${a.evidence.length} details point to it, ${a.confidence} confidence).`);
  if (web) fetchReference(REFERENCE[a.type]).then((ref) => {
    if (ref && my === ver) $('reference').innerHTML = `<p class="small muted">Reference (public Wikipedia text, not medical advice): ${esc(ref.text)} <a href="${esc(ref.url)}" target="_blank" rel="noopener noreferrer">${esc(ref.title)}</a></p>`;
  });
  const { best, alternatives, refused, why } = S.pick, shown = [...(best ? [best] : []), ...alternatives, ...refused];
  const WORD = { go: ['ok', 'Ready'], warn: ['warn', 'Warning'], blocked: ['bad', 'Blocked'] };
  $('mod').innerHTML = (best ? `<p class="lead">Send the <b>${esc(droneName(best.drone))}</b> with <b>${esc(best.module)}</b></p><p>${esc(why)}</p>${gauge(best.grams, DRONES.find((d) => d.id === best.drone).limitG, droneName(best.drone))}<p class="small muted">${best.grams} g, with ${best.spareG} g to spare. ${best.lite ? 'Lite: no latch or battery, opened by hand after landing. ' : ''}${designFor(a.type, best.kit) ? `<a href="${designFor(a.type, best.kit)}" target="_blank" rel="noopener noreferrer">See this module's open design</a>` : ''}</p>` : '')
    + fold(shown.map((x) => `<p class="pair"><b>${esc(x.module)}</b> on ${esc(droneName(x.drone))} <span class="pill ${WORD[x.verdict][0]}">${WORD[x.verdict][1]}</span></p>
    <ul class="checks">${x.checks.map((c) => `<li><span class="pill ${c.ok ? 'ok' : c.severity === 'warn' ? 'warn' : 'bad'}">${c.ok ? 'Pass' : c.severity === 'warn' ? 'Warn' : 'Fail'}</span>${esc(c.detail)}</li>`).join('')}${x.reasons.includes('range') ? '<li><span class="pill bad">Fail</span>too far to fly there, stay 10 minutes and return</li>' : ''}</ul>`), best ? 1 : shown.length) + `<p class="small muted">Sample passports, checked as of ${esc(today)} under the rules saved on the fleet page.</p>`;
  for (const x of shown) log(`Dock checked ${esc(x.module)} for ${esc(droneName(x.drone))}: ${x.verdict === 'go' ? 'ready' : x.verdict}.`, x.verdict === 'go' ? '' : 'bad');
  if (!best) return log('No ready module of that type. Nothing to launch.', 'bad');
  const chosen = stock().find((m) => m.id === best.module);
  if (!a.canApprove && !mayApprove) return log('Launch blocked by the weather.', 'bad');
  if (!a.canApprove) { // the scored model found a no-go (weather): block the launch, a person can still reject or try again later
    $('reject').disabled = false;
    return log(`Launch blocked: ${esc(a.flight.reasons.join('; '))}.`, 'bad');
  }
  S.mod = chosen; showCarousel(chosen.id, best.drone);
  log(`Linked ${esc(S.incident)} to ${esc(chosen.id)} on the ${esc(droneName(best.drone))}. Nothing moves until a person approves.`);
  if (!mayApprove) { $('nfc-note').textContent = `You are signed in as ${ROLES[me.role].name.toLowerCase()}, so the scan and approval are for someone else.`; return; }
  $('nfc-note').textContent = nfcOk ? `Hold the phone to the tag on ${chosen.id}.` : 'This browser has no Web NFC (it needs Android Chrome over HTTPS), so use the simulate buttons.';
  enable(true);
  $('reject').disabled = false;
}

function onTag(text) {
  const v = checkTag(text, S.mod.id);
  S.tagOk = v.ok;
  $('nfc').innerHTML = `<p><span class="pill ${v.ok ? 'ok' : 'bad'}">${v.ok ? 'Match' : 'Refused'}</span>Tag text <span class="mono">${esc(text)}</span> ${esc(v.reason)}.</p>`;
  log(`Tag scanned: ${esc(v.reason)}.`, v.ok ? '' : 'bad');
  $('approve').disabled = !(v.ok && S.a?.canApprove && mayApprove);
  ready();
}

async function scan() {
  abort?.abort(); abort = new AbortController();
  try {
    const rd = new NDEFReader();
    await rd.scan({ signal: abort.signal });
    log('Waiting for a tag...');
    rd.onreading = (e) => {
      const rec = e.message.records.find((x) => x.recordType === 'text');
      onTag(rec ? new TextDecoder(rec.encoding || 'utf-8').decode(rec.data) : '');
    };
    rd.onreadingerror = () => log('Tag found but could not be read. Try again.', 'bad');
  } catch (err) { log(`NFC unavailable: ${esc(err.message)}`, 'bad'); }
}

async function write() {
  try {
    await new NDEFReader().write({ records: [{ recordType: 'text', data: tagText(S.mod.id) }] });
    log(`Wrote tag for ${S.mod.id}.`);
  } catch (err) { log(`Tag write failed: ${esc(err.message)}`, 'bad'); }
}

// Who approved: the relay's sign-in when connected. Without a relay it is typed in, and the page signs with a public demo key.
const officer = () => relay.relay()?.sub ?? $('officer').value.trim();
const entry = () => ({ sub: officer(), incident: S.incident, module: S.mod.id, drone: S.pick.best.drone, lot: S.mod.lot, agency: S.mod.agency });

/** One simulated dock per drone, kept between calls so a used approval stays used. */
const docks = new Map();
function demoDock(id) {
  const drone = DRONES.find((d) => d.id === id);
  if (!docks.has(id)) docks.set(id, new SimDock({ id: drone.dock, drone, modules: [], key: DEMO_KEY, bootEpoch: 0 }));
  const d = docks.get(id);
  d.policy = loadPolicy(); d.today = () => today; d.load(stock().filter((m) => m.dock === drone.dock));
  return d;
}
async function demoApprove(e) {
  const dock = demoDock(e.drone), tok = await signApproval({ ...e, now: Math.floor(Date.now() / 1000) }, DEMO_KEY);
  await appendAudit(browserStore(), { ...e, result: 'requested' }); // written first: no record, no release
  const [r] = await dock.handle({ v: 1, type: 'approval', dock: dock.id, seq: 0, ...tok });
  await appendAudit(browserStore(), { ...e, result: r.ok ? 'approved' : 'refused', reasons: r.reasons ?? [r.code], warns: r.warns ?? [] });
  return { r, tok };
}

/** The carousel of the dock that serves this drone. It turns only when the dock has a signed approval. */
const slotsOf = (id) => stock().filter((m) => m.dock === DRONES.find((d) => d.id === id).dock).slice(0, 5).map((m) => m.id);
function showCarousel(module, drone) {
  const slots = slotsOf(drone), slot = slots.indexOf(module);
  $('turn').hidden = slot < 0; if (slot < 0) return;
  $('turn-pic').innerHTML = carouselSvg(slots, slot, false, esc);
  $('turn-say').innerHTML = `<b>${esc(module)}</b> waits in slot ${slot}. The carousel turns to it only after a person approves.`;
}
function turnCarousel(e, how) {
  const slot = slotsOf(e.drone).indexOf(e.module); if (slot < 0) return;
  turnTo($('turn-pic').firstElementChild, slot);
  $('turn-pic').firstElementChild?.setAttribute('aria-label', `Carousel: ${e.module} in slot ${slot} is under the lift`);
  $('turn-say').innerHTML = `Approval sent to <b>${esc(DRONES.find((d) => d.id === e.drone).dock)}</b>. ${how}`;
}
/** While a real dock works, asks the relay every two seconds which move it is on. */
function follow(e, my) {
  const dock = DRONES.find((d) => d.id === e.drone).dock, SAY = { carousel: 'The carousel is turning to the module', lift: 'The lift is raising the module to the tag reader', endstop: 'The lift is taking the module up to the drone' };
  let last;
  const t = setInterval(async () => {
    const s = await relay.state().catch(() => null), d = s?.docks.find((x) => x.status?.dock === dock);
    if (my !== ver) return clearInterval(t);
    const step = d?.real && d.status.state === 'swapping' ? d.status.step : null;
    if (!step || step === last || !SAY[step]) return;
    last = step; turnCarousel(e, `${SAY[step]}.`); log(`${esc(dock)}: ${SAY[step].toLowerCase()}.`);
  }, 2000);
  return () => clearInterval(t);
}

async function approve() {
  if (!mayApprove) return;
  const role = $('role').value, e = entry(), my = ver, lite = !!S.mod.lite;
  if (!e.sub) { $('tok').innerHTML = `<p>${pill(false, 'Who?')}Enter your officer id first. Every approval is logged with a name.</p>`; $('officer').focus(); return; }
  $('approve').disabled = true; $('reject').disabled = true; enable(false); // one press, one approval
  log(`${esc(role)} approved launch of ${esc(e.module)} on the ${esc(droneName(e.drone))}.`);
  let r, tok;
  const stop = relay.relay() ? follow(e, my) : () => {};
  try {
    if (relay.relay()) r = await relay.approve({ incident: e.incident, module: e.module, drone: e.drone });
    else ({ r, tok } = await demoApprove(e));
  } catch (err) {
    if (my !== ver) return;
    $('tok').innerHTML = `<p>${pill(false, 'Not confirmed')}${esc(err.message)}. Look at the dock before you try again.</p>`;
    log(`Approval not confirmed: ${esc(err.message)}.`, 'bad'); $('reject').disabled = false; $('approve').disabled = false; return;
  } finally { stop(); }
  if (my !== ver) return; // the officer moved on to another call; the log has the result
  const reasons = r.reasons ?? [r.code];
  S.done = r.ok ? 'approved' : 'refused'; ready();
  if (r.ok) {
    $('tok').innerHTML = `<p>Approved by <b>${esc(e.sub)}</b> (${esc(role)}). One-time approval for ${esc(e.module)} on the ${esc(droneName(e.drone))}, valid 10 minutes.${lite ? '' : ' Once armed, the cartridge closes by itself after 4 minutes.'}</p>
      ${tok ? `<div class="mono">${esc(tok.msg)}<br>HMAC-SHA256 ${tok.sig.slice(0, 32)}...</div><p class="small muted">Demo signing: this page holds a public demo key, so this proves the steps, not the security. Connect the relay to sign for real.</p>` : '<p class="small muted">Signed and logged by the relay. This page never held the key.</p>'}
      <p class="armed">${lite ? `The dock checked the approval. ${esc(e.module)} is a Lite module, so nothing is armed: the drone lands and a person opens the strap.` : `${esc(e.module)} verified the approval and armed its latch.`} Ready for the drone pilot.</p>`;
    log(lite ? `The dock checked the approval. ${esc(e.module)} has nothing to arm.` : `${esc(e.module)} verified the approval and armed its latch.`);
    if (tok) fly(e, r, lite);
  } else {
    $('tok').innerHTML = `<p>${pill(false, 'Refused')}${esc(because(reasons))}.</p>`;
    log(`<b>The dock refused:</b> ${esc(because(reasons))}.`, 'bad');
  }
  const steps = r.steps ?? [], where = r.real ? 'a real dock' : 'simulated';
  $('dock-kind').textContent = where;
  if (steps.some((x) => x.name === 'carousel')) turnCarousel(e, r.ok ? `The carousel turned to slot ${slotsOf(e.drone).indexOf(e.module)} and the lift took <b>${esc(e.module)}</b> up to the drone (${where}).` : `The carousel turned to the module, then the dock stopped (${where}).`);
  else if (r.real && r.code === 'link_lost') $('turn-say').textContent = 'The dock is not connected, so nothing was sent and nothing moved.';
  $('dock').innerHTML = (r.ok ? '' : `<p><span class="pill bad">Stopped</span>${esc(r.blockedAt ?? 'before any movement')}: ${esc(because(reasons))}</p>`)
    + `<ol class="checks steps">${steps.map((x, i) => `<li style="--i:${i}"><span class="pill ok">${Number.isFinite(x.tMs) ? `${(x.tMs / 1000).toFixed(0)} s` : 'Done'}</span><b>${esc(x.name)}</b> ${esc(x.detail ?? '')} ${x.wire ? `<span class="muted">wire ${esc(x.wire)}</span>` : ''}</li>`).join('')}</ol>`
    + (r.rail?.a5 ? `<p class="small muted">5 V peak ${r.rail.a5.toFixed(2)} A of ${r.rail.cap5} A, 12 V peak ${r.rail.a12.toFixed(2)} A of ${r.rail.cap12} A.</p>` : '')
    + (lite ? [] : WARNINGS).map((w) => `<p class="small"><span class="pill bad">Note</span>${esc(w)}</p>`).join('');
  log(r.ok ? `Dock sequence finished${Number.isFinite(steps.at(-1)?.tMs) ? ` in ${(steps.at(-1).tMs / 1000).toFixed(0)} s` : ''} (${where}).` : `Dock stopped at ${esc(r.blockedAt ?? 'the approval')}.`, r.ok ? '' : 'bad');
}

/** The last step. It exists only after an approval, and each press is logged with the officer's name. */
function fly(e, r, lite) {
  const drone = DRONES.find((d) => d.id === e.drone), swapS = r.steps.at(-1).tMs / 1000, t0 = Date.now();
  const f = new Flight({ link: linkFor(drone), to: place(), approved: r.ok, lite, drop: () => demoDock(e.drone).drop(e.module, swapS + (Date.now() - t0) / 1000) });
  const NAME = { arm: 'Arm', send: 'Send', release: lite ? 'Opened by hand' : 'Release' }, LOG = { arm: 'armed', send: 'sent', release: 'released' }, sent = [];
  const draw = (why = '') => {
    $('fly-out').innerHTML = `<p><b>${esc(droneName(e.drone))}</b> through <b>${esc(f.link.name)}</b>. ${esc(f.link.real)}</p>
      <div class="row">${Object.keys(NAME).map((k) => `<button type="button" data-fly="${k}"${f.next === k ? ' class="primary"' : ' disabled'}>${NAME[k]}</button>`).join('')}</div>
      ${f.next === 'release' ? `<label class="tick"><input type="checkbox" id="clear"> ${lite ? 'The drone has landed and its propellers have stopped' : 'I can see the drop spot and nobody is under the drone'}</label>` : ''}
      ${why ? `<p>${pill(false, 'Stopped')}${esc(why)}.</p>` : ''}
      ${sent.length ? `<ol class="checks">${sent.map(([k, m]) => `<li><span class="pill ok">${NAME[k]}</span>Would send: <span class="mono inline">${esc(m)}</span></li>`).join('')}</ol>` : ''}
      ${f.next === null && !f.closed ? `<p>${lite ? 'Opened by hand. A Lite module cannot drop anything in the air.' : 'Released. The module opens its own latch, so the drone maker does not need to support it.'}</p>` : ''}`;
  };
  $('fly').hidden = false; draw();
  $('fly-out').onclick = async (ev) => {
    const k = ev.target.dataset.fly; if (!k) return;
    const p = f.press(k, { clear: $('clear')?.checked });
    if (p.ok) sent.push([k, p.sent]);
    draw(p.ok ? '' : p.why);
    log(p.ok ? `${NAME[k]} pressed by ${esc(e.sub)} (simulated).` : `${NAME[k]} stopped: ${esc(p.why)}.`, p.ok ? '' : 'bad');
    if (p.ok) try { await appendAudit(browserStore(), { ...e, result: LOG[k] }); } catch (err) { log(`That press could not be logged: ${esc(err.message)}.`, 'bad'); }
  };
}

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
function hangUp() { ringing++; $('phone-out').hidden = true; $('ring').disabled = false; }
/** Plays a made-up call line by line. The summary grows with each line; at the end the words go through the same steps as any call. */
async function ring() {
  const call = PHONE_CALLS[ring.n = ((ring.n ?? -1) + 1) % PHONE_CALLS.length];
  document.querySelectorAll('#samples button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
  hangUp(); const my = ringing;
  $('ring').disabled = true; $('said').innerHTML = ''; $('summary').innerHTML = ''; $('phone-out').hidden = false;
  $('call-text').value = ''; [$('lat').value, $('lon').value] = call.loc; reset(); S.incident = call.id; ready();
  log(`Practice call from ${esc(call.from)}.`);
  for (const [i, line] of call.lines.entries()) {
    if (i) await wait(1100);
    if (my !== ringing) return;
    const text = call.lines.slice(0, i + 1).join(' ');
    $('said').insertAdjacentHTML('beforeend', `<li>${esc(line)}</li>`);
    const read = await readCall(text);
    if (my !== ringing) return;
    $('call-text').value = text;
    $('summary').innerHTML = `<h3>${i + 1 < call.lines.length ? 'Summary so far' : 'Call summary'}</h3><dl class="facts">${summarise(call, text, assess({ text }), read, TYPES).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
  }
  $('ring').disabled = false;
  log('Call ended. Summary ready. The map position is part of the practice call; check it against the place the caller said.');
  await analyse();
}

async function reject() {
  const role = $('role').value, e = S.mod ? entry() : { sub: officer(), incident: S.incident, module: S.pick.best.module, drone: S.pick.best.drone };
  if (!e.sub) { $('tok').innerHTML = `<p>${pill(false, 'Who?')}Enter your officer id first. Rejections are logged too.</p>`; $('officer').focus(); return; }
  $('approve').disabled = true; $('reject').disabled = true; enable(false); S.done = 'rejected'; ready();
  $('tok').innerHTML = `<p><b>Rejected</b> by ${esc(e.sub)} (${esc(role)}). Nothing launches.</p>`;
  log(`${esc(role)} rejected the launch. No approval issued.`, 'bad');
  try { if (relay.relay()) await relay.reject({ incident: e.incident, module: e.module, drone: e.drone }); else await appendAudit(browserStore(), { ...e, result: 'rejected' }); }
  catch (err) { log(`The rejection could not be logged: ${esc(err.message)}.`, 'bad'); }
}

async function connectRelay() {
  const out = $('relay-out'), btn = $('relay-go');
  if (relay.relay()) { relay.disconnect(); $('relay-code').value = ''; btn.textContent = 'Connect'; $('officer').disabled = !!me; if (me) $('officer').value = me.id; out.innerHTML = '<p>Disconnected. Back to demo signing.</p>'; ready(); return; }
  btn.disabled = true;
  try {
    const s = await relay.connect($('relay-url').value, $('relay-code').value);
    $('officer').value = s.sub; $('officer').disabled = true; btn.textContent = 'Disconnect';
    out.innerHTML = `<p>${pill(true, 'Connected')}Signed in as ${esc(s.sub)}. The relay holds the key and the log, and speaks for ${s.docks.length} docks${s.docks.some((d) => d.real) ? `. Real: ${s.docks.filter((d) => d.real).map((d) => `${esc(d.status.dock)} (${esc(d.status.state)})`).join(', ')}` : ', all simulated'}.</p>`;
    log(`Relay connected as ${esc(s.sub)}.`); ready();
  } catch (err) { out.innerHTML = `<p>${pill(false, 'No link')}${esc(err.message)}.</p>`; }
  btn.disabled = false;
}

async function second() {
  const a = S.a, btn = $('second');
  if (!a || a.abstain) return;
  btn.disabled = true; $('second-out').innerHTML = '<p class="muted small">Asking...</p>';
  const r = await askSecondOpinion($('call-text').value, a);
  $('second-out').innerHTML = r.ok ? `<p class="small"><b>AI second opinion (advisory only):</b> ${esc(r.text)}</p>` : `<p class="small muted">Second opinion unavailable: ${esc(r.reason)}</p>`;
  btn.disabled = false;
}

/** New words or a new place make the old suggestion wrong, so it is cleared instead of left standing. */
function changed(what) {
  if ($('ring').disabled) hangUp(); // typing over a call that is still playing stops it
  if (S.a || S.done) { const id = S.incident; reset(); S.incident = id; log(`The ${what} changed. Get a new suggestion.`); }
  ready();
}

function addModule() {
  let def;
  try { def = JSON.parse($('reg-json').value); } catch { $('reg-out').innerHTML = `<p>${pill(false, 'No')}That is not valid JSON.</p>`; return; }
  const r = registerModule(def);
  $('reg-out').innerHTML = r.ok
    ? `<p>${pill(true, 'Added')}${esc(def.type)} is plugged in${def.replaces ? `, in the slot of ${esc(def.replaces)}` : ''}. Type a call that uses its keywords and press Get suggestion.</p>`
    : `<ul class="checks">${r.errors.map((e) => `<li>${pill(false, 'No')}${esc(e)}</li>`).join('')}</ul>`;
  if (r.ok) log(`Module type ${esc(def.type)} registered.`);
}

// Every definition in modules/ is offered here, so a merged pull request shows up in the app by itself.
const shared = Object.values(import.meta.glob(['../../modules/*.json', '!../../modules/index.json'], { eager: true, import: 'default' }));

if (!globalThis.crypto?.subtle) {
  $('app').innerHTML = '<p class="card">This site signs approvals with the browser\'s Web Crypto API, which needs HTTPS or localhost.</p>';
} else {
  $('samples').innerHTML = calls.map((c, i) => `<button type="button" data-i="${i}" aria-pressed="false">${esc(c.id)} ${esc(c.title)}</button>`).join('');
  $('samples').addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) pickCall(+b.dataset.i); });
  $('analyse').addEventListener('click', () => analyse());
  $('ring').addEventListener('click', ring);
  $('ai').addEventListener('click', (e) => { if (e.target.id === 'second') second(); else if (e.target.dataset.type) analyse(e.target.dataset.type); });
  $('call-text').addEventListener('input', () => changed('call'));
  for (const id of ['lat', 'lon']) $(id).addEventListener('input', () => { S.shapes = []; changed('location'); });
  $('add-module').addEventListener('click', addModule);
  $('shared').innerHTML = shared.map((d, i) => `<option value="${i}">${esc(d.name)} (${esc(d.type)})</option>`).join('');
  const show = () => { $('reg-json').value = JSON.stringify(shared[+$('shared').value], null, 2); };
  $('shared').addEventListener('change', show); if (shared.length) show();
  $('relay-go').addEventListener('click', connectRelay);
  $('scan').addEventListener('click', scan);
  $('write').addEventListener('click', write);
  $('sim-ok').addEventListener('click', () => onTag(tagText(S.mod.id)));
  $('sim-bad').addEventListener('click', () => onTag(tagText(S.mod.id === 'BLD-01' ? 'FLT-01' : 'BLD-01')));
  $('officer').value = me?.id ?? sessionStorage.getItem('aegis.officer') ?? '';
  $('officer').addEventListener('input', () => { sessionStorage.setItem('aegis.officer', $('officer').value); ready(); });
  if (me) { $('officer').disabled = true; $('role').disabled = true; if (mayApprove && me.role !== 'admin') $('role').value = ROLES[me.role].name; else $('role').innerHTML = `<option>${esc(ROLES[me.role].name)}</option>`; }
  $('hint').innerHTML = me ? `<p>Signed in as <b>${esc(me.name)}</b>, ${esc(ROLES[me.role].name.toLowerCase())}. ${esc(ROLES[me.role].can)}.</p>` : '<p><b>Preview.</b> Play the officer with made-up calls. <a href="./signin.html">Sign in</a> or <a href="./signup.html">sign up</a> to see what each role can do.</p>';
  watchBot(fromBot);
  $('approve').addEventListener('click', approve);
  $('reject').addEventListener('click', reject);
  $('restart').addEventListener('click', () => pickCall(Math.max(0, calls.findIndex((c) => c.id === S.incident))));
  // A shared link opens one call: index.html?call=INC-4101. Only the call's ID is in the link, never what the caller said.
  pickCall(Math.max(0, calls.findIndex((c) => c.id === new URLSearchParams(location.search).get('call'))));
}

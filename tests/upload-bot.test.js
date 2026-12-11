// Uploading a drone's spec sheet, and the Telegram bot that makes made-up ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_FILE, fileText, randomSheet, readSpec } from '../Module/Police app software/spec-reader.js';
import { addDrone, allDrones, confirmDrone, myDrones } from '../Module/Police app software/my-drones.js';
import { matchFleet, stock } from '../Module/Police app software/fleet.js';
import { createAuth, memory } from '../Module/Police app software/server/core.js';
import { createBot, suggest } from '../Module/Police app software/server/bot.js';

const seeded = (s) => () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
const local = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('reader: 500 random sheets in mixed units all come back with the right figures', () => {
  for (let i = 1; i <= 500; i++) {
    const s = randomSheet(seeded(i * 7919)), { spec, missing } = readSpec(s.text);
    assert.deepEqual(missing, [], s.text); assert.equal(spec.name, s.name);
    for (const [k, v] of Object.entries(s.figures)) assert.ok(Math.abs(spec[k] - v) <= (k.endsWith('G') ? 1 : 0.11), `${k} ${spec[k]} not ${v}\n${s.text}`);
  }
});

test("reader: makers' layouts, pounds, and figures that belong to something else", () => {
  const a = readSpec('Matrice 30T Specifications\nDimensions 470 x 585 x 215 mm\nWeight 3770 ± 10 g (including two batteries)\nMax Takeoff Weight 4069 g\nMax Ascent Speed 6 m/s\nMax Horizontal Speed 23 m/s\nMax Wind Resistance 12 m/s\nMax Hover Time 36 min\nRemote Controller Weight 1250 g\nhttps://enterprise.dji.com/matrice-30/specs').spec;
  assert.deepEqual([a.name, a.massG, a.mtowG, a.speedMs, a.maxWindMs, a.hoverMin, a.payloadG], ['DJI Matrice 30T', 3770, 4069, 23, 12, 36, null]);
  const b = readSpec('Drone: Big One\nBattery weight: 2 lb\nAircraft weight: 8.8 lbs\nMTOW: 15 lb\nPayload capacity: 3 lb\nTop speed 40 mph\nWind limit 20 knots\nEndurance 0.75 hours').spec;
  assert.deepEqual([b.name, b.massG, b.mtowG, b.payloadG, b.speedMs, b.maxWindMs, b.hoverMin], ['Big One', 3992, 6804, 1361, 17.9, 10.3, 45]);
  const c = readSpec('My drone\nWeight: heavy\nMax takeoff weight: 4 kg'); assert.equal(c.spec.massG, null); assert.ok(c.missing.includes('massG')); // never guesses
  assert.equal(readSpec('').missing.length, 5); assert.equal(readSpec('{"name": "Json One", "weight": "900 g", "max takeoff weight": "1.2 kg"}').spec.mtowG, 1200);
});

test('upload: photos, strange files and huge files are refused in plain words', async () => {
  const f = (name, size = 10) => ({ name, size, text: async () => 'x' });
  await assert.rejects(fileText(f('a.jpg')), /cannot read photos/); await assert.rejects(fileText(f('a.exe')), /PDF, TXT/); await assert.rejects(fileText(f('a.txt', MAX_FILE + 1)), /10 MB/);
  assert.equal(await fileText(f('a.txt')), 'x');
});

test('an automatic drone joins with a warning on every suggestion until a person checks it', () => {
  const box = local(), form = { name: 'Heron 1', massG: 3000, mtowG: 4200, payloadG: null, speedMs: 20, hoverMin: 40, maxWindMs: 12, lat: 37.55, lon: -121.97, dock: 'dock-01', link: 'hand' };
  assert.ok(addDrone(form, box).errors, 'without a person or a reader nothing is added');
  const { drone } = addDrone({ ...form, auto: 'the spec reader' }, box); assert.equal(drone.unchecked, true); assert.match(drone.src, /not checked by a person/);
  const best = () => matchFleet({ type: 'NAL' }, stock(), allDrones(box).filter((d) => d.own), undefined, '2026-12-11').best;
  assert.equal(best().verdict, 'warn'); assert.deepEqual(best().reasons, ['unchecked_figures']);
  confirmDrone(drone.id, 'badge-1', box); assert.equal(myDrones(box)[0].unchecked, undefined); assert.equal(best().verdict, 'go'); assert.match(myDrones(box)[0].src, /confirmed by badge-1/);
});

test('bot: what it recommends always fits the drone', () => {
  let fits = 0; for (let i = 1; i <= 200; i++) { const s = suggest(seeded(i * 104729), '2026-12-11'); assert.ok(s); if (s.module) { fits++; assert.ok(s.grams < s.room); } else assert.equal(s.call, null); }
  assert.ok(fits > 100, `${fits} of 200`);
});

async function site(reply = {}) {
  let t = Date.parse('2026-12-11T06:00:00Z'); const store = memory(), secret = 'k'.repeat(64), sent = [], auth = createAuth({ store, secret, now: () => t });
  const bot = createBot({ store, auth, secret, site: 'https://o.example', now: () => t, fetchImpl: async (url, o) => { sent.push([url, JSON.parse(o.body)]); return new Response(JSON.stringify(reply[url.split('/').pop()] ?? { ok: true, result: { username: 'aegis_test_bot' } })); } });
  const req = (body, cookie, path = '/api/bot') => new Request(`https://o.example${path}`, { method: body ? 'POST' : 'GET', headers: { host: 'o.example', origin: 'https://o.example', ...(cookie && { cookie }), ...(body && { 'content-type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) });
  const join = async (id, admin) => (await auth.account(req({ do: 'join', password: 'four plain words here', token: await auth.invite({ id, name: id, role: 'officer', agency: 'A', admin, by: 'x' }) }, null, '/api/account'))).headers.get('set-cookie').split(';')[0];
  const call = async (body, cookie) => { const r = await bot.app(req(body, cookie)); return { status: r.status, ...(await r.json()) }; };
  let n = 0; const tell = async (text, { chat = 7, key = sent.find(([u]) => u.endsWith('setWebhook'))?.[1].secret_token, type = 'private', id = ++n } = {}) => { const r = await bot.webhook(new Request('https://o.example/api/telegram', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': key ?? '' }, body: JSON.stringify({ update_id: id, message: { text, chat: { id: chat, type }, from: { id: chat } } }) })); return { status: r.status, ...(await r.json()) }; };
  return { store, auth, join, call, tell, sent, tick: (s) => { t += s * 1000; } };
}
const TOKEN = `12345678:${'a'.repeat(35)}`;

test('bot: only an admin connects it, and the token is not kept', async () => {
  const s = await site(), boss = await s.join('boss', true), sam = await s.join('sam-1');
  assert.equal((await s.call({ do: 'setup', token: TOKEN }, sam)).status, 403); assert.equal((await s.call({ do: 'setup', token: TOKEN })).status, 401); assert.equal((await s.call({ do: 'setup', token: 'x' }, boss)).status, 400);
  assert.equal((await s.call({ do: 'link' }, sam)).status, 409);
  assert.equal((await s.call({ do: 'setup', token: TOKEN }, boss)).name, 'aegis_test_bot'); assert.equal(s.sent[1][1].url, 'https://o.example/api/telegram');
  assert.ok(![...s.store.m.values()].join().includes('a'.repeat(35)));
});

test('bot: a linked officer gets a drone in their own app, and nobody else can use the bot', async () => {
  const s = await site(), boss = await s.join('boss', true), sam = await s.join('sam-1'); await s.call({ do: 'setup', token: TOKEN }, boss);
  assert.equal((await s.tell('/drone', { key: 'wrong' })).status, 401); assert.match((await s.tell('/drone')).text, /not linked/);
  const code = (await s.call({ do: 'link' }, sam)).url.split('start=')[1]; assert.match((await s.tell(`/start ${code}`)).text, /Linked to sam-1/); assert.match((await s.tell(`/start ${code}`, { chat: 8 })).text, /run out/); // works once
  assert.deepEqual(await s.tell('/drone', { type: 'group' }), { status: 200 }); assert.match((await s.tell('hello')).text, /Send \/drone/);
  const said = await s.tell('/drone', { id: 900 }); assert.match(said.text, /I recommend this module|No module fits/); assert.equal(said.chat_id, 7);
  assert.deepEqual(await s.tell('/drone', { id: 900 }), { status: 200 }); assert.match((await s.tell('/drone')).text, /One at a time/);
  s.tick(6); await s.tell('/drone'); const mine = await s.call(null, sam); assert.equal(mine.linked, true); assert.equal(mine.drones.length, 2);
  assert.ok(addDrone({ ...mine.drones[0].form }, local()).drone.unchecked); assert.deepEqual((await s.call(null, boss)).drones, []);
  await s.auth.account(new Request('https://o.example/api/account', { method: 'POST', headers: { host: 'o.example', origin: 'https://o.example', cookie: boss, 'content-type': 'application/json' }, body: JSON.stringify({ do: 'active', id: 'sam-1', on: false }) }));
  s.tick(60); assert.match((await s.tell('/drone')).text, /not linked/); // blocking a person also cuts off their chat
});

test('bot: a link code runs out after ten minutes, and unlinking stops it', async () => {
  const s = await site(), boss = await s.join('boss', true); await s.call({ do: 'setup', token: TOKEN }, boss);
  const a = (await s.call({ do: 'link' }, boss)).url.split('start=')[1]; s.tick(601); assert.match((await s.tell(`/start ${a}`)).text, /run out/);
  const b = (await s.call({ do: 'link' }, boss)).url.split('start=')[1]; await s.tell(`/start ${b}`); await s.call({ do: 'unlink' }, boss); assert.match((await s.tell('/drone')).text, /not linked/);
});

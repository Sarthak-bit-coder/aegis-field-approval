// The Telegram bot. Someone who is signed in links their own chat once. After that, /drone makes a made-up drone, works out which module
// suits it, and puts both in that person's officer app. Telegram can read bot chats, so nothing real ever goes through here.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { CALLS } from '../../../src/practice/logic.js';
import { DRONES, DEFAULT_POLICY, matchFleet, stock } from '../fleet.js';
import { assess } from '../model.js';
import { makeDrone } from '../my-drones.js';
import { randomSheet, readSpec } from '../spec-reader.js';

const sha = (s) => createHash('sha256').update(s).digest('hex');
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store' } });
const WHERE = { 'INC-4100': [37.5485, -121.9665], 'INC-4101': [37.556, -121.964], 'INC-4102': [37.549, -121.989] };
const HELP = 'Send /drone and I will make a made-up drone, pick a module for it and put both in your officer app. Everything here is made up. In an emergency, call 911.';

/** A made-up drone, read by the same reader as an upload, and the module that suits it for a made-up call. null: this one can carry none. */
export function suggest(rnd = Math.random, today = new Date().toISOString().slice(0, 10)) {
  const sheet = randomSheet(rnd), { spec } = readSpec(sheet.text), home = DRONES[Math.floor(rnd() * DRONES.length)], start = Math.floor(rnd() * CALLS.length);
  const form = { ...spec, lat: home.at.lat, lon: home.at.lon, dock: home.dock, link: 'hand', auto: 'the Telegram bot' }, { drone } = makeDrone(form);
  if (!drone) return null;
  for (let i = 0; i < CALLS.length; i++) { // the next call, if nothing this drone can carry suits this one
    const call = CALLS[(start + i) % CALLS.length], [lat, lon] = WHERE[call.id] ?? [home.at.lat, home.at.lon]; let best = null;
    const a = assess({ text: call.text, today, ready: (type) => (best = matchFleet({ type, at: { lat, lon } }, stock(), [drone], DEFAULT_POLICY, today).best) && { id: best.module } });
    if (best) return { form, call: { id: call.id, text: call.text }, module: best.module, moduleName: a.name, grams: best.grams, room: drone.limitG };
  }
  return { form, call: null, module: null, room: drone.limitG };
}

export function createBot({ store, auth, secret, site, fetchImpl = globalThis.fetch, now = () => Date.now(), make = suggest }) {
  const hook = createHmac('sha256', secret).update('telegram webhook').digest('hex'), same = (a, b) => timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));
  const telegram = async (token, method, body) => { const r = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', signal: AbortSignal.timeout(10000), headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return r.json(); };

  /** What the officer app calls. GET: new drones for this person. POST: set up, link, unlink. */
  async function app(req) {
    const me = await auth.who(req, req.method !== 'GET');
    if (!me) return json(401, { error: 'sign in first' });
    if (req.method === 'GET') { const chat = await store.get(`tgof/${me.id}`), bot = chat ? true : !!(await store.get('telegram')); return json(200, { bot, linked: !!chat, drones: chat ? (await store.get(`fleet/${me.id}`))?.drones ?? [] : [] }); }
    const { error, body } = await auth.body(req); if (error) return error;
    if (body.do === 'link') {
      const bot = await store.get('telegram'); if (!bot) return json(409, { error: 'An admin has to connect the bot on the People page first.' });
      const code = randomBytes(24).toString('base64url'); await store.put(`tglink/${sha(code)}`, { id: me.id, v: me.v, exp: now() + 600000 });
      return json(200, { url: `https://t.me/${bot.name}?start=${code}` });
    }
    if (body.do === 'unlink') { const c = await store.get(`tgof/${me.id}`); if (c) await store.del(`tg/${c.chat}`); await store.del(`tgof/${me.id}`); return json(200, { ok: true }); }
    if (body.do === 'setup') {
      if (me.role !== 'admin') return json(403, { error: 'only an admin can do that' });
      const token = String(body.token ?? '').trim(); if (!/^\d{6,12}:[\w-]{30,60}$/.test(token)) return json(400, { error: 'That does not look like a bot token. Copy the whole line from @BotFather.' });
      try {
        const who = await telegram(token, 'getMe', {}); if (!who.ok || !/^\w{3,40}$/.test(who.result?.username ?? '')) return json(400, { error: 'Telegram did not accept that token.' });
        const set = await telegram(token, 'setWebhook', { url: `${site}/api/telegram`, secret_token: hook, allowed_updates: ['message'], drop_pending_updates: true }); if (!set.ok) return json(502, { error: 'Telegram would not connect the bot to this website.' });
        await store.put('telegram', { name: who.result.username }); // the token itself is not kept: replies go back in the answer to each message
        return json(200, { name: who.result.username });
      } catch { return json(502, { error: 'Could not reach Telegram. Try again.' }); }
    }
    return json(400, { error: 'bad request' });
  }

  /** What Telegram calls. Anything without our secret is refused; anything else gets a 200, or Telegram would keep sending it. */
  async function webhook(req) {
    if (req.method !== 'POST' || !same(req.headers.get('x-telegram-bot-api-secret-token') ?? '', hook)) return json(401, { error: 'no' });
    let up; try { up = await req.json(); } catch { return json(200, {}); }
    const m = up?.message, chat = m?.chat?.id; if (m?.chat?.type !== 'private' || !Number.isSafeInteger(chat) || m.from?.id !== chat) return json(200, {});
    const say = (text) => json(200, { method: 'sendMessage', chat_id: chat, text }), text = String(m.text ?? '').trim(), start = /^\/start ([\w-]{32})$/.exec(text);
    if (start) {
      const k = `tglink/${sha(start[1])}`, l = await store.get(k); if (!l || l.exp < now()) return say('That link has run out. Press Link my Telegram in the officer app again.');
      await store.del(k); const old = await store.get(`tgof/${l.id}`); if (old) await store.del(`tg/${old.chat}`);
      await store.put(`tg/${chat}`, { id: l.id, v: l.v }); await store.put(`tgof/${l.id}`, { chat });
      return say(`Linked to ${l.id}. ${HELP}`);
    }
    const link = await store.get(`tg/${chat}`), u = link && await store.get(`users/${link.id}`);
    if (!u || !u.active || u.v !== link.v) return say('This chat is not linked to an officer account. Sign in to the officer app and press Link my Telegram.');
    if (!/^\/(drone|random)\b/i.test(text)) return say(HELP);
    const key = `fleet/${u.id}`, f = (await store.get(key)) ?? { drones: [] };
    if (f.drones.some((d) => d.update === up.update_id)) return json(200, {}); // Telegram sent the same message twice
    if (f.drones[0] && now() - f.drones[0].at < 5000) return say('One at a time. Try again in a few seconds.');
    const s = make(); if (!s) return say('That one did not work. Send /drone again.');
    await store.put(key, { drones: [{ ...s, update: up.update_id, at: now() }, ...f.drones].slice(0, 5) });
    return say(s.module ? `🚁 ${s.form.name} (made up)\n✅ I recommend this module: ${s.module}, ${s.moduleName}. It weighs ${s.grams} g and this drone has ${s.room} g of room.\nIt is in your officer app now. Nothing launches until a person approves it.`
      : `🚁 ${s.form.name} (made up)\n⛔ No module fits: it has ${Math.max(0, s.room)} g of room. It is in your officer app now.`);
  }
  return { app, webhook };
}

// The private website on Vercel: accounts live in a private Blob store, the session secret in the project's settings.
import { del, get, list, put } from '@vercel/blob';
import { createAuth } from './core.js';
import { createBot } from './bot.js';

const opt = { access: 'private' }, at = (k) => `${k}.json`;
export const store = {
  async get(k) { const r = await get(at(k), { ...opt, useCache: false }); return r?.statusCode === 200 ? new Response(r.stream).json() : null; },
  async put(k, v) { await put(at(k), JSON.stringify(v), { ...opt, addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' }); },
  async del(k) { await del(at(k)); },
  async list(prefix) { const out = []; let cursor; do { const r = await list({ prefix, cursor }); out.push(...r.blobs.map((b) => b.pathname.replace(/\.json$/, ''))); cursor = r.hasMore ? r.cursor : null; } while (cursor); return out; },
};
let auth, robot;
/** Made on first use. With no secret this throws, so a badly set up site stays shut. */
export const hosted = () => (auth ??= createAuth({ store, secret: process.env.SESSION_SECRET }));
export const bot = () => (robot ??= createBot({ store, auth: hosted(), secret: process.env.SESSION_SECRET, site: `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "aegis-field-approval.vercel.app"}` }));

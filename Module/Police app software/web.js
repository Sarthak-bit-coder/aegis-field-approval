// Live data from the web, each source on its own so one failure never blocks the rest:
//   Open-Meteo forecast (wind, gusts, rain, temperature) and marine (wave height): free, no key.
//   OpenStreetMap Overpass (nearest water, open ground): free but often busy, so failure is expected and handled.
//   Wikipedia summary (public reference text for a module's topic): free, no key.
// Privacy: the location is rounded to 3 decimals (about 110 m) before it leaves the browser; nothing else is sent.
// Pass fetchImpl so tests can run with canned responses and no network.

const r3 = (x) => Math.round(x * 1000) / 1000;
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
export const validLoc = (l) => !!l && Number.isFinite(l.lat) && Number.isFinite(l.lon) && Math.abs(l.lat) <= 90 && Math.abs(l.lon) <= 180;

async function getJson(fetchImpl, url, init = {}, ms = 6000) {
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(new Error('took too long')), ms);
  try {
    const r = await fetchImpl(url, { ...init, signal: ac.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(timer); }
}

const km = (a, b) => { // haversine, metres
  const R = 6371000, rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

export function parseWeather(j) {
  const c = j?.current;
  if (!c) return null;
  const interval = num(c.interval) > 0 ? c.interval : 900; // precipitation is mm over the last interval
  const w = { tempC: num(c.temperature_2m), windMs: num(c.wind_speed_10m), gustMs: num(c.wind_gusts_10m),
    precipMmH: num(c.precipitation) === null ? null : c.precipitation * 3600 / interval, time: String(c.time ?? '') };
  return [w.tempC, w.windMs, w.gustMs, w.precipMmH].some((v) => v === null) ? null : w;
}

export function parseTerrain(j, at, radiusM) {
  if (!Array.isArray(j?.elements)) return null;
  let waterM = null, open = 0; const shapes = [];
  for (const el of j.elements) {
    const t = el.tags ?? {}, c = el.center ?? (el.lat !== undefined ? { lat: el.lat, lon: el.lon } : null);
    const pts = (Array.isArray(el.geometry) ? el.geometry : []).filter((p) => num(p?.lat) !== null && num(p?.lon) !== null);
    const wet = t.natural === 'water' || t.waterway || t.natural === 'coastline', green = t.leisure === 'park' || t.leisure === 'pitch' || t.landuse === 'grass';
    if (pts.length > 1 && (wet || green || t.highway)) shapes.push({ kind: t.natural === 'water' ? 'water' : wet ? 'river' : green ? 'open' : 'road', pts });
    // The nearest bank, not the middle of the lake. Replies with no outline fall back to the middle.
    if (wet) for (const p of pts.length ? pts : c ? [c] : []) { const d = Math.round(km(at, p)); if (waterM === null || d < waterM) waterM = d; }
    else if (green) open++;
  }
  return { radiusM, waterM, open, shapes };
}

/** { weather, waves, terrain, loc, errors } ; any piece is null when its source failed. */
export async function fetchContext(loc, fetchImpl = globalThis.fetch, radiusM = 500) {
  if (!validLoc(loc)) return { loc: null, weather: null, waves: null, terrain: null, errors: ['location is not valid'] };
  const at = { lat: r3(loc.lat), lon: r3(loc.lon) }, errors = [];
  const q = `[out:json][timeout:10];(way(around:${radiusM},${at.lat},${at.lon})["natural"="water"];way(around:${radiusM},${at.lat},${at.lon})["waterway"];way(around:${radiusM},${at.lat},${at.lon})["leisure"~"park|pitch"];way(around:${radiusM},${at.lat},${at.lon})["landuse"="grass"];);out tags geom 40;way(around:${radiusM},${at.lat},${at.lon})["highway"~"^(primary|secondary|tertiary|residential|unclassified)$"];out tags geom 80;`;
  const [w, m, t] = await Promise.allSettled([
    getJson(fetchImpl, `https://api.open-meteo.com/v1/forecast?latitude=${at.lat}&longitude=${at.lon}&current=temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m&wind_speed_unit=ms`, {}, 5000),
    getJson(fetchImpl, `https://marine-api.open-meteo.com/v1/marine?latitude=${at.lat}&longitude=${at.lon}&current=wave_height`, {}, 5000),
    getJson(fetchImpl, 'https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(q)}` }, 5000),
  ]);
  const weather = w.status === 'fulfilled' ? parseWeather(w.value) : null;
  if (!weather) errors.push(`weather unavailable${w.status === 'rejected' ? ` (${w.reason.message})` : ''}`);
  const waves = m.status === 'fulfilled' ? num(m.value?.current?.wave_height) : null; // null inland is normal, not an error
  const terrain = t.status === 'fulfilled' ? parseTerrain(t.value, at, radiusM) : null;
  if (!terrain) errors.push(`map data unavailable${t.status === 'rejected' ? ` (${t.reason.message})` : ''}`);
  return { loc: at, weather, waves, terrain, errors };
}

/** Only ever link to Wikipedia, whatever the response says. */
function wikiUrl(u, title) {
  const ok = typeof u === 'string' && u.startsWith('https://en.wikipedia.org/');
  return ok ? u : `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`;
}

/** Public reference summary for a topic: { title, text, url } or null. */
export async function fetchReference(title, fetchImpl = globalThis.fetch) {
  if (!/^[A-Za-z0-9_\-()%,.']{2,80}$/.test(title ?? '')) return null;
  try {
    const j = await getJson(fetchImpl, `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`, { headers: { Accept: 'application/json' } });
    if (j?.type !== 'standard' || typeof j.extract !== 'string' || !j.extract) return null;
    return { title: String(j.title), text: j.extract.length > 420 ? j.extract.slice(0, 420).replace(/\s+\S*$/, '...') : j.extract, url: wikiUrl(j.content_urls?.desktop?.page, title) };
  } catch { return null; }
}

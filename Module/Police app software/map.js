// A small map drawn by the app itself: the call is the orange triangle, docks are squares. Water, parks and roads come from the same
// OpenStreetMap reply the flotation check uses, so no map company is contacted and the security rules stay as they are.
import saved from './demo-map.json' with { type: 'json' };

const W = 600, H = 340, esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** -> function from { lat, lon } to [x, y] with the call in the middle, plus metres per pixel. Good enough over a few kilometres. */
export function project(call, reach = []) {
  const mx = 111320 * Math.cos(call.lat * Math.PI / 180), my = 110540;
  const away = (p) => [(p.lon - call.lon) * mx, (call.lat - p.lat) * my];
  const scale = Math.max(400 / (H / 2), ...reach.map(away).flatMap(([x, y]) => [Math.abs(x) / (W / 2 - 70), Math.abs(y) / (H / 2 - 40)]));
  return { scale, xy: (p) => { const [x, y] = away(p); return [W / 2 + x / scale, H / 2 + y / scale]; } };
}
const line = (pts, xy) => pts.map((p, i) => `${i ? 'L' : 'M'}${xy(p).map((v) => v.toFixed(1)).join(' ')}`).join('');

/** What to draw: the live reply, or the saved streets around the sample calls when the live map is slow, off or has not arrived. */
const demo = saved.shapes.map(([kind, n]) => ({ kind, pts: Array.from({ length: n.length / 2 }, (_, i) => ({ lat: 37 + n[2 * i] / 1e5, lon: -122 + n[2 * i + 1] / 1e5 })) }));
export const shapesFor = (call, live = []) => { const [s, w, n, e] = saved.box; return call && call.lat > s && call.lat < n && call.lon > w && call.lon < e ? demo : live; };

/** shapes: [{ kind: 'water' | 'river' | 'open' | 'road', pts: [{ lat, lon }] }]. best: the recommended drone's id, or null. */
export function mapSvg({ call, drones = [], shapes = [], best = null }) {
  if (!call) return '<p class="muted small" style="padding:14px">Enter a latitude and longitude to see the map.</p>';
  const to = drones.find((d) => d.id === best), { xy, scale } = project(call, to ? [to.at] : []);
  const ring = [250, 500, 1000, 2000, 4000].find((m) => m / scale > 70) ?? 8000, r = ring / scale;
  const docks = drones.map((d) => ({ d, p: xy(d.at) })).filter(({ p: [x, y] }) => x > 8 && x < W - 8 && y > 8 && y < H - 8);
  const order = ['open', 'water', 'river', 'road'];
  const drawn = [...shapes].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).map((s) => `<path class="${s.kind}" d="${line(s.pts, xy)}${s.kind === 'water' || s.kind === 'open' ? 'Z' : ''}"/>`).join('');
  const [cx, cy] = [W / 2, H / 2];
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Map. The orange triangle is the call${to ? `, and ${esc(to.name)} flies to it` : ''}. ${docks.length} dock${docks.length === 1 ? '' : 's'} in view.">
    ${drawn}<circle class="ring" cx="${cx}" cy="${cy}" r="${r.toFixed(1)}"/><text x="${cx}" y="${(cy + r - 8).toFixed(1)}" text-anchor="middle">${ring < 1000 ? `${ring} m` : `${ring / 1000} km`}</text>
    ${to ? `<path class="fly" d="${line([to.at, call], xy)}"/>` : ''}
    ${docks.map(({ d, p: [x, y] }) => `<rect class="dock" x="${(x - 7).toFixed(1)}" y="${(y - 7).toFixed(1)}" width="14" height="14" rx="3"/><text x="${x.toFixed(1)}" y="${(y + 25).toFixed(1)}" text-anchor="middle">${esc(d.name)}</text>`).join('')}
    <path class="call" d="M${cx} ${cy - 19}l17 30h-34Z"/><text x="${cx}" y="${cy - 27}" text-anchor="middle">Call</text></svg>${shapes.length ? '<small>Map data from OpenStreetMap contributors</small>' : ''}`;
}

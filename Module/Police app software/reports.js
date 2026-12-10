// Reports sent in from the Report page. shortcut: they stay in this browser, so the demo works with no server. A real build sends
// them to the dispatch centre, which decides what becomes a call.
const KEY = 'aegis.reports';
const ok = (r) => !!r && /^RPT-\d{4}$/.test(r.id) && typeof r.text === 'string' && r.text.length >= 10 && r.text.length <= 1000 && typeof r.title === 'string'
  && Number.isFinite(r.lat) && Math.abs(r.lat) <= 90 && Number.isFinite(r.lon) && Math.abs(r.lon) <= 180;

export function reports(local = localStorage) {
  try { const a = JSON.parse(local.getItem(KEY) ?? '[]'); return Array.isArray(a) ? a.filter(ok) : []; } catch { return []; }
}
/** -> { id } or { errors }. */
export function addReport({ text, lat, lon }, local = localStorage) {
  const all = reports(local), t = String(text ?? '').trim(), errors = [];
  if (t.length < 10 || t.length > 1000) errors.push('Describe what you saw in 10 to 1,000 characters.');
  const num = (s) => (String(s ?? '').trim() === '' ? NaN : Number(s)), at = { lat: num(lat), lon: num(lon) };
  if (!(Math.abs(at.lat) <= 90 && Math.abs(at.lon) <= 180)) errors.push('Enter a latitude from -90 to 90 and a longitude from -180 to 180.');
  if (errors.length) return { errors };
  const id = `RPT-${String(Math.max(0, ...all.map((r) => Number(r.id.slice(4)))) + 1).padStart(4, '0')}`;
  local.setItem(KEY, JSON.stringify([...all, { id, title: `Report: ${t.length > 34 ? `${t.slice(0, 34).trimEnd()}...` : t}`, text: t, ...at }].slice(-20)));
  return { id };
}

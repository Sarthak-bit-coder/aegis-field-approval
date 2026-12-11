// The page's link to the relay (firmware/relay/relay.mjs). With it, the relay holds the key, knows the officer and keeps the log.
// The access code stays in memory only: a reload asks for it again.
let link = null; // { url, code, sub }
export const relay = () => link;

const okUrl = (s) => { try { const u = new URL(s); return u.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(u.hostname) ? u.origin : null; } catch { return null; } };

async function call(to, path, body, ms = 8000) {
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(to.url + path, { method: body ? 'POST' : 'GET', signal: ac.signal, headers: { authorization: `Bearer ${to.code}`, ...(body && { 'content-type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(String(j.error ?? `relay answered ${r.status}`));
    return j;
  } catch (e) { throw e.name === 'AbortError' || e instanceof TypeError ? new Error('cannot reach the relay') : e; } finally { clearTimeout(timer); }
}

export async function connect(url, code) {
  const to = { url: okUrl(url), code };
  link = null;
  if (!to.url) throw new Error('the relay address must be https, or localhost');
  const s = await call(to, '/state');
  link = { ...to, sub: s.sub };
  return s;
}
export const disconnect = () => { link = null; };
export const state = () => call(link, '/state');
export const audit = () => call(link, '/audit').then((r) => r.rows);
export const approve = (x) => call(link, '/approve', x, 250000) // a real dock answers when its swap is done
  .then((r) => r.result);
export const reject = (x) => call(link, '/reject', x);

// Two builds. The private website has real accounts, checked by the server on every request (server/core.js): this file only asks who is
// signed in. Everywhere else there are demo accounts: made-up people, no passwords, nothing sent anywhere, protecting nothing.
// shortcut: an agency would want its own login (OpenID Connect, with a second factor) in place of both.
const NOW = 'aegis.session', MADE = 'aegis.accounts';

export const ROLES = {
  officer: { name: 'Police officer', can: 'Approve or reject a launch', approve: true },
  responder: { name: 'First responder', can: 'Approve or reject a launch', approve: true },
  dispatcher: { name: 'Dispatcher', can: 'Approve or reject a launch', approve: true },
  reporter: { name: 'Reporter', can: 'Send in what you saw. Cannot approve', approve: false },
  other: { name: 'Other', can: 'Look around. Cannot approve', approve: false },
};
export const PRIVATE = import.meta.env?.VITE_PRIVATE === 'yes';
let mine = null;
if (PRIVATE) {
  ROLES.admin = { name: 'Admin', can: 'Invite and block people, and approve or reject a launch', approve: true };
  const r = await fetch('/api/account').catch(() => null);
  mine = r?.ok ? await r.json() : null;
  if (!mine) location.replace('/enter/');
}
export const DEMO = [
  { id: 'demo-4471', name: 'Sam Rivera', role: 'officer' },
  { id: 'demo-2208', name: 'Alex Kim', role: 'responder' },
  { id: 'demo-0912', name: 'Jo Patel', role: 'reporter' },
  { id: 'demo-0001', name: 'Guest', role: 'other' },
];

const read = (store, key) => { try { return JSON.parse(store.getItem(key) ?? 'null'); } catch { return null; } };
const valid = (u) => !!u && typeof u.id === 'string' && /^[\w-]{3,20}$/.test(u.id) && typeof u.name === 'string' && u.name.trim().length > 0 && u.name.length <= 40 && Object.hasOwn(ROLES, u.role);
const made = (local) => { const a = read(local, MADE); return Array.isArray(a) ? a.filter(valid) : []; };

export const user = (session = sessionStorage) => { if (PRIVATE) return mine; const u = read(session, NOW); return valid(u) ? u : null; };
export function signIn(id, session = sessionStorage, local = localStorage) {
  const u = [...DEMO, ...made(local)].find((x) => x.id.toLowerCase() === String(id).trim().toLowerCase());
  if (u) session.setItem(NOW, JSON.stringify({ id: u.id, name: u.name, role: u.role }));
  return u ?? null;
}
export const signOut = (session = sessionStorage) => (PRIVATE ? fetch('/api/account', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"do":"signout"}' }) : session.removeItem(NOW));

/** -> list of things to fix; empty means the account exists and is signed in. */
export function signUp({ id, name, role }, session = sessionStorage, local = localStorage) {
  const u = { id: String(id ?? '').trim(), name: String(name ?? '').trim(), role }, e = [];
  if (!u.name || u.name.length > 40) e.push('Enter a name, up to 40 characters.');
  if (!/^[\w-]{3,20}$/.test(u.id)) e.push('The ID needs 3 to 20 letters, numbers or dashes.');
  if (!Object.hasOwn(ROLES, role ?? '')) e.push('Choose a role.');
  if (!e.length && [...DEMO, ...made(local)].some((x) => x.id.toLowerCase() === u.id.toLowerCase())) e.push('That ID is taken. Choose another one.');
  if (e.length) return e;
  local.setItem(MADE, JSON.stringify([...made(local), u].slice(-50)));
  signIn(u.id, session, local);
  return [];
}

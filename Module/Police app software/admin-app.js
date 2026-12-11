// Admin page of the private website: invite people, give a new password link, block and unblock. The server checks the admin on every call.
import { askBot } from './bot-app.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ROLE = { officer: 'Police officer', responder: 'First responder', dispatcher: 'Dispatcher', admin: 'Admin' };
const ask = async (body) => { try { const r = await fetch('/api/account', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json(); return r.ok ? j : { error: j.error }; } catch { return { error: 'Could not reach the website.' }; } };
const bad = (t) => { $('link').innerHTML = `<p><span class="pill bad">Stopped</span>${esc(t)}</p>`; };
const day = (s) => new Date(s * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

async function draw() {
  const r = await ask({ do: 'list' });
  if (r.error) { $('people').innerHTML = `<p><span class="pill bad">Closed</span>${esc(r.error)}</p>`; $('invite').hidden = true; return; }
  const row = (u, state, buttons) => `<tr><th scope="row">${esc(u.name)}<br><span class="muted small">${esc(u.id)}</span></th><td>${esc(ROLE[u.role] ?? (u.role || 'Admin'))}<br><span class="muted small">${esc(u.agency)}</span></td><td>${state}</td><td><div class="row">${buttons}</div></td></tr>`;
  const b = (act, id, label) => `<button type="button" data-do="${act}" data-id="${esc(id)}">${label}</button>`;
  $('people').innerHTML = `<div class="scroll"><table class="grid"><thead><tr><th scope="col">Person</th><th scope="col">Role</th><th scope="col">Access</th><th scope="col">Change</th></tr></thead><tbody>${
    r.users.map((u) => row(u, u.active ? '<span class="pill ok">Open</span>' : '<span class="pill bad">Blocked</span>', u.active ? b('reset', u.id, 'New password link') + (u.role === 'admin' ? '' : b('block', u.id, 'Block')) : b('unblock', u.id, 'Unblock'))).join('')}${
    r.invites.map((i) => row(i, `<span class="pill warn">${i.gone ? 'Link ran out' : 'Invited'}</span><br><span class="muted small">until ${esc(day(i.exp))}</span>`, b('cancel', i.id, 'Cancel link'))).join('')}</tbody></table></div>`;
}
const show = (token, name) => {
  $('link').innerHTML = `<p><span class="pill ok">Ready</span>Send this link to ${esc(name)} yourself, in a private message. It works once, for 72 hours.</p><label class="field" for="url">Link<input id="url" readonly value="${esc(`${location.origin}/enter/#invite=${token}`)}"></label><div class="row"><button type="button" id="copy">Copy link</button></div>`;
  $('copy').addEventListener('click', async (e) => { $('url').select(); try { await navigator.clipboard.writeText($('url').value); e.target.textContent = 'Copied'; } catch { e.target.textContent = 'Press Ctrl+C'; } });
};
$('invite').addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = await ask({ do: 'invite', id: $('id').value, name: $('name').value, role: $('role').value, agency: $('agency').value, checked: $('checked').checked });
  if (r.error) return bad(r.error);
  show(r.token, $('name').value); e.target.reset(); draw();
});
$('people').addEventListener('click', async (e) => {
  const { do: act, id } = e.target.dataset; if (!act) return;
  if (act === 'block' && !confirm(`Block ${id}? They are signed out within a minute.`)) return;
  const r = await ask(act === 'block' || act === 'unblock' ? { do: 'active', id, on: act === 'unblock' } : { do: act, id });
  if (r.error) bad(r.error); else if (r.token) show(r.token, id);
  draw();
});
$('bot').addEventListener('submit', async (e) => {
  e.preventDefault(); const r = await askBot({ do: 'setup', token: $('token').value }); $('token').value = '';
  $('bot-out').innerHTML = r.error ? `<p><span class="pill bad">Stopped</span>${esc(r.error)}</p>` : `<p><span class="pill ok">Connected</span>@${esc(r.name)} answers for this website now. Each person links their own chat on the Fleet readiness page.</p>`;
});
draw();

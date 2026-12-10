// Sign in, sign up and report pages. Each page has only its own form, so each block runs where its form exists.
import { DEMO, ROLES, signIn, signUp, user } from './auth.js';
import { addReport } from './reports.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const say = (id, errors) => { $(id).innerHTML = `<ul class="checks">${errors.map((e) => `<li><span class="pill bad">Fix</span>${esc(e)}</li>`).join('')}</ul>`; };
const home = (role) => { location.href = role === 'reporter' ? './report.html' : './index.html'; };

if ($('signin')) {
  $('demo').innerHTML = DEMO.map((u) => `<button type="button" data-id="${u.id}">${esc(ROLES[u.role].name)}<small>${esc(ROLES[u.role].can)}</small></button>`).join('');
  $('demo').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) home(signIn(b.dataset.id).role); });
  $('signin').addEventListener('submit', (e) => {
    e.preventDefault();
    const u = signIn($('id').value);
    if (u) home(u.role); else { say('signin-out', ['No account has that ID in this browser. Check it, or sign up.']); $('id').focus(); }
  });
}
if ($('signup')) {
  $('role').innerHTML = Object.entries(ROLES).map(([k, r]) => `<option value="${k}">${esc(r.name)}</option>`).join('');
  const can = () => { $('role-can').textContent = `${ROLES[$('role').value].can}.${ROLES[$('role').value].approve ? ' In a real version, an agency would confirm this role first.' : ''}`; };
  $('role').addEventListener('change', can); can();
  $('signup').addEventListener('submit', (e) => {
    e.preventDefault();
    const errors = signUp({ id: $('id').value, name: $('name').value, role: $('role').value });
    if (errors.length) say('signup-out', errors); else home($('role').value);
  });
}
if ($('report')) {
  $('report').addEventListener('submit', (e) => {
    e.preventDefault();
    const r = addReport({ text: $('text').value, lat: $('lat').value, lon: $('lon').value });
    if (r.errors) return say('report-out', r.errors);
    $('text').value = '';
    $('report-out').innerHTML = `<p><span class="pill ok">Saved</span>${r.id} is in the officer's list in this browser.</p>${ROLES[user()?.role]?.approve === false ? '' : '<p><a href="./index.html">Open the officer page</a></p>'}`;
  });
}

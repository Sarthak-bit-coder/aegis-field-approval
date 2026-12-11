// Sign-in and first-visit page. The invitation sits after the # in the link, so it never reaches a server log.
const $ = (id) => document.getElementById(id);
const ask = async (body) => { try { const r = await fetch('/api/account', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json(); return r.ok ? j : { error: j.error ?? 'That did not work. Try again.' }; } catch { return { error: 'Could not reach the website. Check your connection and try again.' }; } };
/** Only ever goes on to a page of this site. */
const onward = () => { let to = '/'; try { const u = new URL(new URLSearchParams(location.search).get('next') ?? '/', location.origin); if (u.origin === location.origin && !u.pathname.startsWith('/enter')) to = u.pathname + u.search; } catch { /* go home */ } location.replace(to); };
const submit = (form, body) => form.addEventListener('submit', async (e) => {
  e.preventDefault(); const b = body(), btn = form.querySelector('button'); if (!b) return;
  btn.disabled = true; $('out').textContent = ''; const r = await ask(b); btn.disabled = false;
  if (r.error) { $('out').textContent = r.error; form.querySelector('[type=password]').select(); } else onward();
});
submit($('signin'), () => ({ do: 'signin', id: $('id').value, password: $('password').value }));

const token = new URLSearchParams(location.hash.slice(1)).get('invite');
if (token) {
  history.replaceState(null, '', location.pathname); // keep it out of the address bar and the history
  const i = await ask({ do: 'peek', token });
  if (i.error) $('out').textContent = i.error;
  else {
    $('title').textContent = i.reset ? 'Choose a new password' : `Welcome, ${i.name}`; $('lead').textContent = `${i.agency}. Your ID is ${i.id}. This link works once.`;
    $('join-id').value = i.id; $('signin').hidden = true; $('join').hidden = false; $('new').focus();
  }
}
submit($('join'), () => { if ($('new').value !== $('again').value) { $('out').textContent = 'The two passwords are not the same.'; return null; } return { do: 'join', token, password: $('new').value }; });

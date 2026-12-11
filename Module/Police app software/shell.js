// What every page shares: the phone menu, the daylight theme, who is signed in and the footer.
import { footCols, SITE } from './links.js';
import { PRIVATE, user, signOut } from './auth.js';

const $ = (s) => document.querySelector(s), root = document.documentElement, bar = $('.bar'), burger = $('.burger'), theme = $('.theme');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Theme: the device decides until the person does.
const light = matchMedia('(prefers-color-scheme: light)');
const isDay = () => (root.dataset.theme ? root.dataset.theme === 'day' : light.matches);
const label = () => { theme.textContent = isDay() ? 'Night' : 'Daylight'; theme.setAttribute('aria-label', isDay() ? 'Night: switch to the dark theme' : 'Daylight: switch to the bright theme'); };
try { const t = localStorage.getItem('aegis.theme'); if (t === 'day' || t === 'night') root.dataset.theme = t; } catch { /* storage is off: follow the device */ }
label(); light.addEventListener('change', label);
theme.addEventListener('click', () => {
  root.dataset.theme = isDay() ? 'night' : 'day'; label();
  try { localStorage.setItem('aegis.theme', root.dataset.theme); } catch { /* the choice lasts until reload */ }
});

// Account
const me = user();
if (me) {
  $('.side').insertAdjacentHTML('afterbegin', `<span class="who">${esc(me.name)}</span>`);
  $('.side .btn').outerHTML = '<button type="button" id="sign-out">Sign out</button>';
  $('#sign-out').addEventListener('click', async () => { await signOut(); sessionStorage.removeItem('aegis.officer'); location.href = PRIVATE ? '/enter/' : './signin.html'; });
  if (me.role === 'admin') $('#links').insertAdjacentHTML('beforeend', `<a href="./admin.html"${location.pathname.endsWith('/admin.html') ? ' aria-current="page"' : ''}>People</a>`);
}

// Phone menu
const open = (on) => { bar.classList.toggle('open', on); burger.setAttribute('aria-expanded', on); burger.setAttribute('aria-label', on ? 'Close menu' : 'Open menu'); };
burger.addEventListener('click', () => open(!bar.classList.contains('open')));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && bar.classList.contains('open')) { open(false); burger.focus(); } });
addEventListener('click', (e) => { if (!e.target.closest('.bar')) open(false); });

$('.foot .wrap').insertAdjacentHTML('beforeend', footCols());
if (SITE !== '../../') for (const a of document.querySelectorAll('a[href^="../../"]')) a.href = SITE + a.getAttribute('href').slice(6);

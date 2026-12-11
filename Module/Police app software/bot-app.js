// The page's side of the Telegram bot, on the private website only: link a chat, and pick up the drones it makes.
import { PRIVATE } from './auth.js';
import { addDrone, myDrones, removeDrone } from './my-drones.js';

const SEEN = 'aegis.bot.seen.v1', EVERY = 20000;
export const askBot = async (body) => { try { const r = await fetch('/api/bot', body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined), j = await r.json(); return r.ok ? j : { error: j.error ?? 'That did not work.' }; } catch { return { error: 'Could not reach the website.' }; } };

/** Puts a drone the bot made into the fleet. Only the bot's own unchecked ones make way when the list is full. */
function take(x) {
  const mine = myDrones(), spare = mine.find((d) => d.auto === 'the Telegram bot'); if (mine.length >= 20 && spare) removeDrone(spare.id);
  return addDrone({ ...x.form, confirmed: false, auto: 'the Telegram bot' }).drone ?? null;
}
/** Looks for new drones while the page is in view, and only if this person linked a chat. onNew(entry, drone) runs for each, oldest first. */
export async function watchBot(onNew) {
  if (!PRIVATE) return;
  const look = async () => {
    if (document.hidden) return true;
    const r = await askBot(); if (r.error) return true; if (!r.linked) return false;
    const seen = Number(localStorage.getItem(SEEN)) || 0;
    for (const x of r.drones.filter((d) => d.at > seen).reverse()) { localStorage.setItem(SEEN, String(x.at)); const d = take(x); if (d) onNew(x, d); }
    return true;
  };
  if (await look()) { setInterval(look, EVERY); document.addEventListener('visibilitychange', look); }
}
/** The "Link my Telegram" block. */
export async function drawLink(box) {
  if (!PRIVATE) return;
  const r = await askBot(); box.hidden = false; if (r.error) { box.querySelector('div').textContent = r.error; return; }
  const out = box.querySelector('div');
  out.innerHTML = !r.bot ? '<p>The bot is not connected yet. An admin does that on the People page.</p>'
    : r.linked ? '<p><span class="pill ok">Linked</span>Send /drone to the bot. The drone shows up on the Approve page within 20 seconds.</p><div class="row"><button type="button" data-do="unlink">Unlink</button></div>'
      : '<div class="row"><button type="button" class="primary" data-do="link">Link my Telegram</button></div>';
  out.onclick = async (e) => {
    const act = e.target.dataset.do; if (!act) return;
    const a = await askBot({ do: act }); if (a.error) { out.insertAdjacentHTML('beforeend', '<p></p>'); out.lastChild.textContent = a.error; return; }
    if (act === 'unlink') return drawLink(box);
    out.innerHTML = '<p><a class="btn" target="_blank" rel="noopener noreferrer">Open the bot</a></p><p class="small muted">Then press Start in Telegram. The link works for 10 minutes. Come back and reload this page.</p>';
    const u = new URL(a.url); if (u.origin === 'https://t.me') out.querySelector('a').href = u.href;
  };
}

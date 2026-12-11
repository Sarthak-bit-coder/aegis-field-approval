// Makes the first admin's invitation link, or a new-password link if that admin exists, and saves it to a file instead of printing it.
//   vercel env run -- node "Module/Police app software/server/admin-link.mjs" <id> "<name>" https://the-site <file>
import { writeFileSync } from 'node:fs';
import { hosted, store } from './hosted.js';

const [id, name, site, file] = process.argv.slice(2);
if (!/^[a-z0-9][a-z0-9_-]{2,19}$/.test(id ?? '') || !name || !/^https:\/\//.test(site ?? '') || !file) throw new Error('Give an ID, a name, the https address and a file to save to.');
const old = await store.get(`users/${id}`);
if (old && old.role !== 'admin') throw new Error('That ID belongs to someone who is not an admin.');
const token = await hosted().invite({ id, name, role: 'admin', agency: 'Aegis', admin: true, reset: !!old, by: 'setup' });
writeFileSync(file, `[InternetShortcut]\r\nURL=${new URL('/enter/', site)}#invite=${token}\r\n`);
console.log(`Saved a link for ${id} that works once, for 72 hours: ${file}`);

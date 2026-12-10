// Builds the officer app as its own website, apart from the main one:  npm run build:officer  then  npm run preview:officer
// To host it: a second Vercel project with build command `npm run build:officer` and output folder `dist-officer`, at the root of a domain.
// Set VITE_HOME there to the main site's address (with a slash at the end) if it is not the one below.
import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.env.VITE_HOME ??= 'https://sarthak-bit-coder.github.io/aegis-explorer/';
const at = (p) => fileURLToPath(new URL(p, import.meta.url)), app = at('./Module/Police app software');
const headers = Object.fromEntries(JSON.parse(readFileSync(at('./vercel.json'), 'utf8')).headers[0].headers.map((h) => [h.key, h.value]));

export default defineConfig({
  root: app, base: './', publicDir: false,
  // The homepage's stylesheet asks for /fonts/..., which the main site serves from public/.
  plugins: [{ name: 'officer-font', generateBundle() { this.emitFile({ type: 'asset', fileName: 'fonts/InterVariable.woff2', source: readFileSync(at('./public/fonts/InterVariable.woff2')) }); } }],
  preview: { headers },
  build: { outDir: at('./dist-officer'), emptyOutDir: true, rollupOptions: { input: ['index', 'fleet', 'build', 'signin', 'signup', 'report'].map((p) => `${app}/${p}.html`) } },
});

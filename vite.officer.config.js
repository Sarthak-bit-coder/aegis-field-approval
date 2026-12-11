// Builds the officer app as its own website. Two kinds:
//   npm run build:officer   the private website: real accounts, checked by the server (Module/Police app software/server). Needs that server.
//   npm run build:demo      the same pages with demo accounts and no sign-in, to run on your own computer and for the browser tests.
import { defineConfig } from 'vite';
import { cpSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.env.VITE_HOME ??= 'https://sarthak-bit-coder.github.io/aegis-explorer/';
const at = (p) => fileURLToPath(new URL(p, import.meta.url)), app = at('./Module/Police app software');
const headers = Object.fromEntries(JSON.parse(readFileSync(at('./vercel.json'), 'utf8')).headers[0].headers.map((h) => [h.key, h.value]));

export default defineConfig(({ mode }) => {
  const demo = mode === 'demo', out = at(demo ? './dist-demo' : './dist-officer');
  process.env.VITE_PRIVATE = demo ? 'no' : 'yes';
  return {
    root: app, base: './', publicDir: false,
    plugins: [{ name: 'officer-files',
      // The homepage's stylesheet asks for /fonts/..., which the main site serves from public/.
      generateBundle() { this.emitFile({ type: 'asset', fileName: 'fonts/InterVariable.woff2', source: readFileSync(at('./public/fonts/InterVariable.woff2')) }); if (!demo) this.emitFile({ type: 'asset', fileName: 'robots.txt', source: 'User-agent: *\nDisallow: /\n' }); },
      // Copied as they are, not bundled: these three files are all that a signed-out visitor may load.
      closeBundle() { if (!demo) cpSync(`${app}/enter`, `${out}/enter`, { recursive: true }); } }],
    preview: { headers, outDir: out },
    build: { outDir: out, emptyOutDir: true, target: 'es2022', rollupOptions: { input: ['index', 'fleet', 'build', 'report', ...(demo ? ['signin', 'signup'] : ['admin'])].map((p) => `${app}/${p}.html`) } },
  };
});

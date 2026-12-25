import { cp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { seedProducts } from './catalog.mjs';

const root = new URL('./', import.meta.url);
const output = new URL('./_site/', root);
if (fileURLToPath(output) !== fileURLToPath(new URL('_site/', root))) throw new Error('Invalid output path');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(new URL('public/', root), output, { recursive: true });
await cp(new URL('pages/demo-api.js', root), new URL('demo-api.js', output));
await writeFile(new URL('demo-seed.js', output), 'window.TrubMetExportSeed = ' + JSON.stringify(seedProducts()) + ';\n');
const html = (await readFile(new URL('index.html', output), 'utf8'))
  .replaceAll('="/', '="./')
  .replace('<script src="./app.js" defer></script>',
    '<script src="./demo-seed.js" defer></script>\n  <script src="./demo-api.js" defer></script>\n  <script src="./app.js" defer></script>')
  .replace('<body>', '<body>\n  <div class="demo-notice">Демонстрация GitHub Pages. Данные, чат и админка сохраняются только в этом браузере. Ключ админки — demo-admin.</div>');
await writeFile(new URL('index.html', output), html);
console.log('GitHub Pages preview built in _site/');

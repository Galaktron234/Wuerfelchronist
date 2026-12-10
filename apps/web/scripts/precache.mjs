import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';

const dist = resolve(process.argv[2] ?? join(import.meta.dirname, '../dist'));
const template = resolve(process.argv[3] ?? join(import.meta.dirname, '../public/sw.js'));

async function files(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const result = [];
  for (const entry of entries) {
    // ONNX enthält mehrere große, alternative Laufzeiten. Nur die benutzte
    // Variante kommt später in den Runtime-Cache, nicht alle in die Erstinstallation.
    // Vite legt gehashte WASM-Dateien zusätzlich unter assets/ ab.
    if (entry.name === 'ort') continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) result.push(...await files(path));
    else if (entry.isFile() && entry.name !== 'sw.js' && !entry.name.endsWith('.map') && !entry.name.endsWith('.wasm')) result.push(path);
  }
  return result;
}

const paths = (await files(dist)).sort();
const source = await readFile(template, 'utf8');
const hash = createHash('sha256').update(source);
const urls = ['/'];
for (const path of paths) {
  const url = '/' + relative(dist, path).split(sep).join('/');
  urls.push(encodeURI(url));
  hash.update(url).update(await readFile(path));
}
if (!urls.includes('/index.html')) throw new Error('PWA-Build: index.html fehlt.');
const version = hash.digest('hex').slice(0, 20);
const worker = source
  .replace(/^const CACHE = .*;$/m, `const CACHE = ${JSON.stringify(`wuerfelchronist-app-${version}`)};`)
  .replace(/^const PRECACHE = .*;$/m, `const PRECACHE = ${JSON.stringify(urls)};`);
await writeFile(join(dist, 'sw.js'), worker);
console.log(`Offline-App: ${urls.length} Dateien, Build ${version}`);

import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { DIECAMERA_FILES, DIECAMERA_PATH, DIECAMERA_REPO, DIECAMERA_REVISION, diceFileLimit, parseDiceClasses, parseDiceManifest, type DiceModelManifest } from '@wuerfelchronist/shared';

const digest = async (path: string, algorithm: 'sha256' | 'sha1' = 'sha256', prefix = '') => {
  const hash = createHash(algorithm).update(prefix);
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
};
async function validFile(path: string, meta: {size: number; sha256?: string; blobId?: string}) {
  try {
    if ((await stat(path)).size !== meta.size) return false;
    return meta.sha256 ? await digest(path) === meta.sha256
      : !!meta.blobId && await digest(path, 'sha1', `blob ${meta.size}\0`) === meta.blobId;
  }
  catch { return false; }
}
interface UpstreamFile { rfilename: string; size: number; blobId?: string; lfs?: {sha256?: string} }

/** Resolve the pinned upstream revision once, verify LFS SHA-256 / Git blob SHA-1,
 * and expose a manifest only after every artifact has been verified. No partial files. */
export async function wuerfelmodelleLaden(dataDir: string, fetcher: typeof fetch = fetch, log = console.log): Promise<void> {
  const dir = resolve(dataDir, 'modelle', DIECAMERA_PATH);
  const manifestPath = resolve(dir, 'manifest.json');
  await mkdir(dir, {recursive: true});
  let cached: DiceModelManifest | undefined;
  try { cached = parseDiceManifest(JSON.parse(await readFile(manifestPath, 'utf8'))); } catch { /* not installed */ }
  if (cached && (await Promise.all(DIECAMERA_FILES.map((f) => validFile(resolve(dir, f), cached!.files[f])))).every(Boolean)) {
    log(`Fertig: ${dir} (geprüft, bereits vorhanden)`); return;
  }
  const metadata = await fetcher(`https://huggingface.co/api/models/${DIECAMERA_REPO}/revision/${DIECAMERA_REVISION}?blobs=true`, {signal: AbortSignal.timeout(60_000)});
  if (!metadata.ok) throw new Error(`dieCamera-Metadaten: HTTP ${metadata.status}`);
  const upstream = await metadata.json() as { sha?: string; siblings?: UpstreamFile[] };
  if (typeof upstream.sha !== 'string' || !/^[0-9a-f]{40}$/.test(upstream.sha) || !upstream.sha.startsWith(DIECAMERA_REVISION) || !Array.isArray(upstream.siblings)) throw new Error('dieCamera-Revision nicht bestätigt.');
  const manifest: DiceModelManifest = {format: 1, revision: upstream.sha, files: {} as DiceModelManifest['files']};
  // Unique staging paths also make two concurrent downloads safe. Published bytes are immutable.
  const temp = resolve(dir, `.download-${randomUUID()}`);
  await mkdir(temp);
  try {
    for (const file of DIECAMERA_FILES) {
      const entry = upstream.siblings.find((s) => s.rfilename === file);
      if (!entry || !Number.isInteger(entry.size) || entry.size < 1 || entry.size > diceFileLimit(file)) throw new Error(`Fehlende/zu große Modelldatei: ${file}`);
      const sha256 = entry.lfs?.sha256;
      if (file.endsWith('.onnx') && (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256))) throw new Error(`Fehlender LFS-Hash: ${file}`);
      if (!sha256 && (typeof entry.blobId !== 'string' || !/^[0-9a-f]{40}$/.test(entry.blobId))) throw new Error(`Fehlender Git-Blob-Hash: ${file}`);
      const dest = resolve(dir, file), staging = resolve(temp, file);
      // Reuse pinned files even when an older manifest is missing newly required artifacts.
      if (await validFile(dest, {size: entry.size, sha256, blobId: entry.blobId})) {
        if (file.endsWith('.json')) parseDiceClasses(JSON.parse(await readFile(dest, 'utf8')));
        manifest.files[file] = {size: entry.size, sha256: sha256 ?? await digest(dest)}; continue;
      }
      const res = await fetcher(`https://huggingface.co/${DIECAMERA_REPO}/resolve/${upstream.sha}/${file}`, {signal: AbortSignal.timeout(600_000)});
      if (!res.ok || !res.body) throw new Error(`${file}: HTTP ${res.status}`);
      const hash = createHash('sha256');
      const gitHash = createHash('sha1').update(`blob ${entry.size}\0`);
      let size = 0;
      const reader = res.body.getReader();
      async function* chunks() {
        try {
          for (;;) {
            const {done, value} = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > entry!.size) throw new Error(`Datei zu groß: ${file}`);
            hash.update(value); gitHash.update(value); yield value;
          }
        } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
      }
      await writeFile(staging, chunks(), {flag: 'wx'});
      const actual = hash.digest('hex');
      if (size !== entry.size || (sha256 ? actual !== sha256 : gitHash.digest('hex') !== entry.blobId)) throw new Error(`Integritätsprüfung fehlgeschlagen: ${file}`);
      if (file.endsWith('.json')) parseDiceClasses(JSON.parse(await readFile(staging, 'utf8')));
      await rename(staging, dest);
      manifest.files[file] = {size, sha256: actual};
      log(`geladen und geprüft: ${file} (${(size / 1e6).toFixed(1)} MB)`);
    }
    parseDiceManifest(manifest);
    await writeFile(resolve(temp, 'manifest.json'), JSON.stringify(manifest), {flag: 'wx'});
    await rename(resolve(temp, 'manifest.json'), manifestPath);
    log(`Fertig: ${dir}`);
  } finally { await rm(temp, {recursive: true, force: true}); }
}

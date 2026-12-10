import { DIECAMERA_PATH, diceFileLimit, parseDiceManifest, type DiceModelFile, type DiceModelManifest } from '@wuerfelchronist/shared';

// Model weights and labels are origin-wide, immutable and do not contain user data.
// This cache is separate from application versions and from all account databases.
const CACHE = 'wuerfelchronist-diecamera-models-v1';
const ROOT = `/modelle/${DIECAMERA_PATH}/`;

async function bytes(response: Response, max: number): Promise<ArrayBuffer> {
  if (!response.ok || !response.body) throw new Error(`Würfelmodelle nicht verfügbar (HTTP ${response.status}).`);
  const reader = response.body.getReader(), out = new Uint8Array(max);
  let length = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read(); if (done) break;
      if (length + value.byteLength > max) throw new Error('Modellantwort ist zu groß.');
      out.set(value, length); length += value.byteLength;
    }
  } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
  return length === max ? out.buffer : out.slice(0, length).buffer;
}
const json = (data: ArrayBuffer) => JSON.parse(new TextDecoder().decode(data)) as unknown;
export const sha256 = async (data: ArrayBuffer) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (n) => n.toString(16).padStart(2, '0')).join('');

/** Validate every cache hit as well as downloaded data. Corrupt cached files are discarded.
 * Cache quota/disabled storage does not prevent an online inference. */
export async function modellDateien(opts: {fetcher?: typeof fetch; cache?: Cache | null} = {}) {
  const fetcher = opts.fetcher ?? fetch;
  const cache = opts.cache === undefined ? await globalThis.caches?.open(CACHE).catch(() => null) : opts.cache;
  async function get<T>(name: string, limit: number, validate: (data: ArrayBuffer) => T | Promise<T>): Promise<T> {
    const path = ROOT + name;
    if (cache) {
      try {
        const hit = await cache.match(path);
        if (hit) return await validate(await bytes(hit, limit));
      } catch { await cache.delete(path).catch(() => undefined); }
    }
    // Same-origin only; no external model or image requests. Cache API is optional.
    const response = await fetcher(path, {cache: 'no-store', credentials: 'same-origin'});
    const data = await bytes(response, limit);
    const result = await validate(data);
    if (cache) await cache.put(path, new Response(data)).catch(() => undefined);
    return result;
  }
  const manifest: DiceModelManifest = await get('manifest.json', 64 * 1024, (raw) => parseDiceManifest(json(raw)));
  return async (file: DiceModelFile) => get(file, Math.min(diceFileLimit(file), manifest.files[file].size), async (data) => {
    const expected = manifest.files[file];
    if (data.byteLength !== expected.size || await sha256(data) !== expected.sha256) throw new Error(`Integritätsprüfung fehlgeschlagen: ${file}`);
    return data;
  });
}

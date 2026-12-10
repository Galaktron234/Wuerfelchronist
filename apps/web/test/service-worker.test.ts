// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it } from 'vitest';

const dirs: string[] = [];
const script = fileURLToPath(new URL('../scripts/precache.mjs', import.meta.url));
const template = fileURLToPath(new URL('../public/sw.js', import.meta.url));

function build() {
  const dir = mkdtempSync(join(tmpdir(), 'wuerfelchronist-pwa-'));
  dirs.push(dir);
  mkdirSync(join(dir, 'assets'));
  mkdirSync(join(dir, 'ort'));
  writeFileSync(join(dir, 'index.html'), '<html><script src="/assets/app-hash.js"></script></html>');
  writeFileSync(join(dir, 'assets/app-hash.js'), 'window.ready = true;');
  writeFileSync(join(dir, 'assets/app-hash.css'), 'body { color: black; }');
  writeFileSync(join(dir, 'assets/font.woff2'), 'font');
  writeFileSync(join(dir, 'assets/optional-hash.wasm'), 'large optional runtime bundled by Vite');
  writeFileSync(join(dir, 'ort/optional.wasm'), 'large optional runtime');
  execFileSync(process.execPath, [script, dir, template]);
  return { dir, source: readFileSync(join(dir, 'sw.js'), 'utf8') };
}

afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

describe('vollständiger und isolierter Offline-Appcache', () => {
  it('nimmt Build-Assets auf, lässt optionale WASM-Varianten aus und ändert die Version bei neuen Inhalten', () => {
    const { dir, source } = build();
    expect(source).toContain('"/assets/app-hash.js"');
    expect(source).toContain('"/assets/app-hash.css"');
    expect(source).toContain('"/assets/font.woff2"');
    expect(source).not.toContain('"/ort/optional.wasm"');
    expect(source).not.toContain('"/assets/optional-hash.wasm"');
    writeFileSync(join(dir, 'assets/app-hash.js'), 'window.ready = 2;');
    execFileSync(process.execPath, [script, dir, template]);
    const updated = readFileSync(join(dir, 'sw.js'), 'utf8');
    expect(updated.match(/^const CACHE = .*;$/m)?.[0]).not.toBe(source.match(/^const CACHE = .*;$/m)?.[0]);
  });

  it('liefert JS bereits nach Erstinstallation offline und bewahrt fremde Modellcaches', async () => {
    const { source } = build();
    const origin = 'https://wuerfelchronist.test';
    const buckets = new Map<string, Map<string, Response>>();
    const fetched: string[] = [];
    const wasm = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]);
    let offline = false;
    const path = (request: Request | string) => new URL(typeof request === 'string' ? request : request.url, origin).pathname;
    const network = async (request: Request | string) => {
      if (offline) throw new Error('offline');
      const url = path(request);
      fetched.push(url);
      if (url.endsWith('.wasm')) return new Response(wasm, { headers: { 'Content-Type': 'application/wasm' } });
      return new Response(url.endsWith('.js') ? 'window.ready = true;' : '<html>app</html>', { headers: { 'Content-Type': url.endsWith('.js') ? 'application/javascript' : 'text/html' } });
    };
    const caches = {
      async open(name: string) {
        if (!buckets.has(name)) buckets.set(name, new Map());
        const bucket = buckets.get(name)!;
        return {
          async addAll(requests: Request[]) { for (const request of requests) bucket.set(path(request), await network(request)); },
          async match(request: Request | string) { return bucket.get(path(request))?.clone(); },
          async put(request: Request | string, response: Response) { bucket.set(path(request), response); },
        };
      },
      async keys() { return [...buckets.keys()]; },
      async delete(name: string) { return buckets.delete(name); },
    };
    type Event = { request?: Request; waitUntil(promise: Promise<unknown>): void; respondWith?(promise: Promise<Response>): void };
    const handlers = new Map<string, (event: Event) => void>();
    class WorkerRequest extends Request {
      constructor(input: RequestInfo | URL, init?: RequestInit) { super(typeof input === 'string' ? new URL(input, origin) : input, init); }
    }
    runInNewContext(source, {
      self: { location: { origin }, clients: { claim: async () => undefined }, addEventListener(type: string, handler: (event: Event) => void) { handlers.set(type, handler); } },
      caches, fetch: network, URL, Request: WorkerRequest, Response,
    });
    let ready: Promise<unknown> | undefined;
    handlers.get('install')!({ waitUntil(promise) { ready = promise; } });
    await ready;
    expect(fetched).not.toContain('/assets/optional-hash.wasm');
    buckets.set('wuerfelchronist-app-old', new Map());
    buckets.set('transformers-cache', new Map());
    handlers.get('activate')!({ waitUntil(promise) { ready = promise; } });
    await ready;
    expect(buckets.has('transformers-cache')).toBe(true);
    expect(buckets.has('wuerfelchronist-app-old')).toBe(false);
    offline = true;
    async function get(url: string) {
      let response: Promise<Response> | undefined;
      const work: Promise<unknown>[] = [];
      handlers.get('fetch')!({ request: new Request(origin + url), waitUntil(promise) { work.push(promise); }, respondWith(promise) { response = promise; } });
      const result = await response!;
      await Promise.all(work);
      return result;
    }
    const javascript = await get('/assets/app-hash.js');
    expect(javascript.headers.get('Content-Type')).toBe('application/javascript');
    expect(await javascript.text()).toContain('window.ready');
    const missing = await get('/assets/never-loaded.js');
    expect(missing.status).toBe(503);
    expect(missing.headers.get('Content-Type')).not.toContain('text/html');

    expect((await get('/assets/optional-hash.wasm')).status).toBe(503);
    offline = false;
    const downloaded = await get('/assets/optional-hash.wasm');
    expect(downloaded.headers.get('Content-Type')).toBe('application/wasm');
    expect(new Uint8Array(await downloaded.arrayBuffer())).toEqual(wasm);
    offline = true;
    const cachedWasm = await get('/assets/optional-hash.wasm');
    expect(cachedWasm.status).toBe(200);
    expect(cachedWasm.headers.get('Content-Type')).toBe('application/wasm');
    expect(new Uint8Array(await cachedWasm.arrayBuffer())).toEqual(wasm);
    expect(fetched.filter((url) => url === '/assets/optional-hash.wasm')).toHaveLength(1);
  });
});

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { openDatabase } from '../src/db/database';

describe('SPA-Navigation und fehlende Dateien', () => {
  it('liefert HTML nur für Navigation und niemals als erfolgreichen Asset-Ersatz', async () => {
    const root = mkdtempSync(join(tmpdir(), 'wuerfelchronist-static-'));
    writeFileSync(join(root, 'index.html'), '<html><body>Würfelchronist</body></html>');
    const db = openDatabase(':memory:');
    const app = buildApp({ db, webRoot: root });
    try {
      const navigation = await app.inject({ method: 'GET', url: '/abenteuer', headers: { accept: 'text/html' } });
      expect(navigation.statusCode).toBe(200);
      expect(navigation.headers['content-type']).toContain('text/html');
      for (const url of ['/assets/fehlt.js', '/ort/fehlt.wasm', '/api/fehlt', '/modelle/fehlt', '/favicon-missing.svg']) {
        const missing = await app.inject({ method: 'GET', url, headers: { accept: 'text/html' } });
        expect(missing.statusCode, url).toBe(404);
        expect(missing.headers['content-type'], url).not.toContain('text/html');
      }
      expect((await app.inject({ method: 'GET', url: '/unbekannt' })).statusCode).toBe(404);
      expect((await app.inject({ method: 'POST', url: '/abenteuer', headers: { accept: 'text/html' } })).statusCode).toBe(404);
    } finally {
      await app.close();
      db.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
});

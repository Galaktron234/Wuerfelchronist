import { resolve } from 'node:path';
import { buildApp } from './app';
import { openDatabase } from './db/database';
import { ensureRulesets } from './rules-import';

const dataDir = process.env.SLZ_DATA_DIR ?? resolve(import.meta.dirname, '../../../var');
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';

const { mkdirSync } = await import('node:fs');
mkdirSync(dataDir, { recursive: true });
const db = openDatabase(resolve(dataDir, 'sl-zentrale.db'));
ensureRulesets(db);

const app = buildApp({
  db,
  webRoot: process.env.SLZ_WEB_ROOT ?? resolve(import.meta.dirname, '../../web/dist'),
  secureCookies: process.env.NODE_ENV === 'production',
  modelleDir: resolve(dataDir, 'modelle'),
});
await app.listen({ port, host });
console.log(`SL-Zentrale läuft auf http://${host}:${port}`);

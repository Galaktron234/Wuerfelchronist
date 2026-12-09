import { resolve } from 'node:path';
import { buildApp } from './app';
import { taeglicheSicherung } from './backup';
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
  secureCookies: process.env.SLZ_SECURE_COOKIES ? process.env.SLZ_SECURE_COOKIES === '1' : process.env.NODE_ENV === 'production',
  modelleDir: resolve(dataDir, 'modelle'),
  sicherungDir: resolve(dataDir, 'sicherungen'),
  trustProxy: process.env.SLZ_TRUST_PROXY === '1',
});
if (process.env.SLZ_SICHERUNG !== 'aus') {
  const stunde = Number(process.env.SLZ_SICHERUNG_STUNDE ?? 3);
  taeglicheSicherung(db, resolve(dataDir, 'sicherungen'), Number.isInteger(stunde) && stunde >= 0 && stunde < 24 ? stunde : 3);
}
for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.once(sig, async () => {
    await app.close();
    db.close();
    process.exit(0);
  });
}
await app.listen({ port, host });
console.log(`Würfelchronist läuft auf http://${host}:${port}`);

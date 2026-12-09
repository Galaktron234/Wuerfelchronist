import { resolve } from 'node:path';
import { writeFileSync, renameSync, rmSync } from 'node:fs';
import { buildApp } from './app';
import { taeglicheSicherung } from './backup';
import { openDatabase } from './db/database';
import { ensureRulesets } from './rules-import';

const dataDir = process.env.WUERFELCHRONIST_DATA_DIR ?? resolve(import.meta.dirname, '../../../var');
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';
const readyFile = process.env.WUERFELCHRONIST_READY_FILE;
if (readyFile) rmSync(readyFile, { force: true });

const { mkdirSync } = await import('node:fs');
mkdirSync(dataDir, { recursive: true });
const db = openDatabase(resolve(dataDir, 'wuerfelchronist.db'));
ensureRulesets(db);

const app = buildApp({
  db,
  webRoot: process.env.WUERFELCHRONIST_WEB_ROOT ?? resolve(import.meta.dirname, '../../web/dist'),
  secureCookies: process.env.WUERFELCHRONIST_SECURE_COOKIES ? process.env.WUERFELCHRONIST_SECURE_COOKIES === '1' : process.env.NODE_ENV === 'production',
  modelleDir: resolve(dataDir, 'modelle'),
  sicherungDir: resolve(dataDir, 'sicherungen'),
  trustProxy: process.env.WUERFELCHRONIST_TRUST_PROXY === '1',
  allowWebSetup: process.env.WUERFELCHRONIST_WEB_SETUP !== '0',
});
if (process.env.WUERFELCHRONIST_SICHERUNG !== 'aus') {
  const stunde = Number(process.env.WUERFELCHRONIST_SICHERUNG_STUNDE ?? 3);
  taeglicheSicherung(db, resolve(dataDir, 'sicherungen'), Number.isInteger(stunde) && stunde >= 0 && stunde < 24 ? stunde : 3);
}
for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.once(sig, async () => {
    if (readyFile) rmSync(readyFile, { force: true });
    await app.close();
    db.close();
    process.exit(0);
  });
}
const address = await app.listen({ port, host });
// Erst nach erfolgreichem Bind veröffentlichen; bei PORT=0 enthält die Adresse den tatsächlichen Port.
if (readyFile) {
  const temporary = `${readyFile}.${process.pid}.tmp`;
  writeFileSync(temporary, `${process.pid}\n${address}\n`, { mode: 0o600 });
  renameSync(temporary, readyFile);
}
console.log(`Würfelchronist läuft auf ${address}`);

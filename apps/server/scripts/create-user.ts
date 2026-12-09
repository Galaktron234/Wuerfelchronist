import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createFirstUser, createUser } from '../src/auth';
import { openDatabase } from '../src/db/database';

const [username, displayName, password] = process.argv.slice(2);
if (!username || !displayName || !password) {
  console.error('Aufruf: pnpm user:create <benutzername> "<Anzeigename>" <passwort>');
  process.exit(1);
}
const dataDir = process.env.SLZ_DATA_DIR ?? resolve(import.meta.dirname, '../../../var');
mkdirSync(dataDir, { recursive: true });
const db = openDatabase(resolve(dataDir, 'sl-zentrale.db'));
try {
  const input = { username, displayName, password };
  const u = (await createFirstUser(db, input)) ?? (await createUser(db, input));
  console.log(`Konto angelegt: ${u.username}${u.isAdmin ? ' (Administrator)' : ''}`);
} finally {
  db.close();
}

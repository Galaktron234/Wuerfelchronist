import { resolve } from 'node:path';
import { createUser } from '../src/auth';
import { openDatabase } from '../src/db/database';

const [username, displayName, password] = process.argv.slice(2);
if (!username || !displayName || !password) {
  console.error('Aufruf: pnpm user:create <benutzername> "<Anzeigename>" <passwort>');
  process.exit(1);
}
const db = openDatabase(resolve(process.env.SLZ_DATA_DIR ?? resolve(import.meta.dirname, '../../../var'), 'sl-zentrale.db'));
const u = await createUser(db, { username, displayName, password });
console.log(`Konto angelegt: ${u.username}`);

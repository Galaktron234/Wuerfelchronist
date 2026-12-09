/** Spielt den mitgelieferten SRD-Snapshot (oder einen angegebenen Ordner) erneut ein. */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { openDatabase } from '../src/db/database';
import { importSrd } from '../src/rules-import';

const dataDir = process.env.WUERFELCHRONIST_DATA_DIR ?? resolve(import.meta.dirname, '../../../var');
mkdirSync(dataDir, { recursive: true });
const db = openDatabase(resolve(dataDir, 'wuerfelchronist.db'));
try {
  const count = importSrd(db, process.argv[2] ? resolve(process.argv[2]) : undefined);
  console.log(`SRD eingespielt: ${count} Einträge`);
} finally {
  db.close();
}

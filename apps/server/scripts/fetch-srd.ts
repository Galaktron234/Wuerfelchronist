/** Lädt die aktuellen SRD-Dateien (Regeln 2024) aus 5e-bits/5e-database nach data/dnd2024/srd-5.2.1. */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { dnd2024 } from '@wuerfelchronist/shared';

const base = 'https://raw.githubusercontent.com/5e-bits/5e-database/main/src/2024/en/';
const dir = resolve(import.meta.dirname, '../../../data/dnd2024/srd-5.2.1');
for (const f of dnd2024.SRD_FILES) {
  const res = await fetch(base + f.file);
  if (!res.ok) throw new Error(`${f.file}: HTTP ${res.status}`);
  const json = await res.json();
  writeFileSync(resolve(dir, f.file), JSON.stringify(json, null, 2));
  console.log(`${f.file}: ${(json as unknown[]).length} Einträge`);
}

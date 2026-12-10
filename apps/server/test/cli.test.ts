import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MODELLE, modelleLaden } from '../scripts/fetch-whisper';

const dirs: string[] = [];
const freshDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'wuerfelchronist-cli-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

describe('Verwaltungsbefehle', () => {
  it('wuerfelchronist modelle verarbeitet das Unterkommando nicht als Modellnamen', () => {
    const dataDir = freshDir();
    // Vorhandene Dateien verhindern Netzabhängigkeiten, der echte CLI-Ablauf bleibt erhalten.
    for (const [modell, files] of Object.entries(MODELLE)) for (const file of files) {
      const path = join(dataDir, 'modelle', modell, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, 'synthetic cached model');
    }
    const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/wuerfelchronist.ts', 'modelle', 'sprache'], {
      cwd: resolve(import.meta.dirname, '..'),
      env: { ...process.env, WUERFELCHRONIST_DATA_DIR: dataDir },
      encoding: 'utf8',
      timeout: 15_000,
    });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.match(/Fertig:/g)).toHaveLength(Object.keys(MODELLE).length);
  });

  it('kann ein bestimmtes Modell laden, ohne andere Modelle abzurufen', async () => {
    const calls: string[] = [];
    const modell = 'onnx-community/pyannote-segmentation-3.0';
    await modelleLaden(modell, {
      dataDir: freshDir(),
      log: () => undefined,
      fetcher: (async (input: string | URL | Request) => {
        calls.push(String(input));
        return new Response('synthetic model');
      }) as typeof fetch,
    });
    expect(calls).toHaveLength(MODELLE[modell]!.length);
    expect(calls.every((url) => url.includes(`/${modell}/`))).toBe(true);
  });

  it('der SRD-Importbefehl legt eine frische Datenbank samt Regeldaten an', () => {
    const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/import-srd.ts'], {
      cwd: resolve(import.meta.dirname, '..'),
      env: { ...process.env, WUERFELCHRONIST_DATA_DIR: join(freshDir(), 'neu') },
      encoding: 'utf8',
      timeout: 20_000,
    });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toMatch(/SRD eingespielt: [1-9]\d* Einträge/);
  });

  it('der Verwaltungsbefehl legt das erste Konto auch in einem neuen Datenordner als Admin an', () => {
    const dataDir = join(freshDir(), 'neu');
    const run = (name: string) => spawnSync(process.execPath, ['--import', 'tsx', 'scripts/wuerfelchronist.ts', 'konto', name, name], {
      cwd: resolve(import.meta.dirname, '..'), env: { ...process.env, WUERFELCHRONIST_DATA_DIR: dataDir, WUERFELCHRONIST_PASSWORT: 'synthetic-cli-password' }, encoding: 'utf8', timeout: 15_000,
    });
    const first = run('erstes-konto');
    expect(first.status, first.stderr).toBe(0);
    expect(first.stdout).toContain('(Administrator)');
    const second = run('zweites-konto');
    expect(second.status, second.stderr).toBe(0);
    expect(second.stdout).not.toContain('(Administrator)');
  });
});

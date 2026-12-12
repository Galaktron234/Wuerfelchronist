/**
 * Verwaltung auf dem Server, nativ oder im Docker-Container als Befehl `wuerfelchronist`:
 *
 *   wuerfelchronist konto <benutzername> "<Anzeigename>" [--admin]   Konto anlegen (Passwort wird abgefragt)
 *   wuerfelchronist passwort <benutzername>                         Passwort neu setzen, entsperrt das Konto
 *   wuerfelchronist konten                                          Konten auflisten
 *   wuerfelchronist sichern                                         Sicherung jetzt anlegen
 *   wuerfelchronist sicherungen                                     Sicherungen auflisten
 *   wuerfelchronist wiederherstellen <datei>                        Sicherung einspielen (nur bei gestopptem Server!)
 *   wuerfelchronist rules update [--offline] [--verbose]            Regelwerke und online das DSA5-Bestiarium aktualisieren
 *   wuerfelchronist modelle                                         Sprach- und Würfelmodelle laden
 */
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { createFirstUser, createUser, findUserByName, listUsers, setPassword } from '../src/auth';
import { sicherungAnlegen, sicherungEinspielen, sicherungenAuflisten } from '../src/backup';
import { openDatabase } from '../src/db/database';

const dataDir = process.env.WUERFELCHRONIST_DATA_DIR ?? resolve(import.meta.dirname, '../../../var');
const dbDatei = resolve(dataDir, 'wuerfelchronist.db');
const sicherungDir = resolve(dataDir, 'sicherungen');
const [befehl, ...args] = process.argv.slice(2);

function abbruch(m: string): never {
  console.error(m);
  process.exit(1);
}

/** Fragt ein Passwort ab, ohne es anzuzeigen (oder liest es aus WUERFELCHRONIST_PASSWORT für Skripte). */
async function passwortAbfragen(): Promise<string> {
  if (process.env.WUERFELCHRONIST_PASSWORT) return process.env.WUERFELCHRONIST_PASSWORT;
  if (!process.stdin.isTTY) abbruch('Kein Terminal: Passwort per WUERFELCHRONIST_PASSWORT übergeben oder in einem interaktiven Terminal aufrufen.');
  let stumm = false;
  const out = new Writable({ write: (c, _e, cb) => (stumm ? cb() : process.stdout.write(c, cb)) });
  const rl = createInterface({ input: process.stdin, output: out, terminal: true });
  const frage = async (t: string) => {
    process.stdout.write(t);
    stumm = true;
    const a = await rl.question('');
    stumm = false;
    process.stdout.write('\n');
    return a;
  };
  const p1 = await frage('Passwort (mind. 10 Zeichen): ');
  const p2 = await frage('Passwort wiederholen: ');
  rl.close();
  if (p1 !== p2) abbruch('Die Passwörter stimmen nicht überein.');
  if (p1.length < 10) abbruch('Das Passwort muss mindestens 10 Zeichen haben.');
  return p1;
}

switch (befehl) {
  case 'konto': {
    const [name, anzeige] = args.filter((a) => !a.startsWith('--'));
    if (!name || !anzeige) abbruch('Aufruf: wuerfelchronist konto <benutzername> "<Anzeigename>" [--admin]');
    mkdirSync(dataDir, { recursive: true });
    const db = openDatabase(dbDatei);
    if (findUserByName(db, name)) abbruch(`Das Konto "${name}" gibt es schon.`);
    const input = { username: name, displayName: anzeige, password: await passwortAbfragen() };
    const u = (await createFirstUser(db, input)) ?? (await createUser(db, { ...input, isAdmin: args.includes('--admin') }));
    console.log(`Konto angelegt: ${u.username}${u.isAdmin ? ' (Administrator)' : ''}`);
    break;
  }
  case 'passwort': {
    const [name] = args;
    if (!name) abbruch('Aufruf: wuerfelchronist passwort <benutzername>');
    const db = openDatabase(dbDatei);
    const u = findUserByName(db, name) ?? abbruch(`Kein Konto "${name}".`);
    await setPassword(db, u.id, await passwortAbfragen());
    console.log(`Neues Passwort gesetzt für ${u.username}; alle Sitzungen abgemeldet, Sperre aufgehoben.`);
    break;
  }
  case 'konten': {
    const db = openDatabase(dbDatei);
    for (const u of listUsers(db)) console.log(`${u.username.padEnd(20)} ${u.displayName}${u.isAdmin ? '  [Admin]' : ''}`);
    break;
  }
  case 'sichern': {
    const db = openDatabase(dbDatei);
    const s = await sicherungAnlegen(db, sicherungDir, { vonHand: true });
    console.log(`Sicherung angelegt: ${resolve(sicherungDir, s.datei)} (${(s.groesse / 1e6).toFixed(2)} MB)`);
    break;
  }
  case 'sicherungen': {
    const liste = sicherungenAuflisten(sicherungDir);
    if (liste.length === 0) console.log('Noch keine Sicherungen.');
    for (const s of liste) console.log(`${s.datei.padEnd(42)} ${(s.groesse / 1e6).toFixed(2).padStart(8)} MB  ${s.erstellt}`);
    break;
  }
  case 'wiederherstellen': {
    const [datei] = args;
    if (!datei) abbruch('Aufruf: wuerfelchronist wiederherstellen <datei>   (Liste: wuerfelchronist sicherungen)');
    const pfad = existsSync(datei) ? resolve(datei) : resolve(sicherungDir, datei);
    const alt = await sicherungEinspielen(pfad, dbDatei);
    console.log(`Eingespielt: ${pfad}`);
    if (alt) console.log(`Bisherige Datenbank aufgehoben als: ${alt}`);
    console.log('Jetzt den Server über die jeweilige Dienstverwaltung wieder starten.');
    break;
  }
  case 'rules': {
    if (args[0] !== 'update' || args.slice(1).some(flag => !['--offline', '--verbose'].includes(flag)) || new Set(args).size !== args.length) {
      abbruch('Aufruf: wuerfelchronist rules update [--offline] [--verbose]');
    }
    const { updateRules } = await import('./update-rules');
    try { await updateRules(dataDir, args.includes('--offline'), undefined, args.includes('--verbose')); }
    catch (error) {
      console.error('Regelupdate fehlgeschlagen:', error instanceof Error ? error.message : error);
      process.exitCode = 1;
    }
    break;
  }
  case 'modelle': {
    const { modelleLaden } = await import('./fetch-whisper');
    await modelleLaden(args[0]);
    break;
  }
  default:
    console.log(`Würfelchronist: Verwaltung

  wuerfelchronist konto <benutzername> "<Anzeigename>" [--admin]   Konto anlegen (das erste wird Administrator)
  wuerfelchronist passwort <benutzername>                         Passwort neu setzen, hebt eine Login-Sperre auf
  wuerfelchronist konten                                          Konten auflisten
  wuerfelchronist sichern                                         Sicherung jetzt anlegen
  wuerfelchronist sicherungen                                     Sicherungen auflisten
  wuerfelchronist wiederherstellen <datei>                        Sicherung einspielen (Server vorher stoppen!)
  wuerfelchronist rules update [--offline] [--verbose]            Regelwerke und online das DSA5-Bestiarium aktualisieren
  wuerfelchronist modelle                                         Sprach- und Würfelmodelle laden; optional: sprache | wuerfel

Daten: ${dataDir}`);
    if (befehl && befehl !== 'hilfe' && befehl !== '--help') process.exit(1);
}

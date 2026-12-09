/**
 * Verwaltung auf dem Server, im Docker-Container als Befehl `slz`:
 *
 *   slz konto <benutzername> "<Anzeigename>" [--admin]   Konto anlegen (Passwort wird abgefragt)
 *   slz passwort <benutzername>                         Passwort neu setzen, entsperrt das Konto
 *   slz konten                                          Konten auflisten
 *   slz sichern                                         Sicherung jetzt anlegen
 *   slz sicherungen                                     Sicherungen auflisten
 *   slz wiederherstellen <datei>                        Sicherung einspielen (nur bei gestopptem Server!)
 *   slz modelle                                         Sprachmodelle für die Transkription laden
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { createFirstUser, createUser, findUserByName, listUsers, setPassword } from '../src/auth';
import { sicherungAnlegen, sicherungEinspielen, sicherungenAuflisten } from '../src/backup';
import { openDatabase } from '../src/db/database';

const dataDir = process.env.SLZ_DATA_DIR ?? resolve(import.meta.dirname, '../../../var');
const dbDatei = resolve(dataDir, 'sl-zentrale.db');
const sicherungDir = resolve(dataDir, 'sicherungen');
const [befehl, ...args] = process.argv.slice(2);

function abbruch(m: string): never {
  console.error(m);
  process.exit(1);
}

/** Fragt ein Passwort ab, ohne es anzuzeigen (oder liest es aus SLZ_PASSWORT für Skripte). */
async function passwortAbfragen(): Promise<string> {
  if (process.env.SLZ_PASSWORT) return process.env.SLZ_PASSWORT;
  if (!process.stdin.isTTY) abbruch('Kein Terminal: Passwort per SLZ_PASSWORT übergeben oder mit "docker compose exec -it" aufrufen.');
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
    if (!name || !anzeige) abbruch('Aufruf: slz konto <benutzername> "<Anzeigename>" [--admin]');
    const db = openDatabase(dbDatei);
    if (findUserByName(db, name)) abbruch(`Das Konto "${name}" gibt es schon.`);
    const input = { username: name, displayName: anzeige, password: await passwortAbfragen() };
    const u = (await createFirstUser(db, input)) ?? (await createUser(db, { ...input, isAdmin: args.includes('--admin') }));
    console.log(`Konto angelegt: ${u.username}${u.isAdmin ? ' (Administrator)' : ''}`);
    break;
  }
  case 'passwort': {
    const [name] = args;
    if (!name) abbruch('Aufruf: slz passwort <benutzername>');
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
    if (!datei) abbruch('Aufruf: slz wiederherstellen <datei>   (Liste: slz sicherungen)');
    const pfad = existsSync(datei) ? resolve(datei) : resolve(sicherungDir, datei);
    const alt = await sicherungEinspielen(pfad, dbDatei);
    console.log(`Eingespielt: ${pfad}`);
    if (alt) console.log(`Bisherige Datenbank aufgehoben als: ${alt}`);
    console.log('Jetzt den Server wieder starten (docker compose up -d).');
    break;
  }
  case 'modelle': {
    const { modelleLaden } = await import('./fetch-whisper');
    await modelleLaden(args[0]);
    break;
  }
  default:
    console.log(`Würfelchronist: Verwaltung

  slz konto <benutzername> "<Anzeigename>" [--admin]   Konto anlegen (das erste wird Administrator)
  slz passwort <benutzername>                         Passwort neu setzen, hebt eine Login-Sperre auf
  slz konten                                          Konten auflisten
  slz sichern                                         Sicherung jetzt anlegen
  slz sicherungen                                     Sicherungen auflisten
  slz wiederherstellen <datei>                        Sicherung einspielen (Server vorher stoppen!)
  slz modelle                                         Sprachmodelle für die Transkription laden (ca. 110 MB)

Daten: ${dataDir}`);
    if (befehl && befehl !== 'hilfe' && befehl !== '--help') process.exit(1);
}

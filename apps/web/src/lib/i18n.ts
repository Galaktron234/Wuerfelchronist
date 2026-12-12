import { t as tRules, type Locale } from '@wuerfelchronist/shared';

const ui = {
  de: {
    'nav.uebersicht': 'Kampagnen & Abenteuer', 'nav.schliessen': 'Abenteuer schließen',
    'nav.spieltisch': 'Spieltisch', 'nav.abenteuer': 'Abenteuer', 'nav.bibliothek': 'Bibliothek', 'nav.begegnungen': 'Begegnungen',
    'nav.helden': 'Helden', 'nav.wuerfelkamera': 'Würfelkamera', 'nav.logbuch': 'Logbuch', 'nav.vorbereitung': 'Vorbereitung', 'nav.einstellungen': 'Einstellungen',
    'status.laeuft': 'Abgleich läuft', 'status.fehler': 'Abgleich fehlgeschlagen',
    'status.online': 'Online', 'status.offline': 'Offline', 'status.wartend': '{n} Änderungen warten auf Abgleich', 'status.synchron': 'Alles abgeglichen',
    'login.titel': 'Anmelden', 'login.name': 'Benutzername', 'login.passwort': 'Passwort', 'login.los': 'Anmelden',
    'login.falsch': 'Benutzername oder Passwort stimmt nicht.', 'login.gesperrt': 'Zu viele Fehlversuche. Bitte 15 Minuten warten.',
    'setup.titel': 'Einrichten', 'setup.text': 'Lege das erste Spielleiter-Konto an. Es darf weitere Konten anlegen.', 'setup.anzeigename': 'Anzeigename', 'setup.los': 'Konto anlegen',
    'bib.titel': 'Bibliothek', 'bib.suche': 'Suchen …', 'bib.alle': 'Alle', 'bib.treffer': '{n} Treffer', 'bib.werteblock': 'Werteblock einfügen',
    'bib.leer': 'Keine Einträge gefunden.', 'bib.quelle': 'Quelle', 'bib.pruefung': 'Prüfung', 'bib.geprueft': 'Geprüft', 'bib.hinweise': '{n} Hinweise', 'bib.slEntscheid': 'SL-Entscheid', 'bib.slEntscheide': '{n} SL-Entscheide', 'bib.geprueftMitEntscheid': 'Geprüft, Abweichungen per SL-Entscheid',
    'wb.text': 'Kopierter Text aus Regelwiki, Regelwerk oder SRD', 'wb.erkennen': 'Werte erkennen', 'wb.erkannt': 'Erkannte Werte', 'wb.unsicher': 'Nicht erkannt',
    'wb.speichern': 'Speichern', 'wb.entscheid': 'Mit SL-Entscheid speichern', 'wb.grund': 'Begründung für den SL-Entscheid', 'wb.gespeichert': 'Gespeichert.',
    'wb.quelleTitel': 'Quelle (Buch oder Webseite)', 'wb.seite': 'Seite', 'regel.oeffnen': 'Regel nachlesen',
    'einst.titel': 'Einstellungen', 'einst.theme': 'Aussehen', 'einst.sprache': 'Sprache', 'einst.abmelden': 'Abmelden', 'einst.kontrast': 'Kontrast geprüft: WCAG AA erfüllt', 'einst.kontrastProblem': 'Zu wenig Kontrast: {liste}',
    'system.dsa5': 'DSA5', 'system.dnd2024': 'D&D 2024', 'bald': 'Dieser Bereich folgt in einem späteren Meilenstein.',
  },
  en: {
    'nav.uebersicht': 'Campaigns & adventures', 'nav.schliessen': 'Close adventure',
    'nav.spieltisch': 'Table', 'nav.abenteuer': 'Adventures', 'nav.bibliothek': 'Library', 'nav.begegnungen': 'Encounters',
    'nav.helden': 'Heroes', 'nav.wuerfelkamera': 'Dice camera', 'nav.logbuch': 'Logbook', 'nav.vorbereitung': 'Preparation', 'nav.einstellungen': 'Settings',
    'status.laeuft': 'Syncing', 'status.fehler': 'Sync failed',
    'status.online': 'Online', 'status.offline': 'Offline', 'status.wartend': '{n} changes waiting to sync', 'status.synchron': 'Everything synced',
    'login.titel': 'Sign in', 'login.name': 'Username', 'login.passwort': 'Password', 'login.los': 'Sign in',
    'login.falsch': 'Username or password is wrong.', 'login.gesperrt': 'Too many attempts. Please wait 15 minutes.',
    'setup.titel': 'Set up', 'setup.text': 'Create the first game master account. It can create further accounts.', 'setup.anzeigename': 'Display name', 'setup.los': 'Create account',
    'bib.titel': 'Library', 'bib.suche': 'Search …', 'bib.alle': 'All', 'bib.treffer': '{n} results', 'bib.werteblock': 'Paste stat block',
    'bib.leer': 'No entries found.', 'bib.quelle': 'Source', 'bib.pruefung': 'Check', 'bib.geprueft': 'Checked', 'bib.hinweise': '{n} notes', 'bib.slEntscheid': 'GM ruling', 'bib.slEntscheide': '{n} GM rulings', 'bib.geprueftMitEntscheid': 'Checked, deviations by GM ruling',
    'wb.text': 'Text copied from wiki, rulebook or SRD', 'wb.erkennen': 'Recognize values', 'wb.erkannt': 'Recognized values', 'wb.unsicher': 'Not recognized',
    'wb.speichern': 'Save', 'wb.entscheid': 'Save with GM ruling', 'wb.grund': 'Reason for the GM ruling', 'wb.gespeichert': 'Saved.',
    'wb.quelleTitel': 'Source (book or website)', 'wb.seite': 'Page', 'regel.oeffnen': 'Read the rule',
    'einst.titel': 'Settings', 'einst.theme': 'Appearance', 'einst.sprache': 'Language', 'einst.abmelden': 'Sign out', 'einst.kontrast': 'Contrast checked: meets WCAG AA', 'einst.kontrastProblem': 'Too little contrast: {liste}',
    'system.dsa5': 'TDE5', 'system.dnd2024': 'D&D 2024', 'bald': 'This area follows in a later milestone.',
  },
} as const;

export type UiKey = keyof (typeof ui)['de'];

export function tr(locale: Locale, key: UiKey, params: Record<string, string | number> = {}): string {
  const s: string = ui[locale][key] ?? ui.de[key];
  return s.replace(/\{(\w+)\}/g, (_, p: string) => String(params[p] ?? ''));
}

export { tRules };

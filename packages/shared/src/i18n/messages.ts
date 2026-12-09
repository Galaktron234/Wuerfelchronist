/** Sprachdateien. Jede Meldung der Regel-Engine hat hier einen Eintrag in beiden Sprachen. */
export const messages = {
  de: {
    'abenteuer.szeneOhneAusgang': 'Szene „{name}“ führt noch zu keiner nächsten Szene.',
    'abenteuer.ausgangFehlt': 'Szene „{name}“ verweist auf eine Szene, die es nicht mehr gibt.',
    'abenteuer.beteiligterFehlt': 'Szene „{name}“: {wer} gibt es nicht mehr.',
    'abenteuer.begegnungSzeneFehlt': 'Begegnung „{name}“ hängt an einer gelöschten Szene.',
    'abenteuer.gegnerFehlt': 'Begegnung „{name}“: {wer} fehlt in der Bibliothek.',
    'abenteuer.gegnerOhneQuelle': '{wer} hat keine Quelle. Trage Buch und Seite oder die Webseite ein.',
    'abenteuer.probeOhneMod': 'Szene „{name}“: Probe auf {probe} hat keinen Modifikator.',
    'abenteuer.probeOhneSg': 'Szene „{name}“: Probe auf {probe} hat keinen SG.',
    'abenteuer.questOhneZiel': 'Quest „{name}“ hat noch kein Ziel.',
    'regel.wertFehlt': '{feld} fehlt. Trage den Wert aus der Quelle ein oder entscheide als SL.',
    'dnd.hgUnbekannt': 'Herausforderungsgrad {hg} ist im SRD nicht vorgesehen.',
    'dnd.epPasstNicht': '{ep} EP passen nicht zu HG {hg}; laut SRD sind es {erwartet} EP.',
    'dnd.ubPasstNicht': 'Übungsbonus +{wert} passt nicht zum HG; erwartet +{erwartet}.',
    'dnd.attributBereich': 'Attributswert {wert} liegt außerhalb von 1 bis 30.',
    'dsa5.sfUnbekannt': 'Sonderfertigkeit „{name}“ steht nicht in den Regeldaten.',
    'dsa5.zauberUnbekannt': 'Zauber „{name}“ steht nicht in den Regeldaten.',
  },
  en: {
    'abenteuer.szeneOhneAusgang': 'Scene "{name}" does not lead to another scene yet.',
    'abenteuer.ausgangFehlt': 'Scene "{name}" links to a scene that no longer exists.',
    'abenteuer.beteiligterFehlt': 'Scene "{name}": {wer} no longer exists.',
    'abenteuer.begegnungSzeneFehlt': 'Encounter "{name}" belongs to a deleted scene.',
    'abenteuer.gegnerFehlt': 'Encounter "{name}": {wer} is missing from the library.',
    'abenteuer.gegnerOhneQuelle': '{wer} has no source. Add book and page or the web page.',
    'abenteuer.probeOhneMod': 'Scene "{name}": check on {probe} has no modifier.',
    'abenteuer.probeOhneSg': 'Scene "{name}": check on {probe} has no DC.',
    'abenteuer.questOhneZiel': 'Quest "{name}" has no objective yet.',
    'regel.wertFehlt': '{feld} is missing. Enter the value from the source or make a GM ruling.',
    'dnd.hgUnbekannt': 'Challenge rating {hg} does not exist in the SRD.',
    'dnd.epPasstNicht': '{ep} XP do not match CR {hg}; the SRD gives {erwartet} XP.',
    'dnd.ubPasstNicht': 'Proficiency bonus +{wert} does not match the CR; expected +{erwartet}.',
    'dnd.attributBereich': 'Ability score {wert} is outside 1 to 30.',
    'dsa5.sfUnbekannt': 'Special ability "{name}" is not in the rules data.',
    'dsa5.zauberUnbekannt': 'Spell "{name}" is not in the rules data.',
  },
} as const;

export type Locale = keyof typeof messages;
export type MessageKey = keyof (typeof messages)['de'];

export function t(locale: Locale, key: string, params: Record<string, string | number> = {}): string {
  const table = messages[locale] as Record<string, string>;
  const template = table[key] ?? (messages.de as Record<string, string>)[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, p: string) => String(params[p] ?? `{${p}}`));
}

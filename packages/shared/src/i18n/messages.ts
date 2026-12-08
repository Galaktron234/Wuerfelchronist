/** Sprachdateien. Jede Meldung der Regel-Engine hat hier einen Eintrag in beiden Sprachen. */
export const messages = {
  de: {
    'regel.wertFehlt': '{feld} fehlt. Trage den Wert aus der Quelle ein oder entscheide als SL.',
    'dnd.hgUnbekannt': 'Herausforderungsgrad {hg} ist im SRD nicht vorgesehen.',
    'dnd.epPasstNicht': '{ep} EP passen nicht zu HG {hg}; laut SRD sind es {erwartet} EP.',
    'dnd.ubPasstNicht': 'Übungsbonus +{wert} passt nicht zum HG; erwartet +{erwartet}.',
    'dnd.attributBereich': 'Attributswert {wert} liegt außerhalb von 1 bis 30.',
    'dsa5.sfUnbekannt': 'Sonderfertigkeit „{name}“ steht nicht in den Regeldaten.',
    'dsa5.zauberUnbekannt': 'Zauber „{name}“ steht nicht in den Regeldaten.',
    'dsa5.held.eigenschaftMax': '{name} {wert} liegt über dem Maximum {max} für diesen Erfahrungsgrad.',
    'dsa5.held.eigenschaftSumme': 'Eigenschaftssumme {wert} liegt über dem Maximum {max} für diesen Erfahrungsgrad.',
    'dsa5.held.fwMax': '{name}: FW {wert} liegt über dem erlaubten Höchstwert {max}.',
    'dsa5.held.ktwMax': '{name}: KtW {wert} liegt über dem erlaubten Höchstwert {max}.',
    'dsa5.held.zauberAnzahl': '{wert} Zauber und Liturgien, erlaubt sind {max} bei der Erschaffung.',
  },
  en: {
    'regel.wertFehlt': '{feld} is missing. Enter the value from the source or make a GM ruling.',
    'dnd.hgUnbekannt': 'Challenge rating {hg} does not exist in the SRD.',
    'dnd.epPasstNicht': '{ep} XP do not match CR {hg}; the SRD gives {erwartet} XP.',
    'dnd.ubPasstNicht': 'Proficiency bonus +{wert} does not match the CR; expected +{erwartet}.',
    'dnd.attributBereich': 'Ability score {wert} is outside 1 to 30.',
    'dsa5.sfUnbekannt': 'Special ability "{name}" is not in the rules data.',
    'dsa5.zauberUnbekannt': 'Spell "{name}" is not in the rules data.',
    'dsa5.held.eigenschaftMax': '{name} {wert} is above the maximum {max} for this experience level.',
    'dsa5.held.eigenschaftSumme': 'Attribute total {wert} is above the maximum {max} for this experience level.',
    'dsa5.held.fwMax': '{name}: SR {wert} is above the allowed maximum {max}.',
    'dsa5.held.ktwMax': '{name}: CTR {wert} is above the allowed maximum {max}.',
    'dsa5.held.zauberAnzahl': '{wert} spells and chants, {max} are allowed at creation.',
  },
} as const;

export type Locale = keyof typeof messages;
export type MessageKey = keyof (typeof messages)['de'];

export function t(locale: Locale, key: string, params: Record<string, string | number> = {}): string {
  const table = messages[locale] as Record<string, string>;
  const template = table[key] ?? (messages.de as Record<string, string>)[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, p: string) => String(params[p] ?? `{${p}}`));
}

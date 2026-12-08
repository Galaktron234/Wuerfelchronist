/**
 * Regel-Engine: prüft Objekte gegen Regeln eines Systems.
 *
 * Grundsätze aus den Anforderungen:
 * - Die App erfindet keine Werte. Regeln melden nur, sie korrigieren nicht still.
 * - Jede Meldung hat eine Regel-Kennung und einen Link zur Quelle.
 * - Ein SL-Entscheid schaltet genau eine Regel für genau ein Objekt ab und bleibt sichtbar.
 */

export type Severity = 'hinweis' | 'warnung' | 'fehler';

export interface RuleIssue {
  /** Stabile Kennung der Regel, z. B. "dsa5.probe.modifikator-fehlt". */
  ruleId: string;
  severity: Severity;
  /** Schlüssel in den Sprachdateien. */
  messageKey: string;
  /** Werte für Platzhalter in der Meldung. */
  params?: Record<string, string | number>;
  /** Pfad zum betroffenen Feld, z. B. "werte.ini". */
  path?: string;
  /** Link zur Regel im Internet (Regelwiki, SRD). */
  sourceUrl?: string;
}

export interface SlRuling {
  ruleId: string;
  /** Id des Objekts, für das der Entscheid gilt. */
  targetId: string;
  /** Optional nur ein Feld des Objekts. */
  path?: string;
  reason: string;
  author: string;
  /** ISO-Datum */
  decidedAt: string;
}

export interface RuleContext<D = unknown> {
  /** Regeldaten des Systems (Talente, Zauber, ...). */
  data: D;
}

export interface Rule<T, D = unknown> {
  id: string;
  description: string;
  check(target: T, ctx: RuleContext<D>): RuleIssue[];
}

export interface CheckedIssue extends RuleIssue {
  /** Gesetzt, wenn ein SL-Entscheid diese Meldung bewusst übersteuert. */
  ruling?: SlRuling;
}

export interface CheckResult {
  issues: CheckedIssue[];
  /** Meldungen ohne SL-Entscheid. */
  open: CheckedIssue[];
  ok: boolean;
}

export function checkAll<T, D>(
  target: T,
  targetId: string,
  rules: readonly Rule<T, D>[],
  ctx: RuleContext<D>,
  rulings: readonly SlRuling[] = [],
): CheckResult {
  const issues: CheckedIssue[] = [];
  for (const rule of rules) {
    for (const issue of rule.check(target, ctx)) {
      if (issue.ruleId !== rule.id && !issue.ruleId.startsWith(rule.id + '.')) {
        throw new Error(`Regel ${rule.id} meldet fremde Kennung ${issue.ruleId}`);
      }
      const ruling = rulings.find(
        (r) =>
          r.targetId === targetId &&
          r.ruleId === issue.ruleId &&
          (r.path === undefined || r.path === issue.path),
      );
      issues.push(ruling ? { ...issue, ruling } : issue);
    }
  }
  const open = issues.filter((i) => !i.ruling);
  return { issues, open, ok: open.every((i) => i.severity === 'hinweis') };
}

import { dnd2024, DND_ABILITY_NAMES, DND_SKILLS } from '@wuerfelchronist/shared';
import { useApp } from '../lib/app-context';
import { useAutosave, useDoc } from '../lib/docs';
import { CloseIcon, ConfirmButton, LiveInput, Section, TextBlock, useT } from './ui';

type H = dnd2024.DndHeld;
export interface DndHeldDoc {
  held: H;
  importiertAm?: string;
}

const L = {
  de: {
    name: 'Name', spieler: 'Spieler', spezies: 'Spezies', hintergrund: 'Hintergrund', klassen: 'Klassen', klasse: 'Klasse', unterklasse: 'Unterklasse', stufe: 'Stufe',
    klasseHinzu: '+ Klasse', attribute: 'Attribute', kampf: 'Kampf und Bewegung', tpMax: 'TP max', rk: 'RK', iniBonus: 'Initiative (leer = GES)', bewegung: 'Bewegung (ft)',
    rettung: 'Rettungswürfe (geübt)', fertigkeiten: 'Fertigkeiten', keine: '–', geuebt: 'geübt', experte: 'Expertise', notizen: 'Notizen (Merkmale, Zauber, Ausrüstung …)',
    gespeichert: 'Automatisch gespeichert', speichert: 'Speichert …', entfernen: 'Entfernen', wirklich: 'Wirklich entfernen?', hinweise: 'Hinweise',
    zusammenfassung: 'Stufe {s} · Übungsbonus +{ub} · Initiative {ini} · Passive Wahrnehmung {pw}', quelleDdb: 'Aus D&D Beyond importiert',
  },
  en: {
    name: 'Name', spieler: 'Player', spezies: 'Species', hintergrund: 'Background', klassen: 'Classes', klasse: 'Class', unterklasse: 'Subclass', stufe: 'Level',
    klasseHinzu: '+ Class', attribute: 'Abilities', kampf: 'Combat and movement', tpMax: 'Max HP', rk: 'AC', iniBonus: 'Initiative (empty = DEX)', bewegung: 'Speed (ft)',
    rettung: 'Saving throws (proficient)', fertigkeiten: 'Skills', keine: '–', geuebt: 'proficient', experte: 'expertise', notizen: 'Notes (features, spells, equipment …)',
    gespeichert: 'Saved automatically', speichert: 'Saving …', entfernen: 'Remove', wirklich: 'Really remove?', hinweise: 'Notes',
    zusammenfassung: 'Level {s} · Proficiency +{ub} · Initiative {ini} · Passive Perception {pw}', quelleDdb: 'Imported from D&D Beyond',
  },
};

const zahl = (s: string): number | null => (s.trim() === '' || Number.isNaN(Number(s)) ? null : Math.trunc(Number(s)));
const mit = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`);

function Zahl({ label, value, min, max, onChange, leerErlaubt }: { label: string; value: number | null; min: number; max: number; onChange(v: number | null): void; leerErlaubt?: boolean }) {
  return (
    <label className="field" style={{ width: 110 }}>
      {label}
      <LiveInput type="number" min={min} max={max} value={value ?? ''} onCommit={(t) => {
        const v = zahl(t);
        if (v === null && leerErlaubt) onChange(null);
        else if (v !== null && v >= min && v <= max) onChange(v);
      }} />
    </label>
  );
}

function Text({ label, value, onChange, width = 220 }: { label: string; value: string; onChange(v: string): void; width?: number }) {
  return (
    <label className="field" style={{ width }}>
      {label}
      <LiveInput value={value} onCommit={onChange} />
    </label>
  );
}

export function DndHeldEditor({ id, onRemove }: { id: string; onRemove(): void }) {
  const l = useT(L);
  const { locale } = useApp();
  const doc = useDoc<DndHeldDoc>(id);
  const [d, change, dirty] = useAutosave(doc);
  if (!d) return null;
  const h = d.held;
  const set = (fn: (x: H) => H) => change((x) => ({ ...x, held: fn(x.held) }));
  const hinweise = dnd2024.dndHeldHinweise(h);
  const zus = l.zusammenfassung
    .replace('{s}', String(dnd2024.gesamtStufe(h)))
    .replace('{ub}', String(dnd2024.uebungsbonus(h)))
    .replace('{ini}', mit(dnd2024.initiative(h)))
    .replace('{pw}', String(dnd2024.passiveWahrnehmung(h)));

  return (
    <article className="panel held" style={{ flex: '1 1 560px', display: 'flex', flexDirection: 'column', gap: 18 }} aria-label={h.name}>
      <header className="row" style={{ alignItems: 'flex-end' }}>
        <Text label={l.name} value={h.name} onChange={(v) => v.trim() && set((x) => ({ ...x, name: v }))} width={260} />
        <Text label={l.spieler} value={h.spieler} onChange={(v) => set((x) => ({ ...x, spieler: v }))} width={180} />
        <span className="grow muted" style={{ textAlign: 'right', fontSize: 13 }}>{dirty ? l.speichert : l.gespeichert}</span>
        <ConfirmButton label={l.entfernen} confirm={l.wirklich} onConfirm={onRemove} />
      </header>
      <p className="ok" style={{ margin: 0 }} role="status">{zus}</p>
      {h.quelle === 'dndbeyond' && <p className="muted" style={{ margin: 0 }}>{l.quelleDdb}{h.dndbeyondId ? ` (#${h.dndbeyondId})` : ''}</p>}
      {hinweise.length > 0 && (
        <div className="warn" role="note">
          <strong>{l.hinweise}</strong>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{hinweise.map((x, i) => <li key={i}>{x.text[locale]}</li>)}</ul>
        </div>
      )}
      <div className="row">
        <Text label={l.spezies} value={h.spezies} onChange={(v) => set((x) => ({ ...x, spezies: v }))} />
        <Text label={l.hintergrund} value={h.hintergrund} onChange={(v) => set((x) => ({ ...x, hintergrund: v }))} />
      </div>

      <Section title={l.klassen}>
        {h.klassen.map((k, i) => (
          <div key={i} className="row" style={{ alignItems: 'flex-end' }}>
            <Text label={`${l.klasse} ${i + 1}`} value={k.name} onChange={(v) => set((x) => ({ ...x, klassen: x.klassen.map((y, j) => (j === i ? { ...y, name: v } : y)) }))} />
            <Text label={l.unterklasse} value={k.unterklasse} onChange={(v) => set((x) => ({ ...x, klassen: x.klassen.map((y, j) => (j === i ? { ...y, unterklasse: v } : y)) }))} />
            <Zahl label={`${l.stufe} ${i + 1}`} value={k.stufe} min={1} max={20} onChange={(v) => v !== null && set((x) => ({ ...x, klassen: x.klassen.map((y, j) => (j === i ? { ...y, stufe: v } : y)) }))} />
            {h.klassen.length > 1 && <button type="button" className="mini" aria-label={`${l.klasse} ${i + 1} ${l.entfernen}`} onClick={() => set((x) => ({ ...x, klassen: x.klassen.filter((_, j) => j !== i) }))}><CloseIcon /></button>}
          </div>
        ))}
        <button type="button" onClick={() => set((x) => ({ ...x, klassen: [...x.klassen, { name: '', stufe: 1, unterklasse: '' }] }))}>{l.klasseHinzu}</button>
      </Section>

      <Section title={l.attribute}>
        <div className="row">
          {dnd2024.DND_ATTRIBUTE.map((a) => (
            <div key={a} className="dnd-attribut">
              <Zahl label={DND_ABILITY_NAMES[a]![locale]} value={h.attribute[a]} min={1} max={30} onChange={(v) => v !== null && set((x) => ({ ...x, attribute: { ...x.attribute, [a]: v } }))} />
              <span className="muted">{mit(dnd2024.abilityModifier(h.attribute[a]))}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title={l.kampf}>
        <div className="row">
          <Zahl label={l.tpMax} value={h.tpMax} min={1} max={999} onChange={(v) => v !== null && set((x) => ({ ...x, tpMax: v }))} />
          <Zahl label={l.rk} value={h.rk} min={0} max={40} onChange={(v) => v !== null && set((x) => ({ ...x, rk: v }))} />
          <Zahl label={l.iniBonus} value={h.initiativeBonus} min={-10} max={30} leerErlaubt onChange={(v) => set((x) => ({ ...x, initiativeBonus: v }))} />
          <Zahl label={l.bewegung} value={h.bewegung} min={0} max={200} onChange={(v) => v !== null && set((x) => ({ ...x, bewegung: v }))} />
        </div>
      </Section>

      <Section title={l.rettung}>
        <div className="row">
          {dnd2024.DND_ATTRIBUTE.map((a) => (
            <label key={a} className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
              <input type="checkbox" style={{ minHeight: 0 }} checked={h.rettungswuerfe.includes(a)}
                onChange={(e) => set((x) => ({ ...x, rettungswuerfe: e.target.checked ? [...x.rettungswuerfe, a] : x.rettungswuerfe.filter((y) => y !== a) }))} />
              {DND_ABILITY_NAMES[a]!.kurz} {mit(dnd2024.rettungswurfBonus(h, a))}
            </label>
          ))}
        </div>
      </Section>

      <Section title={l.fertigkeiten}>
        <div className="dnd-fertigkeiten">
          {DND_SKILLS.map((s) => {
            const f = h.fertigkeiten.find((x) => x.key === s.key);
            return (
              <label key={s.key} className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                <span className="grow">{s[locale]} <span className="muted">({DND_ABILITY_NAMES[s.ability]!.kurz})</span></span>
                <select value={f?.stufe ?? ''} aria-label={s[locale]} onChange={(e) => {
                  const st = e.target.value as '' | 'geuebt' | 'experte';
                  set((x) => ({ ...x, fertigkeiten: [...x.fertigkeiten.filter((y) => y.key !== s.key), ...(st ? [{ key: s.key, stufe: st }] : [])] }));
                }}>
                  <option value="">{l.keine}</option>
                  <option value="geuebt">{l.geuebt}</option>
                  <option value="experte">{l.experte}</option>
                </select>
                <strong style={{ width: 36, textAlign: 'right' }}>{mit(dnd2024.fertigkeitsBonus(h, s.key))}</strong>
              </label>
            );
          })}
        </div>
      </Section>

      <TextBlock label={l.notizen} value={h.notizen} onChange={(v) => set((x) => ({ ...x, notizen: v }))} rows={4} />
    </article>
  );
}

import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Austausch, Quest, Sitzung, dsa5 } from '../../packages/shared/src';

/** Complete, independent export fixture; no state from another browser test. */
export function austauschVorlage(kampagnenName: string): Austausch {
  const datei = Austausch.parse(JSON.parse(readFileSync('apps/web/public/beispiele/dsa5-der-spuk-von-wolfsfurt.wuerfelchronist.json', 'utf8')));
  const kampagne = datei.docs.find((doc) => doc.type === 'kampagne')!;
  const abenteuer = datei.docs.find((doc) => doc.type === 'abenteuer')!;
  const heldId = `held:${randomUUID()}`;
  const held = dsa5.optolithHeldZuDsa5(JSON.parse(readFileSync('e2e/fixtures/optolith-held.json', 'utf8')), {});
  kampagne.data.name = kampagnenName;
  abenteuer.data.heldIds = [heldId];
  datei.docs.push(
    { id: heldId, type: 'held', system: 'dsa5', parentId: null, data: { ...held } },
    { id: `quest:${randomUUID()}`, type: 'quest', system: 'dsa5', parentId: abenteuer.id, data: Quest.parse({ titel: 'Spuren an der Mühle' }) },
    { id: `sitzung:${randomUUID()}`, type: 'sitzung', system: 'dsa5', parentId: abenteuer.id, data: Sitzung.parse({ start: '2026-12-11T18:00:00Z', ende: '2026-12-11T21:00:00Z' }) },
  );
  return datei;
}

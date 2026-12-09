import type { Logbuch, Sitzung } from '@wuerfelchronist/shared';
import type { LocalStore } from './store';

/** Transkript und Löschung ausschließlich seiner Quellstücke werden gemeinsam committed. */
export async function transkriptSpeichern(db: LocalStore, sitzungId: string, audioIds: number[], transkript: NonNullable<Logbuch['transkript']>, erwartet: Logbuch['transkript'] = null): Promise<void> {
  if (!audioIds.length) throw new Error('Keine Aufnahme zum Übernehmen vorhanden.');
  await db.transaction('rw', db.docs, db.audio, async () => {
    const doc = await db.docs.get(sitzungId);
    if (!doc || doc.deleted) throw new Error('Der Spielabend wurde inzwischen gelöscht. Die Aufnahme bleibt erhalten.');
    const teile = await db.audio.bulkGet(audioIds);
    if (teile.some((teil) => !teil || teil.sitzungId !== sitzungId)) throw new Error('Die Aufnahme wurde inzwischen geändert oder bereits umgewandelt.');
    const session = doc.data as unknown as Sitzung;
    if (JSON.stringify(session.logbuch?.transkript ?? null) !== JSON.stringify(erwartet)) {
      throw new Error('Das Transkript wurde inzwischen geändert. Die Aufnahme bleibt erhalten.');
    }
    await db.saveDoc({
      ...doc,
      data: {
        ...doc.data,
        logbuch: {
          ...(session.logbuch ?? { zusammenfassung: '', belohnungen: '', offeneFaeden: [], abgeschlossen: false }),
          transkript,
        },
      },
    });
    await db.audio.bulkDelete(audioIds);
  });
}

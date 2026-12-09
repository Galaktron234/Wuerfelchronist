import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sitzung } from '@wuerfelchronist/shared';
import { LocalStore } from '../src/lib/store';
import { transkriptSpeichern } from '../src/lib/transkript';

const databases: LocalStore[] = [];
const transcript = { sprache: 'german', modell: 'test', erstellt: '2026-12-09', segmente: [{ start: 0, ende: 1, text: 'Der erhaltene Mitschnitt.', sprecher: null }], sprecher: {} };

async function setup() {
  const db = new LocalStore(`audio-transaction-${crypto.randomUUID()}`);
  databases.push(db);
  await db.saveDoc({ id: 's', type: 'sitzung', parentId: 'a', system: 'dsa5', deleted: false, data: Sitzung.parse({ start: '2026-12-09', ende: '2026-12-09' }) });
  const id = await db.audio.add({ sitzungId: 's', aufnahmeId: 'recording', nr: 0, start: '', mime: 'audio/webm', blob: new Blob(['audio']) });
  return { db, id };
}

afterEach(async () => {
  vi.restoreAllMocks();
  for (const db of databases.splice(0)) await db.delete();
});

describe('Transkript atomar übernehmen', () => {
  it('speichert Text und löscht ausschließlich die tatsächlich umgewandelten Quellstücke', async () => {
    const { db, id } = await setup();
    const later = await db.audio.add({ sitzungId: 's', aufnahmeId: 'later', nr: 0, start: '', mime: 'audio/webm', blob: new Blob(['later']) });
    await transkriptSpeichern(db, 's', [id], transcript);
    expect((await db.docs.get('s'))?.data.logbuch).toMatchObject({ transkript: transcript });
    expect(await db.audio.get(id)).toBeUndefined();
    expect(await db.audio.get(later)).toBeDefined();
  });

  it('rollt auch den Text zurück und behält Audio bei einem fehlgeschlagenen Commit', async () => {
    const { db, id } = await setup();
    vi.spyOn(db.audio, 'bulkDelete').mockRejectedValueOnce(new Error('Speicherfehler'));
    await expect(transkriptSpeichern(db, 's', [id], transcript)).rejects.toThrow('Speicherfehler');
    expect((await db.docs.get('s'))?.data.logbuch).toMatchObject({ transkript: null });
    expect(await db.audio.get(id)).toBeDefined();
  });

  it('löscht kein Audio, wenn der Spielabend inzwischen entfernt wurde', async () => {
    const { db, id } = await setup();
    await db.docs.update('s', { deleted: true });
    await expect(transkriptSpeichern(db, 's', [id], transcript)).rejects.toThrow('gelöscht');
    expect(await db.audio.get(id)).toBeDefined();
  });

  it('überschreibt ein vorhandenes oder während der Umwandlung korrigiertes Transkript nicht still', async () => {
    const { db, id } = await setup();
    await transkriptSpeichern(db, 's', [id], transcript);
    const nextId = await db.audio.add({ sitzungId: 's', aufnahmeId: 'next', nr: 0, start: '', mime: '', blob: new Blob(['next']) });
    const replacement = { ...transcript, segmente: [{ ...transcript.segmente[0]!, text: 'Neue Aufnahme' }] };
    await expect(transkriptSpeichern(db, 's', [nextId], replacement)).rejects.toThrow('inzwischen geändert');
    expect(await db.audio.get(nextId)).toBeDefined();
    await transkriptSpeichern(db, 's', [nextId], replacement, transcript);
    expect((await db.docs.get('s'))?.data.logbuch).toMatchObject({ transkript: replacement });
  });
});

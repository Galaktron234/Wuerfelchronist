import { afterEach, expect, it } from 'vitest';
import { store } from '../src/lib/store';
import { removeDoc } from '../src/lib/docs';

afterEach(async () => {
  await store.docs.clear();
  await store.audio.clear();
  await store.conflicts.clear();
});

it('löscht den Dokumentbaum samt Audio und Konflikten, aber keine gemeinsamen Helden', async () => {
  for (const [id, parentId, type] of [
    ['kampagne:k', null, 'kampagne'], ['abenteuer:a', 'kampagne:k', 'abenteuer'],
    ['szene:z', 'abenteuer:a', 'szene'], ['sitzung:s', 'abenteuer:a', 'sitzung'],
    ['held:h', null, 'held'], ['kampagne:anderes', null, 'kampagne'],
  ] as const) {
    await store.saveDoc({ id, parentId, type, system: 'dsa5', data: {}, deleted: false });
  }
  await store.audio.add({ sitzungId: 'sitzung:s', aufnahmeId: 'a', nr: 0, start: '', mime: '', blob: new Blob(['audio']) });
  await store.audio.add({ sitzungId: 'sitzung:anderes', aufnahmeId: 'b', nr: 0, start: '', mime: '', blob: new Blob(['keep']) });
  await store.conflicts.put({ id: 'szene:z', local: (await store.docs.get('szene:z'))!, server: null, reason: 'version' });

  await removeDoc('kampagne:k');

  for (const id of ['kampagne:k', 'abenteuer:a', 'szene:z', 'sitzung:s']) expect(await store.docs.get(id)).toMatchObject({ deleted: true, dirty: 1 });
  expect(await store.docs.get('held:h')).toMatchObject({ deleted: false });
  expect(await store.docs.get('kampagne:anderes')).toMatchObject({ deleted: false });
  expect(await store.audio.where('sitzungId').equals('sitzung:s').count()).toBe(0);
  expect(await store.audio.where('sitzungId').equals('sitzung:anderes').count()).toBe(1);
  expect(await store.conflicts.count()).toBe(0);
});

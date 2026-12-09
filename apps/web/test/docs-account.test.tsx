import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { activateAccountStore } from '../src/lib/store';
import { useAutosave } from '../src/lib/docs';

it('speichert offene Editoränderungen nach Kontowechsel weiterhin im ursprünglichen Konto', async () => {
  const fetcher: typeof fetch = async () => new Response(JSON.stringify({ pull: [] }), { status: 200 });
  const alice = await activateAccountStore(`autosave-alice-${crypto.randomUUID()}`, fetcher);
  const original = await alice.saveDoc({ id: 'same-local-id', type: 'szene', system: 'dsa5', parentId: 'a', deleted: false, data: { titel: 'Alice' } });
  const { result, unmount } = renderHook(() => useAutosave({ id: original.id, doc: original, data: { titel: 'Alice' } }, 60_000));
  act(() => result.current[1]((data) => ({ ...data, titel: 'Alices Änderung' })));
  const bob = await activateAccountStore(`autosave-bob-${crypto.randomUUID()}`, fetcher);
  await bob.saveDoc({ id: 'same-local-id', type: 'szene', system: 'dsa5', parentId: 'b', deleted: false, data: { titel: 'Bob' } });
  unmount();
  await waitFor(async () => expect((await alice.docs.get(original.id))?.data.titel).toBe('Alices Änderung'));
  expect((await bob.docs.get(original.id))?.data.titel).toBe('Bob');
  await alice.delete();
  await bob.delete();
});

/// <reference lib="webworker" />
import { liesWuerfel } from './diecamera-inferenz';
import { initialisieren } from './diecamera-modelle';
import type { ModellAntwort } from './diecamera-client';
import type { Bild } from './bild';

let initial: ReturnType<typeof initialisieren> | null = null;
let busy = false;
self.onmessage = async (ev: MessageEvent<{id: number; bild: Bild}>) => {
  if (busy) return; busy = true;
  const {id, bild} = ev.data;
  const post = (value: ModellAntwort) => self.postMessage(value);
  try {
    initial ??= initialisieren();
    post({id, lesungen: await liesWuerfel(bild, await initial)});
  } catch (error) {
    // Main terminates this worker after an error, releasing sessions and model memory.
    post({id, fehler: error instanceof Error ? error.message : String(error)});
  } finally {busy = false;}
};

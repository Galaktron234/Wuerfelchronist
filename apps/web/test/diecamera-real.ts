// Dev-only page, not an application route or production entry point.
import { DiceReaderClient } from '../src/lib/wuerfel/diecamera-client';
import { dekodiereWert, dekodiereWuerfelWert, dekodiereYoloX, letterbox } from '../src/lib/wuerfel/diecamera-inferenz';
import { initialisieren } from '../src/lib/wuerfel/diecamera-modelle';
import type { Bild } from '../src/lib/wuerfel/bild';

const blank: Bild = {breite: 64, hoehe: 64, daten: new Uint8ClampedArray(64 * 64 * 4).fill(127)};
let client: DiceReaderClient | null = null;
let error = '';
async function contract() {
  const models = await initialisieren();
  try {
    const {daten, rahmen} = letterbox(blank);
    // Force all four actual sessions to run, even if a blank image has no dice.
    dekodiereYoloX(await models.shape(daten, [1,3,640,640]), models.shapes, rahmen);
    dekodiereYoloX(await models.glyph(daten, [1,3,640,640]), models.glyphs, rahmen);
    dekodiereWert(await models.value(new Float32Array(3*224**2), [1,3,224,224]), models.values, 'w20');
    dekodiereWuerfelWert(await models.whole(new Float32Array(3*224**2), [1,3,224,224]), models.wholeValues, 'w6');
    return true;
  } finally { await models.release(); }
}
async function read(base64: string) {
  const image = new Image(); image.src = `data:image/jpeg;base64,${base64}`; await image.decode();
  const canvas = document.createElement('canvas');
  // Fit within the same bounded input contract as the camera.
  const scale = Math.min(1, Math.sqrt(16_777_216 / (image.width * image.height)));
  canvas.width = Math.max(1, Math.floor(image.width * scale)); canvas.height = Math.max(1, Math.floor(image.height * scale));
  const ctx = canvas.getContext('2d')!; ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  client ??= new DiceReaderClient(() => new Worker(new URL('../src/lib/wuerfel/diecamera.worker.ts', import.meta.url), {type:'module'}), (status, reason) => {if (status === 'nicht-verfuegbar') error = reason ?? status;});
  const result = await client.lesen({breite: canvas.width, hoehe: canvas.height, daten: ctx.getImageData(0,0,canvas.width,canvas.height).data});
  if (result === null) throw new Error(error || 'Worker returned no result');
  return result;
}
export const smoke = {contract, read, stop: () => {client?.close(); client=null; error='';}};
declare global { interface Window { diceSmoke: typeof smoke } }
Object.assign(window, {diceSmoke: smoke});

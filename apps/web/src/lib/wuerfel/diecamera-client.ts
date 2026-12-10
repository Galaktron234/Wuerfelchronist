import type { Bild } from './bild';
import type { ModellLesung } from './diecamera-inferenz';

export type ModellStatus = 'wartet' | 'laedt' | 'liest' | 'bereit' | 'nicht-verfuegbar';
export type ModellAntwort = { id: number; lesungen: ModellLesung[] } | { id: number; fehler: string };
export interface ModellWorker {
  onmessage: ((ev: MessageEvent<ModellAntwort>) => void) | null;
  onerror: ((ev: ErrorEvent) => void) | null;
  onmessageerror: ((ev: MessageEvent) => void) | null;
  postMessage(message: {id: number; bild: Bild}, transfer: Transferable[]): void;
  terminate(): void;
}

/** One worker and at most one frame in flight per active camera. Stop resolves the
 * pending request and kills the worker, including a stalled download or inference. */
export class DiceReaderClient {
  private worker: ModellWorker | null = null;
  private pending: {id: number; resolve: (value: ModellLesung[] | null) => void; timer: ReturnType<typeof setTimeout>} | null = null;
  private serial = 0;
  private closed = false;
  private ready = false;
  constructor(private create: () => ModellWorker, private status: (s: ModellStatus, error?: string) => void, private timeout = 240_000) {}
  private finish(value: ModellLesung[] | null) {
    const p = this.pending; this.pending = null;
    if (p) {clearTimeout(p.timer); p.resolve(value);}
  }
  private fail(error: string) {
    if (this.closed) return;
    this.close(); this.status('nicht-verfuegbar', error);
  }
  close() {
    this.closed = true;
    if (this.worker) {
      this.worker.onmessage = this.worker.onerror = this.worker.onmessageerror = null;
      this.worker.terminate(); this.worker = null;
    }
    this.finish(null);
  }
  lesen(bild: Bild): Promise<ModellLesung[] | null> {
    if (this.closed || this.pending) return Promise.resolve(null);
    try {
      if (!this.worker) {
        this.worker = this.create();
        const worker = this.worker;
        worker.onmessage = ({data}) => {
          if (this.closed || this.worker !== worker || !this.pending || data.id !== this.pending.id) return;
          if ('fehler' in data) { this.fail(data.fehler); return; }
          this.ready = true; this.finish(data.lesungen); this.status('bereit');
        };
        worker.onerror = (error) => { if (this.worker === worker) this.fail(error.message || 'Modell-Worker fehlgeschlagen.'); };
        worker.onmessageerror = () => { if (this.worker === worker) this.fail('Ungültige Modell-Worker-Antwort.'); };
      }
      return new Promise((resolve) => {
        const id = ++this.serial;
        const timer = setTimeout(() => this.fail('Zeitlimit der Würfelerkennung erreicht.'), this.ready ? Math.min(this.timeout, 45_000) : this.timeout);
        this.pending = {id, resolve, timer};
        try {
          this.status(this.ready ? 'liest' : 'laedt');
          // A synchronous subscriber may stop the camera while observing the new status.
          if (!this.closed && this.pending?.id === id) this.worker!.postMessage({id, bild}, [bild.daten.buffer as ArrayBuffer]);
        }
        catch (error) { this.fail(String(error)); }
      });
    } catch (error) { this.fail(String(error)); return Promise.resolve(null); }
  }
}

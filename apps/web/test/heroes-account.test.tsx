import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dnd2024 } from '@slz/shared';
import { AppContext, type AppState } from '../src/lib/app-context';
import { activateAccountStore, type LocalStore } from '../src/lib/store';
import { HeroesView } from '../src/views/Heroes';

const opened: LocalStore[] = [];
const ownership: typeof fetch = async () => new Response(JSON.stringify({ pull: [] }));
const account = async () => { const s = await activateAccountStore(crypto.randomUUID(), ownership); opened.push(s); return s; };
const renderHeroes = () => render(<AppContext.Provider value={{ locale: 'de', online: true } as AppState}><HeroesView /></AppContext.Provider>);
afterEach(async () => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); for (const s of opened.splice(0)) await s.delete(); });

describe('Laufende Heldenimporte beim Kontowechsel', () => {
  it('speichert eine verspätete D&D-Beyond-Antwort nur im ursprünglichen Konto', async () => {
    const a = await account();
    let reply!: (r: Response) => void;
    const fetcher = vi.fn((_url: string, init?: RequestInit) => {
      expect(new Headers(init?.headers).get('x-slz-account')).toBe(a.accountId);
      return new Promise<Response>((resolve) => { reply = resolve; });
    });
    vi.stubGlobal('fetch', fetcher);
    const view = renderHeroes();
    fireEvent.change(view.getByLabelText('D&D-Beyond-Link (Charakter auf „Public“)'), { target: { value: '12345' } });
    fireEvent.click(view.getByRole('button', { name: 'Aus D&D Beyond holen' }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    view.unmount();
    const b = await account();
    await act(async () => { reply(new Response(JSON.stringify({ held: { ...dnd2024.neuerDndHeld('Privat A'), dndbeyondId: '12345' }, pruefen: [] }))); });
    await waitFor(async () => expect(await a.docs.where('type').equals('held').count()).toBe(1));
    expect(await b.docs.count()).toBe(0);
    expect(((await a.docs.toArray())[0]?.data.held as { name: string }).name).toBe('Privat A');
  });

  it('bindet auch eine erst nach dem Kontowechsel gelesene Optolith-Datei an das alte Konto', async () => {
    const a = await account();
    let finishRead!: (value: string) => void;
    const text = vi.fn(() => new Promise<string>((resolve) => { finishRead = resolve; }));
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(new Headers(init?.headers).get('x-slz-account')).toBe(a.accountId);
      return new Response(JSON.stringify({ held: { name: 'Optolith A', optolithId: 'source-a' } }));
    });
    vi.stubGlobal('fetch', fetcher);
    const view = renderHeroes();
    fireEvent.change(view.getByLabelText('Aus Optolith importieren'), { target: { files: [{ name: 'held.json', text }] } });
    expect(text).toHaveBeenCalledOnce();
    view.unmount();
    const b = await account();
    await act(async () => { finishRead('{"id":"source-a","name":"Optolith A"}'); });
    await waitFor(async () => expect(await a.docs.where('type').equals('held').count()).toBe(1));
    expect(fetcher).toHaveBeenCalledOnce();
    expect(await b.docs.count()).toBe(0);
  });
});

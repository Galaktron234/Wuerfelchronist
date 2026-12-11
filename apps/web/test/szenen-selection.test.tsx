import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Dexie from 'dexie';
import { Abenteuer, Szene } from '@wuerfelchronist/shared';
import { AppContext, type AppState } from '../src/lib/app-context';
import { activateAccountStore, type LocalStore } from '../src/lib/store';
import { flushAutosaves } from '../src/lib/autosave';
import { AbenteuerView } from '../src/views/Abenteuer';

let db: LocalStore;
async function setup(context: Partial<AppState> = {}) {
  db = await activateAccountStore(`szenen-selection-${crypto.randomUUID()}`);
  await db.saveDoc({id:'abenteuer:a', type:'abenteuer', parentId:null, system:'dsa5', deleted:false, data:Abenteuer.parse({name:'Am Fluss',system:'dsa5'})});
  await db.saveDoc({id:'szene:1', type:'szene', parentId:'abenteuer:a', system:'dsa5', deleted:false, data:Szene.parse({titel:'Das Lager',nr:1})});
  return render(<AppContext.Provider value={{user:{id:db.accountId!},locale:'de',online:false,abenteuerId:'abenteuer:a',...context} as AppState}><AbenteuerView /></AppContext.Provider>);
}
afterEach(async () => {
  cleanup(); vi.restoreAllMocks();
  if(db) {await flushAutosaves(db); await db.delete();}
  sessionStorage.clear();
});

it('sperrt den alten Szeneneditor vor verzögertem Anlegen und erhält Entwurf, Reihenfolge und automatischen Ausgang', async () => {
  const view=await setup();
  await view.findByDisplayValue('Das Lager');
  fireEvent.change(view.getByLabelText('Geheim · nur SL'),{target:{value:'Der Bote lügt.'}});
  const save=db.saveDoc.bind(db);
  let release!: () => void;
  const gate=new Promise<void>((resolve)=>{release=resolve;});
  const writes: Promise<unknown>[]=[];
  const spy=vi.spyOn(db,'saveDoc').mockImplementation((doc)=>{
    if(doc.type!=='szene'||doc.id==='szene:1')return save(doc);
    const writing=Dexie.waitFor(gate).then(()=>save(doc));writes.push(writing);return writing;
  });
  try {
    const add=view.getByRole('button',{name:'+ Szene anlegen'});
    fireEvent.click(add);
    expect(view.queryByLabelText('Titel')).toBeNull();
    expect(add.hasAttribute('disabled')).toBe(true);
    fireEvent.click(add);
    await waitFor(()=>expect(spy.mock.calls.filter(([d])=>d.type==='szene'&&d.id!=='szene:1')).toHaveLength(1));
    await act(async()=>{release();await Promise.all(writes);});
    await view.findByDisplayValue('Neue Szene');
    fireEvent.change(view.getByLabelText('Titel'),{target:{value:'Rotfurt'}});
    fireEvent.click(view.getByLabelText('Letzte Szene (braucht keinen Ausgang)'));
    await act(async()=>{await flushAutosaves(db);});
    const scenes=await db.docs.where('type').equals('szene').sortBy('data.nr');
    expect(scenes).toHaveLength(2);
    expect(scenes[0]!.data).toMatchObject({titel:'Das Lager',nr:1,geheim:'Der Bote lügt.',ende:false,ausgaenge:[scenes[1]!.id]});
    expect(scenes[1]!.data).toMatchObject({titel:'Rotfurt',nr:2,ende:true});
    const nav=within(view.getByRole('navigation',{name:'Szenen'}));
    await nav.findByRole('button',{name:'1 · Das Lager'});
    await nav.findByRole('button',{name:'2 · Rotfurt'});
  } finally {await act(async()=>{release();await Promise.allSettled(writes);});}
});

it('zeigt fehlgeschlagenes Anlegen und stellt den bisherigen Szenenentwurf für einen erneuten Versuch wieder her', async () => {
  const view=await setup();
  await view.findByDisplayValue('Das Lager');
  fireEvent.change(view.getByLabelText('Geheim · nur SL'),{target:{value:'Behalten'}});
  const save=db.saveDoc.bind(db);
  vi.spyOn(db,'saveDoc').mockImplementation((doc)=>doc.type==='szene'&&doc.id!=='szene:1'?Promise.reject(new Error('quota')):save(doc));
  fireEvent.click(view.getByRole('button',{name:'+ Szene anlegen'}));
  await view.findByRole('alert');
  await view.findByDisplayValue('Das Lager');
  expect((view.getByLabelText('Geheim · nur SL') as HTMLTextAreaElement).value).toBe('Behalten');
  expect(view.getByRole('button',{name:'+ Szene anlegen'}).hasAttribute('disabled')).toBe(false);
  await act(async()=>{await flushAutosaves(db);});
  expect(await db.docs.where('type').equals('szene').count()).toBe(1);
  vi.restoreAllMocks();
  fireEvent.click(view.getByRole('button',{name:'+ Szene anlegen'}));
  await view.findByDisplayValue('Neue Szene');
  await waitFor(()=>expect(view.queryByRole('alert')).toBeNull());
});

it('rollt eine neue Szene zurück, wenn ihr automatischer Ausgang nicht gespeichert werden kann', async () => {
  const view=await setup();
  await view.findByDisplayValue('Das Lager');
  vi.spyOn(db,'updateDoc').mockRejectedValueOnce(new Error('quota'));
  fireEvent.click(view.getByRole('button',{name:'+ Szene anlegen'}));
  await view.findByRole('alert');
  await view.findByDisplayValue('Das Lager');
  expect(await db.docs.where('type').equals('szene').count()).toBe(1);
  expect((await db.docs.get('szene:1'))?.data.ausgaenge).toEqual([]);
});

it('verknüpft keine neue Szene, wenn die bisherige Szene gerade als letzte Szene markiert wurde', async () => {
  const view=await setup();
  await view.findByDisplayValue('Das Lager');
  fireEvent.click(view.getByLabelText('Letzte Szene (braucht keinen Ausgang)'));
  fireEvent.click(view.getByRole('button',{name:'+ Szene anlegen'}));
  await view.findByDisplayValue('Neue Szene');
  await act(async()=>{await flushAutosaves(db);});
  expect(await db.docs.where('type').equals('szene').count()).toBe(2);
  expect((await db.docs.get('szene:1'))?.data).toMatchObject({ende:true,ausgaenge:[]});
});

it('beendet eine laufende Neuanlage im ursprünglichen Konto ohne Navigation nach dem Unmount', async () => {
  const setView=vi.fn();
  const view=await setup({view:{tab:'szenen',item:'szene:1'},setView});
  await view.findByDisplayValue('Das Lager');
  const save=db.saveDoc.bind(db);
  let release!: () => void;
  const gate=new Promise<void>((resolve)=>{release=resolve;});
  const writes: Promise<unknown>[]=[];
  vi.spyOn(db,'saveDoc').mockImplementation((doc)=>{
    if(doc.type!=='szene'||doc.id==='szene:1')return save(doc);
    const writing=Dexie.waitFor(gate).then(()=>save(doc));writes.push(writing);return writing;
  });
  let other: LocalStore | undefined;
  try {
    fireEvent.click(view.getByRole('button',{name:'+ Szene anlegen'}));
    await waitFor(()=>expect(writes).toHaveLength(1));
    view.unmount();
    other=await activateAccountStore(`szenen-other-${crypto.randomUUID()}`);
    await act(async()=>{release();await Promise.all(writes);});
    await waitFor(async()=>expect(await db.docs.where('type').equals('szene').count()).toBe(2));
    expect(await other.docs.count()).toBe(0);
    expect(setView).not.toHaveBeenCalled();
  } finally {
    await act(async()=>{release();await Promise.allSettled(writes);});
    await other?.delete();
  }
});

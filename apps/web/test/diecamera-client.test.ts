// @vitest-environment node
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { DiceReaderClient, type ModellAntwort, type ModellWorker, type ModellStatus } from '../src/lib/wuerfel/diecamera-client';
import type { Bild } from '../src/lib/wuerfel/bild';
import type { ModellLesung } from '../src/lib/wuerfel/diecamera-inferenz';

const frame = () => ({breite:1,hoehe:1,daten:new Uint8ClampedArray([1,2,3,255])});
const value = (wert:number): ModellLesung[] => [{rahmen:{x:0,y:0,b:1,h:1},art:'w6',wert,guete:.9}];
class FakeWorker implements ModellWorker {
  onmessage: ModellWorker['onmessage']=null; onerror: ModellWorker['onerror']=null; onmessageerror: ModellWorker['onmessageerror']=null;
  messages:{id:number;bild:Bild}[]=[]; terminated=0;
  postMessage(m:{id:number;bild:Bild},transfer:Transferable[]) {assert.equal(transfer.length,1);assert.equal(transfer[0],m.bild.daten.buffer);this.messages.push(m);}
  terminate(){this.terminated++;}
  send(data:ModellAntwort){this.onmessage?.({data} as MessageEvent<ModellAntwort>);}
}
function setup(timeout=1000){const worker=new FakeWorker(), status:ModellStatus[]=[];return {worker,status,client:new DiceReaderClient(()=>worker,s=>status.push(s),timeout)};}
test('one active inference; reuse worker for subsequent rolls and ignore a duplicate reply',async()=>{
  const {client,worker,status}=setup();
  const a=client.lesen(frame()); assert.equal(await client.lesen(frame()),null); assert.equal(worker.messages.length,1);
  worker.send({id:1,lesungen:value(2)});assert.deepEqual(await a,value(2));
  const b=client.lesen(frame()); worker.send({id:1,lesungen:value(2)});worker.send({id:2,lesungen:value(6)});assert.deepEqual(await b,value(6));
  assert.deepEqual(status,['laedt','bereit','liest','bereit']);client.close();assert.equal(worker.terminated,1);
});
test('two users/devices and two requests with identical ids cannot cross',async()=>{
  const a=setup(),b=setup();const pa=a.client.lesen(frame()),pb=b.client.lesen(frame());
  b.worker.send({id:1,lesungen:value(4)});a.worker.send({id:1,lesungen:value(1)});
  assert.deepEqual(await Promise.all([pa,pb]),[value(1),value(4)]);a.client.close();b.client.close();
});
test('stop while loading ignores late replies even when a new client has the same request id',async()=>{
  const a=setup(), pending=a.client.lesen(frame()), late=a.worker.onmessage!;
  a.client.close();assert.equal(await pending,null);assert.equal(a.worker.terminated,1);
  const b=setup(), next=b.client.lesen(frame());late({data:{id:1,lesungen:value(1)}} as MessageEvent<ModellAntwort>);b.worker.send({id:1,lesungen:value(5)});
  assert.deepEqual(await next,value(5));assert.deepEqual(a.status,['laedt']);b.client.close();
});
test('missing browser worker, model error, timeout and message failure all fall back',async()=>{
  const statuses:ModellStatus[]=[];const unsupported=new DiceReaderClient(()=>{throw Error('Worker unavailable');},s=>statuses.push(s));
  assert.equal(await unsupported.lesen(frame()),null);assert.deepEqual(statuses,['nicht-verfuegbar']);
  for(const kind of ['model','message','timeout','post'] as const){
    const {client,worker,status}=setup(15);
    if(kind==='post') worker.postMessage=()=>{throw Error('DataCloneError');};
    const result=client.lesen(frame());
    if(kind==='model') worker.send({id:1,fehler:'missing model'});
    if(kind==='message') worker.onmessageerror?.({} as MessageEvent);
    assert.equal(await result,null);assert.equal(worker.terminated,1);assert.equal(status.at(-1),'nicht-verfuegbar');assert.equal(await client.lesen(frame()),null);
  }
});

test('synchronous camera stop from a status subscriber settles the promise and never posts an image',async()=>{
  const worker=new FakeWorker();
  const client=new DiceReaderClient(()=>worker,s=>{if(s==='laedt')client.close();});
  assert.equal(await client.lesen(frame()),null);
  assert.equal(worker.messages.length,0); assert.equal(worker.terminated,1);
});

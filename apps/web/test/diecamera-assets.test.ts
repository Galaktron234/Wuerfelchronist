// @vitest-environment node
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { DIECAMERA_FILES, DIECAMERA_PATH, DIECAMERA_REVISION, parseDiceClasses, parseDiceManifest } from '@wuerfelchronist/shared';
import { modellDateien, sha256 } from '../src/lib/wuerfel/diecamera-assets';

const root=`/modelle/${DIECAMERA_PATH}/`;
async function fixture(){
  const blob=new TextEncoder().encode('test model bytes').buffer;
  const manifest={format:1,revision:DIECAMERA_REVISION+'a'.repeat(40-DIECAMERA_REVISION.length),files:Object.fromEntries(await Promise.all(DIECAMERA_FILES.map(async f=>[f,{sha256:await sha256(blob),size:blob.byteLength}])))};
  const disk=new Map<string,Response>();const urls:string[]=[];let requests=0;
  const cache={match:async(p:string)=>disk.get(p)?.clone(),put:async(p:string,r:Response)=>{disk.set(p,r.clone());},delete:async(p:string)=>disk.delete(p)} as unknown as Cache;
  const fetcher=(async(url:string)=>{requests++;urls.push(url);assert.ok(url.startsWith(root));return url.endsWith('manifest.json')?Response.json(manifest):new Response(blob);}) as typeof fetch;
  return {blob,manifest,disk,cache,fetcher,urls,requests:()=>requests};
}
test('reject malformed manifest, invalid class list, unpinned revision and oversized files',async()=>{
  const f=await fixture();assert.deepEqual(parseDiceManifest(f.manifest),f.manifest);assert.deepEqual(parseDiceClasses({classes:['d4','d20']}),['d4','d20']);
  for(const m of [{...f.manifest,revision:'b'.repeat(40)},{...f.manifest,files:{}},{...f.manifest,files:{...f.manifest.files,'dice-shape.onnx':{size:1e12,sha256:'a'.repeat(64)}}}])assert.throws(()=>parseDiceManifest(m));
  assert.throws(()=>parseDiceClasses({classes:['d6','d6']}));
});
test('two independent readers share only verified weights and can read them offline',async()=>{
  const f=await fixture(), get=await modellDateien(f);await Promise.all(DIECAMERA_FILES.map(get));assert.equal(f.requests(),DIECAMERA_FILES.length+1);
  const offline=async()=>{throw Error('offline');};const other=await modellDateien({cache:f.cache,fetcher:offline});
  for(const name of DIECAMERA_FILES)assert.deepEqual(await other(name),f.blob);
  assert.ok([...f.disk.keys()].every(k=>k.startsWith(root)));
});
test('bad cache entry is repaired; offline partial or poisoned data is rejected',async()=>{
  const f=await fixture(), get=await modellDateien(f);await get('dice-shape.onnx');
  f.disk.set(root+'dice-shape.onnx',new Response('wrong'));
  assert.deepEqual(await get('dice-shape.onnx'),f.blob);assert.equal(f.requests(),3);
  const offline=await modellDateien({cache:f.cache,fetcher:async()=>{throw Error('offline');}});
  await assert.rejects(offline('dice-value.onnx'));
  f.disk.set(root+'dice-shape.onnx',new Response('wrong'));
  await assert.rejects(offline('dice-shape.onnx'));assert.ok(!f.disk.has(root+'dice-shape.onnx'));
});
test('quota failure does not block online operation; missing/oversized/wrong bytes do',async()=>{
  const f=await fixture();const cache={match:async()=>undefined,put:async()=>{throw Error('quota');}} as unknown as Cache;
  assert.deepEqual(await (await modellDateien({cache,fetcher:f.fetcher}))('dice-shape.onnx'),f.blob);
  for(const response of [()=>new Response('x'.repeat(200)),()=>new Response('wrong bytes'),()=>new Response('not found',{status:404})]){
    const fetcher=(async(url:string)=>url.endsWith('manifest.json')?Response.json(f.manifest):response()) as typeof fetch;
    const get=await modellDateien({cache:null,fetcher});await assert.rejects(get('dice-shape.onnx'));
  }
});

test('parallel first loads in separate readers cannot put user data or unverified bytes in the common cache',async()=>{
  const f=await fixture();
  const [a,b]=await Promise.all([modellDateien(f),modellDateien(f)]);
  await Promise.all([a('dice-value.onnx'),b('dice-value.onnx')]);
  assert.equal(f.disk.size,2);
  const cached=f.disk.get(root+'dice-value.onnx')!;
  assert.deepEqual(await cached.arrayBuffer(),f.blob);
});

test('upgrading a six-file browser cache downloads only the manifest and missing classifier, then works offline',async()=>{
  const f=await fixture();
  const legacyFiles=['dice-shape.onnx','dice-shape.classes.json','dice-value-glyph.onnx','dice-value-glyph.classes.json','dice-value.onnx','dice-value.classes.json'] as const;
  const legacy={...f.manifest,files:Object.fromEntries(legacyFiles.map(name=>[name,f.manifest.files[name]]))};
  assert.throws(()=>parseDiceManifest(legacy));
  f.disk.set(root+'manifest.json',Response.json(legacy));
  for(const name of legacyFiles)f.disk.set(root+name,new Response(f.blob));
  const get=await modellDateien(f);
  for(const name of DIECAMERA_FILES)assert.deepEqual(await get(name),f.blob);
  assert.deepEqual(f.urls,[root+'manifest.json',root+'dice-value-cls.onnx',root+'dice-value-cls.classes.json']);
  const offline=await modellDateien({cache:f.cache,fetcher:async()=>{throw Error('offline');}});
  for(const name of DIECAMERA_FILES)assert.deepEqual(await offline(name),f.blob);
});

test('old server or offline state rejects an incomplete upgrade without discarding existing weights',async()=>{
  for(const online of [true,false]){
    const f=await fixture();
    const legacy={...f.manifest,files:Object.fromEntries(Object.entries(f.manifest.files).filter(([name])=>!name.startsWith('dice-value-cls.')))};
    f.disk.set(root+'manifest.json',Response.json(legacy));
    f.disk.set(root+'dice-shape.onnx',new Response(f.blob));
    const fetcher=async()=>{if(!online)throw Error('offline');return Response.json(legacy);};
    await assert.rejects(modellDateien({cache:f.cache,fetcher}));
    assert.ok(!f.disk.has(root+'manifest.json'));
    assert.deepEqual(await f.disk.get(root+'dice-shape.onnx')!.arrayBuffer(),f.blob);
  }
});

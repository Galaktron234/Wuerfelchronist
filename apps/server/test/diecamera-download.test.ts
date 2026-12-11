import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DIECAMERA_FILES, DIECAMERA_PATH, DIECAMERA_REVISION, parseDiceManifest } from '@wuerfelchronist/shared';
import { wuerfelmodelleLaden } from '../scripts/fetch-dice';

const rev=DIECAMERA_REVISION+'a'.repeat(40-DIECAMERA_REVISION.length);
const hash=(buf:Buffer)=>createHash('sha256').update(buf).digest('hex');
const files=Object.fromEntries(DIECAMERA_FILES.map(f=>[f,Buffer.from(f.endsWith('.json')?JSON.stringify({classes:['d6','d20']}):`synthetic-${f}`)]));
const metadata={sha:rev,siblings:DIECAMERA_FILES.map(f=>({rfilename:f,size:files[f]!.length,...(f.endsWith('.onnx')?{lfs:{sha256:hash(files[f]!)}}:{blobId:createHash('sha1').update(`blob ${files[f]!.length}\0`).update(files[f]!).digest('hex')})}))};
function fetcher(opts:{bad?:string;missingHash?:boolean;missingBlob?:boolean;wrongRevision?:boolean;calls?:string[];beforeDownload?:(name:string)=>Promise<void>}={}){
  return (async (input:string|URL|Request)=>{
    const url=String(input);
    if(url.includes('/api/models/')){opts.calls?.push('metadata');assert.ok(url.includes(`/revision/${DIECAMERA_REVISION}?`));return Response.json({...metadata,sha:opts.wrongRevision?'b'.repeat(40):rev,siblings:metadata.siblings.map(s=>({...s,...(opts.missingHash?{lfs:undefined}:{}),...(opts.missingBlob?{blobId:undefined}:{})}))});}
    assert.ok(url.includes(`/resolve/${rev}/`));assert.ok(!url.includes('/resolve/main/'));
    const name=url.split('/').at(-1)!;assert.ok(files[name]);
    opts.calls?.push(name);await opts.beforeDownload?.(name);
    return new Response(opts.bad===name?'tampered':new Uint8Array(files[name]!));
  }) as typeof fetch;
}
async function usingDir(fn:(dir:string,path:string)=>Promise<void>){const dir=await mkdtemp(join(tmpdir(),'dice-model-test-'));try{await fn(dir,join(dir,'modelle',DIECAMERA_PATH));}finally{await rm(dir,{recursive:true,force:true});}}
const quiet=()=>{};
const legacyFiles=['dice-shape.onnx','dice-shape.classes.json','dice-value-glyph.onnx','dice-value-glyph.classes.json','dice-value.onnx','dice-value.classes.json'] as const;
async function installLegacy(path:string){
  await mkdir(path,{recursive:true});
  for(const name of legacyFiles)await writeFile(join(path,name),files[name]!);
  const raw=JSON.stringify({format:1,revision:rev,files:Object.fromEntries(legacyFiles.map(name=>[name,{size:files[name]!.length,sha256:hash(files[name]!)}]))});
  await writeFile(join(path,'manifest.json'),raw);
  return raw;
}
test('verified files, fixed revision, repeated offline installation without network',async()=>usingDir(async(dir,path)=>{
  await wuerfelmodelleLaden(dir,fetcher(),quiet);
  const manifest=parseDiceManifest(JSON.parse(await readFile(join(path,'manifest.json'),'utf8')));
  for(const name of DIECAMERA_FILES){assert.equal(manifest.files[name].sha256,hash(files[name]!));assert.deepEqual(await readFile(join(path,name)),files[name]);}
  await wuerfelmodelleLaden(dir,async()=>{throw Error('network must not be used');},quiet);
}));
test('bad revision, absent hash and interrupted/corrupt download never publish a manifest',async()=>{
  for(const opts of [{wrongRevision:true},{missingHash:true},{missingBlob:true},{bad:'dice-value.onnx'},{bad:'dice-shape.classes.json'},{bad:'dice-value-cls.onnx'},{bad:'dice-value-cls.classes.json'}]) await usingDir(async(dir,path)=>{
    await assert.rejects(wuerfelmodelleLaden(dir,fetcher(opts),quiet));
    await assert.rejects(readFile(join(path,'manifest.json')));assert.ok((await readdir(path)).every(n=>!n.startsWith('.download-')));
  });
});
test('simultaneous installs publish only identical complete bytes; a corrupted file is repaired',async()=>usingDir(async(dir,path)=>{
  await Promise.all([wuerfelmodelleLaden(dir,fetcher(),quiet),wuerfelmodelleLaden(dir,fetcher(),quiet)]);
  await writeFile(join(path,'dice-shape.onnx'),'corrupted');await wuerfelmodelleLaden(dir,fetcher(),quiet);
  assert.deepEqual(await readFile(join(path,'dice-shape.onnx')),files['dice-shape.onnx']);
  assert.equal((await readdir(path)).length,DIECAMERA_FILES.length+1);
}));

test('upgrading a six-file installation reuses verified files and publishes the manifest only when complete',async()=>usingDir(async(dir,path)=>{
  const old=await installLegacy(path),calls:string[]=[];
  let release!:()=>void,started!:()=>void;
  const held=new Promise<void>(resolve=>{release=resolve;});
  const ready=new Promise<void>(resolve=>{started=resolve;});
  const install=wuerfelmodelleLaden(dir,fetcher({calls,beforeDownload:async name=>{
    if(name==='dice-value-cls.classes.json'){started();await held;}
  }}),quiet);
  try{
    await ready;
    assert.equal(await readFile(join(path,'manifest.json'),'utf8'),old);
    for(const name of legacyFiles)assert.deepEqual(await readFile(join(path,name)),files[name]);
  }finally{release();await install;}
  assert.deepEqual(calls,['metadata','dice-value-cls.onnx','dice-value-cls.classes.json']);
  const manifest=parseDiceManifest(JSON.parse(await readFile(join(path,'manifest.json'),'utf8')));
  assert.equal(Object.keys(manifest.files).length,8);
  for(const name of DIECAMERA_FILES)assert.equal(manifest.files[name].sha256,hash(files[name]!));
}));

test('failed model upgrades preserve the old manifest and resume verified partial downloads',async()=>usingDir(async(dir,path)=>{
  const old=await installLegacy(path);
  await assert.rejects(wuerfelmodelleLaden(dir,fetcher({bad:'dice-value-cls.classes.json'}),quiet));
  assert.equal(await readFile(join(path,'manifest.json'),'utf8'),old);
  assert.ok((await readdir(path)).every(name=>!name.startsWith('.download-')));
  for(const name of legacyFiles)assert.deepEqual(await readFile(join(path,name)),files[name]);
  const calls:string[]=[];
  await wuerfelmodelleLaden(dir,fetcher({calls}),quiet);
  assert.deepEqual(calls,['metadata','dice-value-cls.classes.json']);
  parseDiceManifest(JSON.parse(await readFile(join(path,'manifest.json'),'utf8')));
}));

test('concurrent upgrades cannot replace a complete manifest with a failed download',async()=>usingDir(async(dir,path)=>{
  await installLegacy(path);
  let release!:()=>void,started!:()=>void;
  const held=new Promise<void>(resolve=>{release=resolve;});
  const ready=new Promise<void>(resolve=>{started=resolve;});
  const failed=wuerfelmodelleLaden(dir,fetcher({bad:'dice-value-cls.classes.json',beforeDownload:async name=>{
    if(name==='dice-value-cls.classes.json'){started();await held;}
  }}),quiet);
  const rejection=assert.rejects(failed);
  try{
    await ready;
    await wuerfelmodelleLaden(dir,fetcher(),quiet);
  }finally{release();await rejection;}
  const manifest=parseDiceManifest(JSON.parse(await readFile(join(path,'manifest.json'),'utf8')));
  assert.equal(Object.keys(manifest.files).length,8);
  for(const name of DIECAMERA_FILES)assert.deepEqual(await readFile(join(path,name)),files[name]);
  assert.equal((await readdir(path)).length,DIECAMERA_FILES.length+1);
}));

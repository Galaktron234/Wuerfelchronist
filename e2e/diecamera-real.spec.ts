import { expect, test } from '@playwright/test';
import type { smoke } from '../apps/web/test/diecamera-real';

// Public, annotated tray photos, not private camera data. The corpus was used in
// training, so this is a compatibility smoke test, NOT independent accuracy data.
const source = 'https://huggingface.co/datasets/G-G-Games/diecamera-frames/resolve/5fca916/data/';
const types = ['d4','d6','d8','d10','d12','d20'];
type Frame = { file_name: string; camera: string; values_trusted: boolean; dice: {type:string; value:number; box:{x:number;y:number;w:number;h:number}}[] };
type SmokeWindow = Window & {diceSmoke: typeof smoke};
function overlap(a: {x:number;y:number;b:number;h:number}, b: Frame['dice'][number]['box']) {
  const inter=Math.max(0,Math.min(a.x+a.b,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
  return inter/(a.b*a.h+b.w*b.h-inter || 1);
}
test('real ONNX contract, six die types, multiple capture rigs, local workers and offline replay', async ({browser, context, page, baseURL}) => {
  const res = await fetch(source+'metadata.jsonl', {signal:AbortSignal.timeout(90_000)});
  expect(res.ok, 'public annotation file').toBe(true);
  const frames = (await res.text()).trim().split('\n').map((line)=>JSON.parse(line) as Frame)
    .filter(f=>f.values_trusted && Array.isArray(f.dice) && typeof f.file_name==='string' && /^[a-zA-Z0-9._/-]+$/.test(f.file_name) && !f.file_name.startsWith('/') && !f.file_name.split('/').includes('..'));
  const selected: Frame[] = [];
  for (const type of types) {
    const options=frames.filter(f=>f.dice.some(d=>d.type===type));
    // Multiple trusted photos per type, preferentially from different capture rigs.
    for (let n=0; selected.filter(f=>f.dice.some(d=>d.type===type)).length<3 && n<3; n++) {
      const remaining=options.filter(f=>!selected.includes(f));
      const next=remaining.find(f=>!selected.some(s=>s.camera===f.camera)) ?? remaining[0];
      expect(next, `trusted ${type} photo`).toBeDefined();
      selected.push(next!);
    }
  }
  expect(new Set(selected.map(f=>f.camera)).size).toBeGreaterThan(1);
  try {
    await page.goto(`${baseURL}/test/diecamera-real.html`);
    await page.waitForFunction(()=>!!(window as SmokeWindow).diceSmoke);
    expect(await page.evaluate(()=> (window as SmokeWindow).diceSmoke.contract())).toBe(true);
    const stats: Record<string,{total:number;type:number;value:number}> = Object.fromEntries(types.map(t=>[t,{total:0,type:0,value:0}]));
    const samples: {data:string; result:Awaited<ReturnType<typeof smoke.read>>}[] = [];
    for (const frame of selected) {
      const image=await fetch(source+frame.file_name,{signal:AbortSignal.timeout(90_000)});
      expect(image.ok, frame.file_name).toBe(true);
      const data=Buffer.from(await image.arrayBuffer()).toString('base64');
      const result=await page.evaluate(data=>(window as SmokeWindow).diceSmoke.read(data),data);
      samples.push({data,result});
      for (const r of result) {
        expect(types).toContain(r.art.replace('w','d'));
        if(r.wert!==null) {expect(r.wert).toBeGreaterThanOrEqual(1); expect(r.wert).toBeLessThanOrEqual(Number(r.art.slice(1)));}
      }
      const remaining=[...result];
      for (const expected of frame.dice) {
        const stat=stats[expected.type]; if(!stat) continue;
        stat.total++;
        const index=remaining.findIndex(r=>r.art.replace('w','d')===expected.type && overlap(r.rahmen,expected.box)>=.35);
        if(index<0) continue;
        const r=remaining.splice(index,1)[0]!; stat.type++;
        if(r.wert===(expected.type==='d10' && Number(expected.value)===0?10:Number(expected.value)))stat.value++;
      }
    }
    console.log('dieCamera public training-corpus compatibility results (not held-out accuracy):',JSON.stringify(stats));
    for (const type of types) {
      expect(stats[type]!.total, `labelled ${type} examples`).toBeGreaterThanOrEqual(3);
      expect(stats[type]!.type, `at least one correct shape for ${type}`).toBeGreaterThan(0);
      expect(stats[type]!.value, `at least one correct value for ${type}`).toBeGreaterThan(0);
    }
    const first=samples[0]!, last=samples.at(-1)!;
    // A second independent browser profile must load its own sessions and not
    // receive the other profile's result, even while the first is reading.
    const other=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
    try {
      const secondPage=await other.newPage();
      await secondPage.goto(`${baseURL}/test/diecamera-real.html`);
      await secondPage.waitForFunction(()=>!!(window as SmokeWindow).diceSmoke);
      const [a,b]=await Promise.all([
        page.evaluate(data=>(window as SmokeWindow).diceSmoke.read(data),first.data),
        secondPage.evaluate(data=>(window as SmokeWindow).diceSmoke.read(data),last.data),
      ]);
      expect(a).toEqual(first.result); expect(b).toEqual(last.result);
    } finally {await other.close();}
    // A warm worker needs no network. Stop it and also reopen the three actual
    // sessions in the already-loaded page using only the verified model cache.
    await context.setOffline(true);
    expect(await page.evaluate(data=>(window as SmokeWindow).diceSmoke.read(data),first.data)).toEqual(first.result);
    await page.evaluate(()=> (window as SmokeWindow).diceSmoke.stop());
    expect(await page.evaluate(()=> (window as SmokeWindow).diceSmoke.contract())).toBe(true);
  } finally {await context.close();}
});

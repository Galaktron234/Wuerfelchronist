// @vitest-environment node
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { dekodiereWert, dekodiereWuerfelWert, dekodiereYoloX, iou, letterbox, liesWuerfel, modellArt, modellZuordnen, schalenBild, wuerfelTensor, zifferTensor, type ModellArt, type ModellAusgabe } from '../src/lib/wuerfel/diecamera-inferenz';
import type { Bild } from '../src/lib/wuerfel/bild';

const bild = (breite = 320, hoehe = 160): Bild => ({breite, hoehe, daten: new Uint8ClampedArray(breite * hoehe * 4).fill(255)});
const shapes = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'];
const values = Array.from({length: 21}, (_, n) => String(n));
const wholeValues = [4,6,8,10,12,20].flatMap((seiten) => Array.from({length:seiten}, (_, i) => `d${seiten}_${seiten === 10 ? i : i + 1}`)).sort();
function output(rows: number[][]): ModellAusgabe {
  const n = rows.length, c = rows[0]!.length;
  return {dims:[1,n,c], data:Float32Array.from(rows.flat())};
}
function logits(value: number, strength = 9) {return {dims:[1,21],data: Float32Array.from(values, (s) => Number(s) === value ? strength : -2)};}
function probabilities(label: string, confidence = .9): ModellAusgabe {
  return {dims:[1,60],data:Float32Array.from(wholeValues, (s) => s === label ? confidence : (1-confidence)/59)};
}
function det(cx: number, cy: number, w: number, h: number, cls: number, score=.9, n=shapes.length, objectness=1) {
  return [cx,cy,w,h,objectness,...Array.from({length:n}, (_, i) => i === cls ? score : .01)];
}

test('letterbox preserves aspect ratio, RGB order and inverse coordinates on portrait and landscape cameras', () => {
  for (const [w,h] of [[320,160],[160,320],[640,640],[1,1]] as const) {
    const l=letterbox(bild(w,h));
    assert.equal(l.daten.length,3*640*640);
    assert.ok(Math.abs(l.daten[320*640+320]! - 1) < 1e-6);
    const rw=640*w/Math.max(w,h),rh=640*h/Math.max(w,h);
    const r=l.rahmen(320,320,rw,rh)!;
    assert.deepEqual(r,{x:0,y:0,b:1,h:1});
  }
  const red = bild(1,1); red.daten.set([255,0,0,255]);
  const data = letterbox(red).daten;
  assert.equal(data[0],1); assert.equal(data[640*640],0); assert.equal(data[2*640*640],0);
});
test('cropping excludes pixels outside the configured tray and cannot detach the original', () => {
  const original=bild(4,4); original.daten.fill(0); original.daten.set([7,8,9,255], (1*4+1)*4);
  const cropped=schalenBild(original,{x:.25,y:.25,b:.5,h:.5});
  assert.deepEqual([cropped.breite,cropped.hoehe],[2,2]); assert.deepEqual([...cropped.daten.slice(0,4)],[7,8,9,255]);
  assert.notEqual(cropped.daten.buffer,original.daten.buffer);
  assert.throws(()=>schalenBild(original,{x:NaN,y:0,b:1,h:1}));
  assert.throws(()=>letterbox({...original,daten:new Uint8ClampedArray(1)}));
});
test('decodes pinned YOLOX rows, ignores NaN and suppresses duplicate boxes across classes', () => {
  const l=letterbox(bild(320,320));
  const rows=[det(160,160,100,100,1),det(162,162,100,100,2,.8),det(480,480,100,100,5,.7),det(NaN,100,100,100,0),det(200,200,100,100,0,.1),det(200,200,-10,100,0)];
  assert.deepEqual(dekodiereYoloX(output(rows),shapes,l.rahmen).map(x=>x.klasse),['d6','d20']);
  assert.throws(()=>dekodiereYoloX({dims:[1,3,6],data:new Float32Array(18)},shapes,l.rahmen));
  assert.throws(()=>dekodiereYoloX({dims:[1,100000,12],data:new Float32Array(3)},shapes,l.rahmen));
});
test('actual pinned detector dimensions require objectness and reject YOLOv8/transposed exports', () => {
  const l=letterbox(bild(320,320));
  for (const labels of [shapes.slice(0,6), ['d10','d12','d20','d4','d8']]) {
    const channels=5+labels.length, data=new Float32Array(8400*channels);
    data.set(det(320,320,100,100,0,.9,labels.length,.8));
    const hits=dekodiereYoloX({dims:[1,8400,channels],data},labels,l.rahmen);
    assert.equal(hits.length,1); assert.equal(hits[0]!.klasse,labels[0]);
    assert.ok(Math.abs(hits[0]!.guete-.72)<1e-6);
    assert.throws(()=>dekodiereYoloX({dims:[1,8400,channels-1],data},labels,l.rahmen));
    assert.throws(()=>dekodiereYoloX({dims:[1,channels,8400],data},labels,l.rahmen));
    assert.throws(()=>dekodiereYoloX({dims:[1,8400,channels],data:data.subarray(1)},labels,l.rahmen));
  }
  for (const objectness of [0,.3,-1,1.1,NaN,Infinity]) assert.deepEqual(dekodiereYoloX(output([det(320,320,100,100,0,.99,shapes.length,objectness)]),shapes,l.rahmen),[]);
  for (const score of [NaN,Infinity,-.9,1.01]) assert.deepEqual(dekodiereYoloX(output([det(320,320,100,100,0,score)]),shapes,l.rahmen),[]);
});
test('glyph crop uses ImageNet while the whole-die crop remains RGB 0..1', () => {
  const d=zifferTensor(bild(1,1),{x:0,y:0,b:1,h:1});
  assert.equal(d.length,3*224**2); assert.ok(Math.abs(d[0]!-(1-.485)/.229)<1e-5);
  assert.ok(Math.abs(d[224**2]!-(1-.456)/.224)<1e-5);
  const red=bild(1,1); red.daten.set([255,0,0,255]);
  const whole=wuerfelTensor(red,{x:0,y:0,b:1,h:1});
  assert.equal(whole.length,3*224**2); assert.equal(whole[0],1);
  assert.equal(whole[224**2],0); assert.equal(whole[2*224**2],0);
});
test('legal faces across all six dice; zero on d10 becomes 10, never a percentile tens guess', () => {
  for (const [art,max] of [['w4',4],['w6',6],['w8',8],['w10',10],['w12',12],['w20',20]] as [ModellArt,number][]) {
    for (let face=1;face<=max;face++) assert.equal(dekodiereWert(logits(face),values,art).wert,face);
    if(max<20) assert.equal(dekodiereWert(logits(max+1),values,art).wert,null);
  }
  assert.equal(dekodiereWert(logits(0),values,'w10').wert,10);
  assert.equal(dekodiereWert(logits(0),values,'w20').wert,null);
  assert.equal(modellArt('d100'),null);
  assert.equal(dekodiereWert({dims:[1,21],data:new Float32Array(21)},values,'w20').wert,null);
  assert.throws(()=>dekodiereWert({dims:[1,21],data:Float32Array.from(values,()=>NaN)},values,'w4'));
});
test('whole-die softmax preserves full-class confidence and legal values without a second softmax', () => {
  for (const sides of [4,6,8,10,12,20]) for (let face=1;face<=sides;face++) {
    const result=dekodiereWuerfelWert(probabilities(`d${sides}_${sides===10&&face===10?0:face}`),wholeValues,`w${sides}` as ModellArt);
    assert.equal(result.wert,face); assert.ok(Math.abs(result.guete-.9)<1e-6);
  }
  assert.equal(dekodiereWuerfelWert(probabilities('d20_6'),wholeValues,'w6').wert,null);
  assert.equal(dekodiereWuerfelWert(probabilities('d6_5',.34),wholeValues,'w6').wert,null);
  const ambiguous=new Float32Array(60); ambiguous[wholeValues.indexOf('d6_5')]=.51; ambiguous[wholeValues.indexOf('d6_6')]=.49;
  assert.equal(dekodiereWuerfelWert({dims:[1,60],data:ambiguous},wholeValues,'w6').wert,null);
  for (const data of [new Float32Array(60),new Float32Array(60).fill(NaN),new Float32Array(60).fill(-1),new Float32Array(60).fill(2)]) assert.throws(()=>dekodiereWuerfelWert({dims:[1,60],data},wholeValues,'w6'));
  assert.throws(()=>dekodiereWuerfelWert({...probabilities('d6_5'),dims:[60]},wholeValues,'w6'));
});
test('inference reads W6 from a whole-die crop and other dice from glyphs, without personal training', async () => {
  let glyphCalls=0, valueCalls=0, wholeCalls=0;
  const models={shapes,glyphs:['d20'],values,wholeValues,shape:async()=>output([det(160,160,120,120,1),det(480,480,120,120,5),det(300,300,30,30,6)]),glyph:async()=>{glyphCalls++;return output([det(480,480,50,50,0,.9,1)]);},value:async()=>{valueCalls++;return logits(20);},whole:async()=>{wholeCalls++;return probabilities('d6_6');}};
  const result=await liesWuerfel(bild(320,320),models);
  assert.deepEqual(result.map(x=>[x.art,x.wert]),[['w6',6],['w20',20]]);
  assert.ok(result[0]!.guete>.8);
  assert.equal(glyphCalls,1); assert.equal(valueCalls,1); assert.equal(wholeCalls,1);
  assert.deepEqual(await liesWuerfel(bild(),{...models,shape:async()=>output([det(1,1,1,1,0,.01)])}),[]);
  assert.equal(glyphCalls,1); assert.equal(valueCalls,1); assert.equal(wholeCalls,1);
  assert.equal((await liesWuerfel(bild(),{...models,shape:async()=>output([det(160,320,80,80,1)])}))[0]!.wert,6);
  assert.equal(glyphCalls,1); assert.equal(valueCalls,1); assert.equal(wholeCalls,2);
});
test('overlapping/ambiguous numerals stay unconfirmed; never assign one result to two tracked dice', async () => {
  const result=await liesWuerfel(bild(320,320),{shapes,glyphs:['glyph'],values,wholeValues,shape:async()=>output([det(200,200,140,140,0),det(290,200,140,140,2)]),glyph:async()=>output([det(245,200,20,20,0,.9,1)]),value:async()=>{throw Error('ambiguous glyph must not be classified');},whole:async()=>{throw Error('non-W6 must not use whole-die fallback');}});
  assert.equal(result.length,2); assert.ok(result.every(x=>x.wert===null));
  const r={x:.1,y:.1,b:.2,h:.2};
  assert.equal(iou(r,r),1);
  const m={rahmen:r,art:'w6' as const,wert:2,guete:.8};
  assert.equal(modellZuordnen([r,{...r}], [m]).size,0);
  assert.equal(modellZuordnen([r], [m,{...m}]).size,0);
  assert.equal(modellZuordnen([r], [m]).get(0),m);
});
test('a burst of detections is capped before quadratic suppression / sequential classification', () => {
  const l=letterbox(bild(640,640));
  const rows=Array.from({length:1000},(_,i)=>det((i%40)*16+8,Math.floor(i/40)*16+8,5,5,1));
  assert.equal(dekodiereYoloX(output(rows),shapes,l.rahmen).length,32);
});

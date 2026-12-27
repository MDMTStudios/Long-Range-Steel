import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reticleMarks,drawReticle,type ReticleMark} from '../src/reticles.ts';
import {RETICLES,DEFAULT_LOADOUT,loadEquipment,type ReticleId} from '../src/profiles.ts';
const line=(id:ReticleId,x:number,y:number,x2:number,y2:number,width:number)=>reticleMarks(id).some(m=>m.kind==='line'&&Math.abs(m.x-x)<1e-9&&Math.abs(m.y-y)<1e-9&&Math.abs(m.x2-x2)<1e-9&&Math.abs(m.y2-y2)<1e-9&&m.width===width);
const dot=(id:ReticleId,x:number,y:number,d:number)=>reticleMarks(id).some(m=>m.kind==='dot'&&m.x===x&&m.y===y&&m.diameter===d);

test('published EBR-7C center, wind grid, rulers and posts (M-00286-1 p3)',()=>{
  assert.ok(dot('vortex-ebr-7c',0,0,.04));assert.ok(dot('vortex-ebr-7c',.2,2,.06));assert.ok(dot('vortex-ebr-7c',1,2,.09));
  assert.ok(line('vortex-ebr-7c',.2,-.2,.2,0,.03));assert.ok(line('vortex-ebr-7c',4.1,-.1,4.1,.1,.03));
  assert.ok(line('vortex-ebr-7c',-.25,-5,.25,-5,.03));assert.ok(line('vortex-ebr-7c',9,0,60,0,.5));
});
test('PR2 quarter-mil pattern, broken lines, dot sizes and tenth-mil ruler (Mark 5HD sheet)',()=>{
  assert.ok(dot('leupold-pr2',0,0,.05));assert.ok(dot('leupold-pr2',.5,1,.03));assert.ok(dot('leupold-pr2',1,1,.05));
  assert.ok(line('leupold-pr2',1,-.25,1,.25,.03));assert.ok(line('leupold-pr2',1.25,0,1.25,.12,.03));
  assert.ok(line('leupold-pr2',1.5,0,1.5,-.12,.03));assert.ok(line('leupold-pr2',1.035,0,1.215,0,.03));
  assert.ok(line('leupold-pr2',3.1,-.25,3.1,0,.03));
});
test('APRS6 table dimensions drive line, hashes and dots (Cronus manual p5)',()=>{
  assert.ok(dot('athlon-aprs6',0,0,.04));assert.ok(dot('athlon-aprs6',.2,2,.05));assert.ok(dot('athlon-aprs6',1,2,.1));
  assert.ok(line('athlon-aprs6',.2,-.09,.2,.09,.025));assert.ok(line('athlon-aprs6',1,-.175,1,.175,.025));
  assert.ok(line('athlon-aprs6',2,-.275,2,.275,.025));assert.ok(line('athlon-aprs6',-.275,2,.275,2,.025));assert.ok(line('athlon-aprs6',-.175,3,.175,3,.025));assert.ok(line('athlon-aprs6',8.5,0,9.4,0,.3));
});
test('MIL-R uses ATACR 25x F1 dimensions, floating cross and 15 mil version',()=>{
  assert.ok(line('nightforce-mil-r',-.5,0,.5,0,.036));assert.ok(line('nightforce-mil-r',0,-.5,0,.5,.036));
  assert.ok(line('nightforce-mil-r',-.4,2,.4,2,.036));assert.ok(line('nightforce-mil-r',-.2,2.5,.2,2.5,.036));
  // The windage line, read from the F1 drawing: whole marks cross at 1 and 5 mil and hang below at 2, 3 and 4.
  for(const side of [-1,1]){
    for(const x of [1,5])assert.ok(line('nightforce-mil-r',side*x,-.5,side*x,.5,.036));
    for(const x of [2,3,4])assert.ok(line('nightforce-mil-r',side*x,0,side*x,.4,.036));
    for(const x of [1.5,2.5,3.5,4.2,4.4,4.6,4.8])assert.ok(line('nightforce-mil-r',side*x,0,side*x,.2,.036));
  }
  assert.ok(line('nightforce-mil-r',0,14.1,.2,14.1,.036));assert.ok(line('nightforce-mil-r',0,14.2,-.2,14.2,.036));
  assert.ok(line('nightforce-mil-r',-1,15,1,15,.036));assert.ok(line('nightforce-mil-r',2.5,3,4.5,3,.029));
  assert.ok(!reticleMarks('nightforce-mil-r').some(m=>m.kind==='dot'));
});
test('all seven choices render finite geometry and survive active/saved persistence',()=>{
  assert.equal(RETICLES.length,7);const signatures=new Set<string>();
  for(const r of RETICLES){
    const marks=reticleMarks(r.id);assert.ok(marks.length>50);signatures.add(JSON.stringify(marks));
    for(const m of marks)for(const v of Object.values(m))if(typeof v==='number')assert.ok(Number.isFinite(v));
    const item={...DEFAULT_LOADOUT,reticle:r.id};const data=loadEquipment({getItem:()=>JSON.stringify({active:item,saved:[item]})});
    assert.equal(data.active.reticle,r.id);assert.equal(data.saved[0].reticle,r.id);
    if(r.source){assert.ok(r.source.startsWith('https://'));assert.ok(r.dimensions!.length>=4);}
  }
  assert.equal(signatures.size,7);
});
test('actual Canvas projection keeps published center-dot subtensions at 4x, 12x and 25x',()=>{
  for(const [id,diameter] of [['vortex-ebr-7c',.04],['leupold-pr2',.05],['athlon-aprs6',.04]] as const)for(const zoom of [4,12,25]){
    const arcs:number[][]=[];
    const ctx={save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fill(){},fillText(){},arc(...args:number[]){arcs.push(args);}} as unknown as CanvasRenderingContext2D;
    drawReticle(ctx,id,720,480,960,zoom);
    const center=arcs.find(a=>a[0]===720&&a[1]===480)!;
    const focalLength=480*zoom/Math.tan(58*Math.PI/360),angle=2*Math.atan(center[2]/focalLength)*1000;
    assert.ok(Math.abs(angle-diameter)<1e-10,`${id} at ${zoom}x`);
  }
});

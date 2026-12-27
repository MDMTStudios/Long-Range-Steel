import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MAPS,groundFor} from '../src/maps.ts';
import {BallisticsAdapter,DEFAULT_CONDITIONS,sightAt,YARD} from '../src/ballistics.ts';
import {CARTRIDGES} from '../src/profiles.ts';
import {collide,Flight,soundDelay} from '../src/physics.ts';

test('each range has ordered, unique targets inside its playable terrain; mountain ends at 2500 yards',()=>{
  assert.equal(MAPS[0].plates.at(-1)!.yards,2500);
  for(const map of MAPS){
    assert.equal(new Set(map.plates.map(p=>p.yards)).size,map.plates.length);
    for(const p of map.plates){
      assert.ok(Math.abs(Math.hypot(p.x,p.z)-p.yards*YARD)<1e-8);
      assert.ok(Math.abs(p.x)<map.width/2&&-p.z<map.depth-80);
      assert.ok(groundFor(map)(p.x,p.z)<p.y-p.height/2,`${map.id} ${p.yards} plate above ground`);
    }
  }
});

test('every added target can be hit using rounded game turrets without clipping terrain',async()=>{
  const engine=new BallisticsAdapter(CARTRIDGES[2].profile);await engine.init();
  for(const map of MAPS.filter(m=>m.id!=='desert'))for(const p of map.plates){
    const solution=await engine.guidance(DEFAULT_CONDITIONS,p);
    assert.ok(solution.elevation<=100&&Math.abs(solution.windage)<=30);
    const path=await engine.trajectory(DEFAULT_CONDITIONS,{...sightAt(p),elevation:Math.round(solution.elevation*10)/10,windage:Math.round(solution.windage*10)/10},map.depth);
    const hit=collide(path,map.plates,groundFor(map));
    assert.equal(hit.plate?.id,p.id,`${map.id} ${p.yards} yd returned ${hit.kind}`);
  }
});

test('2500-yard flight and return sound remain separate and fire once at low frame rate',async()=>{
  const map=MAPS[0],p=map.plates.at(-1)!,engine=new BallisticsAdapter();await engine.init();
  const solution=await engine.guidance(DEFAULT_CONDITIONS,p);
  const path=await engine.trajectory(DEFAULT_CONDITIONS,{...sightAt(p),...solution},map.depth);
  const hit=collide(path,map.plates,groundFor(map));assert.equal(hit.plate?.yards,2500);
  const delay=soundDelay(hit.point,15);assert.ok(delay>6.6&&delay<6.8);
  for(const dt of [1/15,1/60,30]){
    const f=new Flight(path,hit,delay);let impacts=0,sounds=0;
    for(let t=0;t<hit.point.t+delay+dt;t+=dt){const e=f.advance(dt);impacts+=+e.impact;sounds+=+e.sound;}
    assert.equal(impacts,1);assert.equal(sounds,1);
  }
});

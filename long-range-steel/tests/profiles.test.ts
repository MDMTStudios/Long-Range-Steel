import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BallisticsAdapter,DEFAULT_CONDITIONS,PLATES,atZ,sightAt,EYE} from '../src/ballistics.ts';
import {DEFAULT_PROFILE,DEFAULT_LOADOUT,CARTRIDGES,validateProfile,loadEquipment,kineticEnergyJoules} from '../src/profiles.ts';
import {reticleMarks,MIL_XT} from '../src/reticles.ts';
import {collide} from '../src/physics.ts';
test('reject invalid custom data and malformed storage',()=>{
  for(const field of ['fps','diameterInches','weightGrains','bc','zeroYards','sightInches'])for(const n of [NaN,Infinity,-1,0])assert.ok(validateProfile({...DEFAULT_PROFILE,[field]:n}).length);
  assert.ok(validateProfile({...DEFAULT_PROFILE,dragModel:'G9'}).length);
  assert.ok(validateProfile({...DEFAULT_PROFILE,name:' '}).length);
  assert.equal(loadEquipment({getItem:()=>'{broken'}).active.profile.fps,2700);
  assert.equal(loadEquipment({getItem:()=>JSON.stringify({active:{...DEFAULT_LOADOUT,profile:{...DEFAULT_PROFILE,bc:0}},saved:[null,{},DEFAULT_LOADOUT]})}).saved.length,1);
});
test('all cartridge presets hit using their own guidance, and use distinct trajectories',async()=>{
  const times:number[]=[];
  for(const cartridge of CARTRIDGES){const a=new BallisticsAdapter(cartridge.profile);await a.init();const p=PLATES[4],g=await a.guidance(DEFAULT_CONDITIONS,p),path=await a.trajectory(DEFAULT_CONDITIONS,{...sightAt(p),...g});assert.equal(collide(path).plate?.id,4);times.push(g.time);}
  assert.ok(new Set(times.map(t=>t.toFixed(3))).size===3);
});
test('custom G1 profile, sight height and 200 yard zero reach the solver',async()=>{
  const p={...DEFAULT_PROFILE,name:'Custom',fps:2500,weightGrains:175,diameterInches:.308,bc:.505,dragModel:'G1' as const,sightInches:2.1,zeroYards:200};
  const a=new BallisticsAdapter(p);await a.init();const calm={...DEFAULT_CONDITIONS,windMph:0,humidity:0};const path=await a.trajectory(calm,{yaw:0,pitch:0,elevation:0,windage:0},200);
  assert.ok(Math.abs(path[0].y-(EYE-2.1*.0254))<1e-8);assert.ok(Math.abs(atZ(path,-182.88)!.y-EYE)<.0001);assert.ok(Math.abs(path[0].velocity-2500*.3048)<1e-5);
  p.bc=.8;assert.equal(a.profile.bc,.505,'caller mutations cannot alter adapter snapshot');
});
test('changing BC changes drag and changing weight changes energy',async()=>{
  const times=[];for(const bc of [.2,.4]){const a=new BallisticsAdapter({...DEFAULT_PROFILE,bc});await a.init();times.push((await a.guidance(DEFAULT_CONDITIONS,PLATES[4])).time);}assert.ok(times[0]>times[1]);
  assert.equal(kineticEnergyJoules({...DEFAULT_PROFILE,weightGrains:336},500),2*kineticEnergyJoules(DEFAULT_PROFILE,500));
});
test('a slow custom cartridge retains its real partial trajectory and terrain impact',async()=>{
  const a=new BallisticsAdapter({...DEFAULT_PROFILE,fps:500,bc:.05,zeroYards:25});await a.init();
  const path=await a.trajectory(DEFAULT_CONDITIONS,{yaw:0,pitch:0,elevation:0,windage:0});
  assert.ok(-path.at(-1)!.z<1250);assert.equal(collide(path).kind,'terrain');
});
test('MIL-XT model has 0.05 mil center, 0.2 mil hashes and larger whole mil tree dots',()=>{
  const m=reticleMarks('mil-xt');assert.ok(m.some(x=>x.kind==='dot'&&x.x===0&&x.y===0&&x.diameter===MIL_XT.centerDiameter));
  assert.ok(m.some(x=>x.kind==='line'&&x.x===.2&&x.x2===.2));
  assert.ok(m.some(x=>x.kind==='dot'&&x.x===1&&x.y===2&&x.diameter===.1));
  assert.ok(m.some(x=>x.kind==='dot'&&x.x===.2&&x.y===2&&x.diameter===.05));
  assert.ok(reticleMarks('mil-dot').some(x=>x.kind==='dot'&&x.x===1&&x.y===0&&x.diameter===.2));
  assert.ok(!reticleMarks('fine-cross').some(x=>x.kind==='dot'));
});

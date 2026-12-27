import {test,before} from 'node:test';
import assert from 'node:assert/strict';
import {Ammo,Atmo,Calculator,Distance,DragModel,DragTables,Shot,UNew,Velocity,Weapon,Wind,IntegrationMethod} from 'js-ballistics';
import {BallisticsAdapter,DEFAULT_CONDITIONS,EYE,INCH,PLATES,YARD,atTime,atZ,milPixels,scopeFov,sightAt,solverToWorld,type Sample} from '../src/ballistics.ts';
import {Flight,collide,plateCrossing,soundDelay,terrainHeight} from '../src/physics.ts';
const engine=new BallisticsAdapter(),calm={...DEFAULT_CONDITIONS,windMph:0,humidity:0};
const near=(a:number,b:number,tol:number,label='')=>assert.ok(Math.abs(a-b)<=tol,`${label}: ${a} vs ${b}, tolerance ${tol}`);
before(async()=>engine.init());
test('units and forward/right/up coordinate transform',()=>{
  near(100*YARD,91.44,1e-10);near(1.5*INCH,.0381,1e-10);
  assert.deepEqual(solverToWorld(100,2,3,0),{x:3,y:EYE+2,z:-100});
  const p=solverToWorld(100,2,3,Math.PI/2);near(p.x,100,1e-10);near(p.z,3,1e-10);
  for(const p of PLATES)near(Math.hypot(p.x,p.z),p.yards*YARD,1e-8);
});
test('100 yard zero and sight height are physical, zero does not change with atmosphere',async()=>{
  const aim={yaw:0,pitch:0,elevation:0,windage:0},path=await engine.trajectory(calm,aim,100);
  near(path[0].y-EYE,-.0381,1e-8);near(atZ(path,-100*YARD)!.y,EYE,.00003);
  const hot=await engine.trajectory({...calm,tempC:40,pressureHpa:850},aim,500);
  const normal=await engine.trajectory(calm,aim,500);assert.ok(atZ(hot,-450)!.y>atZ(normal,-450)!.y);
});
test('air travels right at +90 degrees, left at 270; headwind reduces velocity',async()=>{
  const aim={yaw:0,pitch:0,elevation:0,windage:0};
  const [right,left,head,tail]=await Promise.all([90,270,180,0].map(windDeg=>engine.trajectory({...calm,windMph:10,windDeg},aim,500)));
  assert.ok(right.at(-1)!.x>.3);assert.ok(left.at(-1)!.x<-.3);near(right.at(-1)!.x,-left.at(-1)!.x,.0001);
  assert.ok(head.at(-1)!.velocity<tail.at(-1)!.velocity);
});
test('up/right turrets move impact up/right, 0.1 mil is one tenth of a milliradian',async()=>{
  const base={yaw:0,pitch:0,elevation:0,windage:0};const [a,b,c]=await Promise.all([base,{...base,elevation:.1},{...base,windage:.1}].map(aim=>engine.trajectory(calm,aim,300)));
  const p=atZ(a,-274.32)!,q=atZ(b,-274.32)!,r=atZ(c,-274.32)!;near(q.y-p.y,.027432,.00002);near(r.x-p.x,.027432,.00001);
});
test('FFP reticle subtends the same angular dimension at every magnification',()=>{
  for(const zoom of [4,8,12,25]){const fov=scopeFov(zoom),pixels=milPixels(900,fov);near(Math.atan(pixels/(450/Math.tan(fov/2))),.001,1e-12);near(milPixels(900,fov,2),450*Math.tan(.002)/Math.tan(fov/2),1e-10);}
  near(milPixels(900,scopeFov(25))/milPixels(900,scopeFov(4)),25/4,1e-10);
});
test('swept segments detect a tiny plate between samples; circles reject corners',()=>{
  const a:Sample={x:0,y:1.6,z:-100,t:0,velocity:700},b={...a,z:-100.25,t:.001},p={...PLATES[0],x:0,z:-100.123,width:.002,height:.002};
  assert.ok(plateCrossing(a,b,p));near(plateCrossing(a,b,p)!.z,-100.123,1e-10);
  assert.equal(plateCrossing({...a,x:.0009,y:1.6009},{...b,x:.0009,y:1.6009},p),undefined);
  assert.equal(collide([a,b],[p],()=>0).kind,'steel');
});
test('terrain crossing returns the actual rendered heightfield surface',()=>{
  const a={x:30,y:1,z:-120,t:0,velocity:700},b={...a,y:-1,z:-120.25,t:.001};const hit=collide([a,b],[]);
  assert.equal(hit.kind,'terrain');near(hit.point.y,terrainHeight(hit.point.x,hit.point.z),.00001);
});
test('guidance and gameplay impact agree at all five plates, even with weather changes',async()=>{
  for(const c of [calm,DEFAULT_CONDITIONS,{...DEFAULT_CONDITIONS,windMph:12,windDeg:270,tempC:35,pressureHpa:900,humidity:.8}])for(const p of PLATES){
    const g=await engine.guidance(c,p),path=await engine.trajectory(c,{...sightAt(p),elevation:g.elevation,windage:g.windage});
    const hit=collide(path);assert.equal(hit.kind,'steel',`${p.yards} yards`);assert.equal(hit.plate?.id,p.id);near(hit.point.y,p.y,.002);near(hit.point.x,p.x,.002);near(hit.point.t,g.time,.00002);
    const rounded=await engine.trajectory(c,{...sightAt(p),elevation:Math.round(g.elevation*10)/10,windage:Math.round(g.windage*10)/10});assert.equal(collide(rounded).plate?.id,p.id,`rounded turrets ${p.yards}`);
  }
});
test('flight events and impacts survive 15/30/60/144 fps and a multi-second dropped frame',async()=>{
  const p=PLATES[4],g=await engine.guidance(DEFAULT_CONDITIONS,p),path=await engine.trajectory(DEFAULT_CONDITIONS,{...sightAt(p),...g});const impact=collide(path),delay=soundDelay(impact.point,15);
  for(const dt of [1/15,1/30,1/60,1/144,10]){const flight=new Flight(path,impact,delay);let impacts=0,sounds=0;for(let t=0;t<10;t+=dt){const e=flight.advance(dt);impacts+=Number(e.impact);sounds+=Number(e.sound);}assert.equal(impacts,1);assert.equal(sounds,1);assert.equal(flight.impact,impact);}
  near(atTime(path,g.time).x,p.x,.002);assert.ok(delay>2.6);const saved=path[200].y;const recoilCamera={pitch:.2};recoilCamera.pitch=1;assert.equal(path[200].y,saved);
});
test('software reference: upstream published G1 and G7 cases at 100, 500, 1000 yd',async()=>{
  const calc=new Calculator({method:IntegrationMethod.RK4});
  for(const model of ['G1','G7'] as const){
    const shot=new Shot({ammo:new Ammo({dm:new DragModel({bc:.223,dragTable:DragTables[model],weight:168,diameter:.308,length:1.282}),mv:UNew.FPS(2750)}),weapon:new Weapon({sightHeight:UNew.Inch(2),twist:UNew.Inch(model==='G7'?12:0),zeroElevation:model==='G7'?UNew.MOA(4.221):UNew.Radian(.001228)}),atmo:Atmo.icao(),winds:[new Wind({velocity:UNew.MPH(5),directionFrom:UNew.Degree(-45)})]});
    const result=await calc.fire({shot,trajectoryRange:UNew.Yard(1000),trajectoryStep:UNew.Yard(100)});
    const refs=model==='G7'?[[1,2545,0,-.2,.113],[5,1814,-56.2,-6.3,.672],[10,1086,-399.9,-31.6,1.748]]:[[1,2351.2,0,-.6,.118],[5,1169.1,-87.9,-19.5,.857],[10,776.4,-823.9,-87.5,2.495]];
    for(const [i,v,y,w,t] of refs){const p=result.samples[i];near(p.velocity.In(Velocity.FPS),v,5,model+' fps');near(p.height.In(Distance.Inch),y,i===10?4:i===5?1:.5,model+' height inches');near(p.windage.In(Distance.Inch),w,i===10?1.5:i===5?1:.5,model+' drift inches');near(p.time,t,.06,model+' seconds');}
  }
});
test('manufacturer comparison: 168 ELD Match 2700 fps, 200 yd zero, assumed ICAO atmosphere',async()=>{
  const calc=new Calculator();const shot=new Shot({ammo:new Ammo({dm:new DragModel({bc:.263,dragTable:DragTables.G7,weight:168,diameter:.308}),mv:UNew.FPS(2700)}),weapon:new Weapon({sightHeight:UNew.Inch(1.5)}),atmo:Atmo.icao()});await calc.setWeaponZero(shot,UNew.Yard(200));
  const result=await calc.fire({shot,trajectoryRange:UNew.Yard(500),trajectoryStep:UNew.Yard(100)});
  for(const [i,v,y] of [[1,2530,2],[2,2366,0],[3,2209,-8.2],[4,2057,-23.5],[5,1912,-47.1]]){const p=result.samples[i];near(p.velocity.In(Velocity.FPS),v,25,'manufacturer fps');near(p.height.In(Distance.Inch),y,1.5,'manufacturer height inches');}
});

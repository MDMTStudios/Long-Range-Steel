import { PLATES, mix, type Sample, type Plate, type Vec } from './ballistics';
import {ACTIVE_MAP,groundFor} from './maps';

export const terrainHeight=groundFor(ACTIVE_MAP);
export interface Impact { point:Sample; kind:'steel'|'terrain'|'out'; plate?:Plate }
export function plateCrossing(a:Sample,b:Sample,p:Plate):Sample|undefined {
  if(a.z<p.z||b.z>p.z||a.z===b.z)return;
  const hit=mix(a,b,(p.z-a.z)/(b.z-a.z));
  const dx=(hit.x-p.x)/(p.width/2),dy=(hit.y-p.y)/(p.height/2);
  if(p.shape==='round'?dx*dx+dy*dy<=1:Math.abs(dx)<=1&&Math.abs(dy)<=1)return hit;
}
export function collide(path:Sample[],plates=PLATES,ground=terrainHeight):Impact {
  for(let i=1;i<path.length;i++) {
    const a=path[i-1],b=path[i];
    let steel:Impact|undefined;
    for(const p of plates) {
      const point=plateCrossing(a,b,p);
      if(point&&(!steel||point.t<steel.point.t))steel={point,kind:'steel',plate:p};
    }
    // Samples are 25 cm apart. Subdivide further to <= 10 cm for the heightfield.
    const parts=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)/.1));
    for(let j=1;j<=parts;j++) {
      const end=mix(a,b,j/parts);
      if(end.y<=ground(end.x,end.z)) {
        let lo=(j-1)/parts,hi=j/parts;
        for(let k=0;k<16;k++){const mid=(lo+hi)/2,p=mix(a,b,mid);if(p.y>ground(p.x,p.z))lo=mid;else hi=mid;}
        const point=mix(a,b,(lo+hi)/2);
        return steel&&steel.point.t<point.t?steel:{point,kind:'terrain'};
      }
    }
    if(steel)return steel;
  }
  return {point:path[path.length-1],kind:'out'};
}
export function soundDelay(point:Vec,tempC:number) { return Math.hypot(point.x,point.y-1.6,point.z)/(331.3+.606*tempC); }
// Events are evaluated against simulation time, not rendered bullet positions.
export class Flight {
  elapsed=0; impacted=false; heard=false;
  constructor(public path:Sample[],public impact:Impact,public returnDelay:number){}
  advance(dt:number) {
    this.elapsed+=dt;
    const impact=!this.impacted&&this.elapsed>=this.impact.point.t;
    const sound=!this.heard&&this.elapsed>=this.impact.point.t+this.returnDelay;
    if(impact)this.impacted=true;if(sound)this.heard=true;
    return {impact,sound};
  }
}

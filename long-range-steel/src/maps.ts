import type {Plate} from './ballistics';
import {alpineHeight,valleyFloor} from './alpine-ground';

export type RangeMap = {
  id:string; name:string; subtitle:string; description:string; plates:Plate[];
  width:number; depth:number; step:number; corridor:number; relief:number;
  sky:number; fog:number; haze:number; ground:number; rock:number; vegetation:number;
};
function targets(distances:number[],sizes:number[],spread:number):Plate[]{
  return distances.map((yards,id)=>{
    const yaw=-spread+2*spread*id/(distances.length-1),d=yards*.9144;
    return {id,yards,x:Math.sin(yaw)*d,y:1.6,z:-Math.cos(yaw)*d,width:sizes[id]*.0254,height:sizes[id]*.0254,shape:id%2?'square':'round'};
  });
}
const desert=targets([100,300,500,700,1000],[8,12,18,24,30],.16);
[-.16,-.08,0,.07,.13].forEach((yaw,i)=>{desert[i].x=Math.sin(yaw)*desert[i].yards*.9144;desert[i].z=-Math.cos(yaw)*desert[i].yards*.9144;});
const alpine=targets([300,500,700,900,1100,1300,1500,1700,1900,2100,2300,2500],[16,20,24,30,36,40,44,48,52,56,60,66],.2);
for(const p of alpine)p.y=1.6+valleyFloor(-p.z);
export const MAPS:RangeMap[]=[
  {id:'mountain',name:'Granite Pass',subtitle:'ALPINE LONG RANGE',description:'Twelve plates beneath the snow line. Follow the valley to the 2,500-yard steel.',plates:alpine,width:2000,depth:2800,step:4,corridor:520,relief:240,sky:0xa8c9de,fog:0xb5cad5,haze:.00013,ground:0x7e886f,rock:0x727c7e,vegetation:0x344e42},
  {id:'canyon',name:'Redrock Canyon',subtitle:'SANDSTONE COUNTRY',description:'Ten plates through a sunlit canyon. Long shadows, red stone, and 1,500 yards of open ground.',plates:targets([200,350,500,650,800,950,1100,1250,1400,1500],[12,16,20,24,28,32,36,40,44,48],.22),width:1440,depth:1920,step:4,corridor:370,relief:150,sky:0xd3c8ac,fog:0xc5b49a,haze:.00024,ground:0xb08c62,rock:0xa66549,vegetation:0x77744c},
  {id:'meadow',name:'Highland Meadow',subtitle:'OPEN GRASSLAND',description:'Ten plates across rolling green foothills. A broad, clear range stretching to 1,200 yards.',plates:targets([100,200,300,400,500,600,750,900,1050,1200],[8,10,12,16,18,22,26,30,34,38],.3),width:1280,depth:1600,step:4,corridor:400,relief:55,sky:0xb8d5d9,fog:0xc2d0be,haze:.00025,ground:0x83955f,rock:0x858673,vegetation:0x536c3d},
  {id:'desert',name:'Dust Basin',subtitle:'HIGH DESERT RANGE',description:'Five plates. A thousand yards. One quiet moment before the ring.',plates:desert,width:700,depth:1400,step:2,corridor:180,relief:45,sky:0xc4d1cf,fog:0xc2c6b8,haze:.00048,ground:0x9c8b64,rock:0x94846a,vegetation:0x63684d},
];
export function getMap(id:string){return MAPS.find(m=>m.id===id)??MAPS[0];}
function initialMap(){
  if(typeof window==='undefined')return getMap('desert');
  const query=new URLSearchParams(location.search).get('map');
  if(query)return getMap(query);
  try{return getMap(localStorage.getItem('long-range-steel-map')||'mountain');}catch{return MAPS[0];}
}
export const ACTIVE_MAP=initialMap();
export const mapRange=(map:RangeMap)=>`${map.plates[0].yards.toLocaleString()}—${map.plates.at(-1)!.yards.toLocaleString()}`;

// This heightfield is shared by rendering and collision, on the same triangle grid.
const grounds=new Map<string,(x:number,z:number)=>number>();
export function groundFor(map:RangeMap){
  let ground=grounds.get(map.id);if(!ground)grounds.set(map.id,ground=makeGround(map));return ground;
}
function makeGround(map:RangeMap){
  const pads=map.plates.map(p=>({x:p.x,d:-p.z})),heights=new Map<number,number>();
  function raw(x:number,z:number){
    if(map.id==='mountain'){
      // Costly to work out, and asked for again and again.
      const key=(x/map.step+4096)*8192+z/map.step+4096;let h=heights.get(key);
      if(h===undefined)heights.set(key,h=alpineHeight(x,-z,pads));return h;
    }
    const base=-.12+.07*Math.sin(x*.23)*Math.sin(z*.11)+.04*Math.sin(z*.41+x*.17);
    let berm=0;
    for(const p of map.plates){const backX=map.id==='desert'?p.x:p.x*(1+11/(-p.z)),radius=map.id==='desert'?5:4;const dx=(x-backX)/radius,dz=(z-p.z+11)/radius;berm=Math.max(berm,5.5*Math.exp(-dx*dx-dz*dz));}
    const flank=Math.max(0,(Math.abs(x)-map.corridor)/250);
    const rear=Math.max(0,(-z-(map.id==='desert'?1150:map.depth-240))/650);
    const ridge=map.relief+(map.relief*.78)*Math.sin(z*.006)**2;
    return base+berm+Math.pow(flank,1.25)*ridge+rear*(80+50*Math.sin(x*.009)**2);
  }
  return (x:number,z:number)=>{
    const step=map.step,x0=Math.floor(x/step)*step,z0=Math.floor(z/step)*step,fx=(x-x0)/step,fz=(z-z0)/step;
    const a=raw(x0,z0),b=raw(x0+step,z0),c=raw(x0,z0+step),d=raw(x0+step,z0+step);
    return fx+fz<=1?a+(b-a)*fx+(c-a)*fz:d+(c-d)*(1-fx)+(b-d)*(1-fz);
  };
}

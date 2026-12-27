import {milPixels,scopeFov} from './ballistics';
import {RETICLES,type ReticleId} from './profiles';
import {brandedMarks} from './branded-reticles';
// Original vector drawing using published MIL-XT subtensions. Approximate lettering and outer layout.
// Reference: Nightforce MIL-XT reticle sheet REV 0923. All coordinates below are milliradians.
export const MIL_XT={line:.03,centerDiameter:.05,hashStep:.2,smallDot:.05,largeDot:.1};
export type ReticleMark = {kind:'line';x:number;y:number;x2:number;y2:number;width:number}|{kind:'dot';x:number;y:number;diameter:number}|{kind:'text';x:number;y:number;text:string;size:number};
export function reticleMarks(id:ReticleId):ReticleMark[] {
  const branded=brandedMarks(id);if(branded)return branded;
  const marks:ReticleMark[]=[];
  const line=(x:number,y:number,x2:number,y2:number,width=.03)=>marks.push({kind:'line',x,y,x2,y2,width});
  const dot=(x:number,y:number,diameter:number)=>marks.push({kind:'dot',x,y,diameter});
  const label=(x:number,y:number,text:string,size=.35)=>marks.push({kind:'text',x,y,text,size});
  const gap=id==='mil-xt'?.1:.15;
  line(-40,0,-gap,0);line(gap,0,40,0);line(0,-40,0,-gap);
  if(id==='mil-xt'){
    dot(0,0,MIL_XT.centerDiameter);
    // Floating dots interrupt the vertical line at every whole-mil elevation hold.
    for(let y=0;y<24;y++){line(0,y+.1,0,y+.9);dot(0,y+1,.05);}
    line(0,24.1,0,40);
    for(let n=1;n<=50;n++){
      const m=n/5,whole=n%5===0,length=whole?.3:.2;
      for(const s of [-1,1]){
        // Alternating above/below hashes distinguish 0.2/0.4 from 0.6/0.8.
        const up=whole||n%5<=2;line(s*m,up?-length:0,s*m,whole?length:up?0:length);
        if(whole)label(s*m,-.65,String(m),.32);
      }
      if(m<=5)line(-length,-m,whole?length:0,-m);
      if(!whole)line(0,m,n%5<=2?-.2:.2,m);
    }
    for(let y=1;y<=24;y++){
      const halfWidth=Math.min(10,Math.ceil(y/2));
      for(let n=-halfWidth*5;n<=halfWidth*5;n++)if(n!==0)dot(n/5,y,n%5===0?.1:.05);
      for(let x=-halfWidth;x<=halfWidth;x+=.5)dot(x,y+.5,.05);
      label(-halfWidth-.65,y+.12,String(y),y%2===0?.48:.32);label(halfWidth+.65,y+.12,String(y),y%2===0?.48:.32);
    }
    for(const s of [-1,1])line(s*12,0,s*40,0,.2);
  }else{
    line(0,gap,0,40);
    if(id==='mil-dot'){
      for(let n=1;n<=10;n++)for(const s of [-1,1]){dot(s*n,0,.2);dot(0,s*n,.2);if(n%2===0){label(s*n,-.55,String(n));label(.55,s*n+.12,String(n));}}
    }else{
      for(let n=1;n<=30;n++){const m=n/2,t=n%2===0?.15:.08;for(const s of [-1,1]){line(s*m,-t,s*m,t);line(-t,s*m,t,s*m);}if(n%4===0){label(m,-.5,String(m),.3);label(.5,m+.1,String(m),.3);}}
    }
  }
  return marks;
}
const CACHE=Object.fromEntries(RETICLES.map(r=>[r.id,reticleMarks(r.id)])) as Record<ReticleId,ReticleMark[]>;
export function drawReticle(ctx:CanvasRenderingContext2D,id:ReticleId,cx:number,cy:number,viewportHeight:number,zoom:number){
  const px=(m:number)=>milPixels(viewportHeight,scopeFov(zoom),m);
  ctx.save();ctx.strokeStyle='#101711';ctx.fillStyle='#101711';ctx.textAlign='center';ctx.textBaseline='middle';
  for(const m of CACHE[id]){
    if(m.kind==='line'){ctx.lineWidth=px(m.width);ctx.beginPath();ctx.moveTo(cx+px(m.x),cy+px(m.y));ctx.lineTo(cx+px(m.x2),cy+px(m.y2));ctx.stroke();}
    else if(m.kind==='dot'){ctx.beginPath();ctx.arc(cx+px(m.x),cy+px(m.y),px(m.diameter/2),0,Math.PI*2);ctx.fill();}
    else{ctx.font=`${px(m.size)}px Arial`;ctx.fillText(m.text,cx+px(m.x),cy+px(m.y));}
  }
  ctx.restore();
}

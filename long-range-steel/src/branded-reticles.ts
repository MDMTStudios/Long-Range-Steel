import type {ReticleId} from './profiles';
import type {ReticleMark} from './reticles';

// Dimensions in milliradians, transcribed from the linked manufacturer sheets.
// Undimensioned outer artwork and typefaces are drawn approximations; see RETICLE_SOURCES.md.
export const EBR_7C={center:.04,smallDot:.06,largeDot:.09,post:.5,whole:.5,half:.3,fine:.2};
export const PR2={center:.05,line:.03,break:.07,quarter:.25,whole:.5,smallTick:.12,smallDot:.03,largeDot:.05};
export const APRS6={line:.025,innerPost:.3,outerPost:.4,smallTick:.18,wholeTick:.35,majorTick:.55,center:.04,smallDot:.05,largeDot:.1};
export const MIL_R={line:.036,postOutline:.1,cross:1,whole:.8,half:.4,rulerLine:.029};

export function brandedMarks(id:ReticleId):ReticleMark[]|undefined{
  if(!['vortex-ebr-7c','leupold-pr2','athlon-aprs6','nightforce-mil-r'].includes(id))return;
  const marks:ReticleMark[]=[];
  const defaultWidth=id==='athlon-aprs6'?APRS6.line:id==='nightforce-mil-r'?MIL_R.line:.03;
  const line=(x:number,y:number,x2:number,y2:number,width=defaultWidth)=>marks.push({kind:'line',x,y,x2,y2,width});
  const dot=(x:number,y:number,diameter:number)=>marks.push({kind:'dot',x,y,diameter});
  const text=(x:number,y:number,value:number,size=.32)=>marks.push({kind:'text',x,y,text:String(value),size});
  const tickX=(x:number,span:number)=>line(x,-span/2,x,span/2);
  const tickY=(y:number,span:number)=>line(-span/2,y,span/2,y);

  if(id==='athlon-aprs6'){
    const d=APRS6;
    dot(0,0,d.center);for(const side of [-1,1])line(side*.2,0,side*8,0);
    line(0,-8,0,-.2);line(0,.2,0,10);
    for(let n=1;n<=40;n++){
      const m=n/5,span=n%10===0?d.majorTick:n%5===0?d.wholeTick:d.smallTick;
      for(const side of [-1,1])tickX(side*m,span);tickY(-m,span);
      if(n%20===0){text(-m,.7,m);text(m,.7,m);text(.65,-m,m);}
    }
    for(let n=1;n<=50;n++){const m=n/5;tickY(m,n%10===0?d.majorTick:n%5===0?d.wholeTick:d.smallTick);}
    const widths=[1,2,2,2,3,3,3,4,4,4];
    for(let y=1;y<=10;y++){
      for(let n=-widths[y-1]*5;n<=widths[y-1]*5;n++)if(n!==0)dot(n/5,y,n%5===0?d.largeDot:d.smallDot);
      if(y%2===0)text(-widths[y-1]-.5,y,y,.4);
    }
    for(const side of [-1,1]){line(side*8.5,0,side*9.4,0,d.innerPost);line(side*9.4,0,side*60,0,d.outerPost);}
    line(0,10.5,0,11.4,d.innerPost);line(0,11.4,0,60,d.outerPost);
  }

  if(id==='vortex-ebr-7c'){
    const d=EBR_7C;
    dot(0,0,d.center);for(const side of [-1,1])line(side*.15,0,side*8,0);
    line(0,-10,0,-.15);line(0,.15,0,10);line(0,-60,0,-10.5);
    for(const side of [-1,1]){
      // Inner windage: 0.2 above, whole/half-mil landmarks below.
      for(let n=1;n<=20;n++)line(side*n/5,-d.fine,side*n/5,0);
      for(let n=1;n<=8;n++)line(side*n/2,0,side*n/2,n%2===0?d.whole:d.half);
      for(let n=41;n<=80;n++){const m=n/10;tickX(side*m,n%10===0?d.whole:n%5===0?d.half:d.fine);}
      for(const n of [1,2,3,4,6,8])text(side*n,-.75,n);
      line(side*9,0,side*60,0,d.post);tickX(side*10,1);
    }
    for(let n=1;n<=20;n++)tickY(n/2,n%2===0?d.whole:d.half);
    for(let n=1;n<=8;n++)tickY(-n/2,n%2===0?d.whole:d.half);
    for(let n=41;n<=100;n++)tickY(-n/10,n%10===0?d.whole:n%5===0?d.half:d.fine);
    for(let n=2;n<=10;n+=2)text(.5,-n,n);
    for(let y=1;y<=10;y++){
      const width=1+Math.ceil(y/2);
      for(let n=-width*5;n<=width*5;n++)if(n!==0)dot(n/5,y,n%5===0?d.largeDot:d.smallDot);
      text(-width-.3,y,y);text(width+.3,y,y);
    }
    line(0,11,0,60,d.post);
  }

  if(id==='leupold-pr2'){
    const d=PR2;
    dot(0,0,d.center);
    // Each dash ends 0.035 mil short of the adjacent tick, leaving a 0.07 mil break.
    const dashedX=(from:number,to:number,y:number)=>{
      for(let n=Math.round(from*4);n<Math.round(to*4);n++)line(n/4+d.break/2,y,(n+1)/4-d.break/2,y);
    };
    const dashedY=(from:number,to:number)=>{
      for(let n=Math.round(from*2);n<Math.round(to*2);n++)line(0,n/2+d.break/2,0,(n+1)/2-d.break/2);
    };
    for(const side of [-1,1]){
      const from=side<0?-10:.25,to=side<0?-.25:10;dashedX(from,to,0);
      for(let n=2;n<=40;n++){
        const m=n/4;
        if(n%4===0)tickX(side*m,d.whole);
        else line(side*m,0,side*m,n%2===0?-d.smallTick:d.smallTick);
      }
      // Fine ruler replaces the broken quarter-mil section from 3 to 4 mil.
      line(side*3,0,side*4,0);
      for(let n=31;n<40;n++)line(side*n/10,-.25,side*n/10,0);
      for(let n=2;n<=10;n+=2)text(side*n,.55,n);
      line(side*12.8,0,side*60,0,.5);
      // A simple tapered post outside the dimensioned measuring scales.
      line(side*10.3,0,side*12.8,-.25);line(side*10.3,0,side*12.8,.25);
    }
    dashedY(-2,-.5);dashedY(.5,44);
    for(let n=-4;n<=88;n++)if(n!==0){const y=n/2;tickY(y,n%2===0?.5:.25);}
    line(0,3,0,4);for(let n=31;n<40;n++)line(0,n/10,.12,n/10);
    for(let y=1;y<=10;y++){
      const width=Math.ceil(y/2);
      if(y%2===1){for(let n=-width*2;n<=width*2;n++)if(n!==0)dot(n/2,y,n%2===0?d.largeDot:d.smallDot);}
      else{
        dashedX(-width,width,y);
        for(let n=-width*4;n<=width*4;n++)if(n!==0){const x=n/4;if(n%4===0)line(x,y-.25,x,y+.25);else line(x,y,x,y+(n%2===0?-.12:.12));}
        text(-width-.5,y,y,.4);text(width+.5,y,y,.4);
      }
    }
    for(let n=12;n<=44;n+=2)text(1.5,n,n,.4);
  }

  if(id==='nightforce-mil-r'){
    const d=MIL_R;
    line(-.5,0,.5,0);line(0,-.5,0,.5);
    // Floating segments between 0.5 mil reference positions, as on the F1 sheet.
    for(let n=1;n<10;n++)for(const side of [-1,1])line(side*(n/2+.05),0,side*((n+1)/2-.05),0);
    for(let n=-10;n<30;n++)if(n!==-1&&n!==0)line(0,n/2+.05,0,(n+1)/2-.05);
    for(let n=2;n<=10;n++)for(const side of [-1,1]){
      // Only the first and last whole marks cross the line. The rest hang below it, half as long as on the elevation line.
      const x=side*n/2;if(n===2||n===10)tickX(x,1);else if(n!==9)line(x,0,x,(n%2===0?d.whole:d.half)/2);
      if(n%4===0)text(x,-.75,n/2,.28);
    }
    for(let n=-10;n<=30;n++)if(Math.abs(n)>1&&n!==-9&&n!==29){const y=n/2;tickY(y,y===15?2:Math.abs(y)===1||y===-5?d.cross:n%2===0?d.whole:d.half);if(y>0&&n%4===0)text(-1.0,y,y,.28);}
    // 0.2 mil marks (P on the sheet) in the outer 4–5 mil windage sectors, where the line is unbroken.
    for(const side of [-1,1]){line(side*4,0,side*5,0);for(let n=21;n<25;n++)line(side*n/5,0,side*n/5,d.half/2);}
    line(0,-5,0,-4);line(0,14,0,15);
    // Between 14 and 15 mil: even tenths to the left, odd tenths to the right.
    for(let n=141;n<150;n++)line(0,n/10,n%2?d.half/2:-d.half/2,n/10);
    // Offset inverted-T ruler: two mil wide and two high. Its placement follows F1 art.
    const rx=3.5,ry=3;
    line(rx-1,ry,rx+1,ry,d.rulerLine);line(rx,ry,rx,ry-2,d.rulerLine);
    for(let n=-10;n<=10;n++){const length=n%10===0?.28:n%2===0?.15:.08;line(rx+n/10,ry-length,rx+n/10,ry+length,d.rulerLine);}
    for(let n=1;n<=20;n++)line(rx,ry-n/10,rx+(n%10===0?.4:n%2===0?.2:.1),ry-n/10,d.rulerLine);
    text(rx,ry+.45,0,.2);text(rx-1,ry+.45,1,.2);text(rx+1,ry+.45,1,.2);text(rx+.65,ry-1,1,.2);text(rx+.65,ry-2,2,.2);
    // Outline arrow posts, nominal 0.5 mil span, with 0.10 mil edge thickness.
    for(const side of [-1,1]){
      line(side*5.2,0,side*6,-.25,d.postOutline);line(side*5.2,0,side*6,.25,d.postOutline);
      line(side*6,-.25,side*10,-.25,d.postOutline);line(side*6,.25,side*10,.25,d.postOutline);line(side*10,0,side*60,0,.5);
    }
    line(0,15.2,-.25,16,d.postOutline);line(0,15.2,.25,16,d.postOutline);
    line(-.25,16,-.25,20,d.postOutline);line(.25,16,.25,20,d.postOutline);line(0,20,0,60,.5);
  }
  return marks;
}

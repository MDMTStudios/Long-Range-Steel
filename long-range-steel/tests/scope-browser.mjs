// Measures the scope in the finished picture: sizes in pixels, not the numbers the code meant to draw.
import {chromium} from '@playwright/test';
import { off, training } from './menu.mjs';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL||'msedge',args:['--enable-webgl','--enable-unsafe-swiftshader','--force_high_performance_gpu']});
const page=await browser.newPage({viewport:{width:1440,height:960},deviceScaleFactor:2}),errors=[],report={reticle:[],parallax:[]};
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
await page.addInitScript(()=>{HTMLElement.prototype.requestPointerLock=()=>Promise.reject(new DOMException('Unavailable'));});
const YARD=.9144,EYE=1.6,CX=1440,CY=960; // Centre in device pixels.
const state=()=>page.evaluate(()=>window.__steel.state());
const settle=()=>page.evaluate(()=>new Promise(r=>{let n=0;const f=()=>++n>4?r():requestAnimationFrame(f);f();}));
/** Brightness of a row (or column) of the finished picture through the centre. */
async function line({row=CY,overlay=false,column=false}={}){
  await page.addStyleTag({content:'.probe header,.probe #play-hud,.probe #fire-button,.probe #toast,.probe .grain,.probe #speed{display:none!important}.no-reticle #optic{visibility:hidden}'});
  await page.evaluate(o=>{document.body.classList.add('probe');document.body.classList.toggle('no-reticle',!o);},overlay);
  await settle();const png=(await page.screenshot()).toString('base64');
  return page.evaluate(async([png,row,column])=>{
    const i=new Image();i.src='data:image/png;base64,'+png;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);
    const d=column?x.getImageData(row,0,1,i.height).data:x.getImageData(0,row,i.width,1).data;return Array.from({length:d.length/4},(_,k)=>Math.min(d[k*4],d[k*4+1],d[k*4+2]));
  },[png,row,column]);
}
/** Edges of the white plate around the centre, to a fraction of a pixel. */
function plateEdges(v,centre){
  // The brightest thing here is the plate; its aiming dot and the bank behind it are darker.
  const near=v.slice(centre-90,centre+91).sort((a,b)=>b-a),inside=near[5];
  const edge=dir=>{
    let i=centre;for(let k=0;k<90;k++)if(v[centre+dir*k]>inside*.92)i=centre+dir*k;
    const outside=v[i+dir*4],half=(inside+outside)/2;while(v[i]>half)i+=dir;
    const last=i-dir;return last+dir*(v[last]-half)/(v[last]-v[i]);
  };
  return [edge(-1),edge(1)];
}
const angle=(a,b)=>Math.acos(a.reduce((s,x,i)=>s+x*b[i],0)/Math.hypot(...a)/Math.hypot(...b))*1000;
try{
  await page.goto((process.env.TEST_URL||'http://127.0.0.1:5173')+'/?test=1&map=mountain');await page.waitForFunction(()=>window.__steel?.state().solution,{},{timeout:60000});
  await training(page);await off(page,'sway');await page.locator('#wind-mode').selectOption('steady');await page.locator('#begin').click();await page.waitForFunction(()=>!window.__steel.state().paused);
  // Zero stop, turns and the parallax knob.
  for(let i=0;i<8;i++)await page.keyboard.press('ArrowDown');
  assert.equal((await state()).aim.elevation,-.5,'zero stop');assert.match(await page.locator('#toast').innerText(),/zero stop/i);
  await page.evaluate(()=>window.__steel.setAim({elevation:11.9}));await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowUp');
  assert.equal(await page.locator('#turn').innerText(),'TURN 2 · 0.1');
  await page.evaluate(()=>window.__steel.setFocus(300));await page.keyboard.press('KeyE');assert.equal((await state()).focus,400);await page.keyboard.press('KeyQ');assert.equal((await state()).focus,300);await page.evaluate(()=>window.__steel.setFocus(250));await page.keyboard.press('KeyE');assert.equal((await state()).focus,300,'from between two marks to the next one');await page.evaluate(()=>window.__steel.setFocus(250));await page.keyboard.press('KeyQ');assert.equal((await state()).focus,200);for(let i=0;i<4;i++)await page.keyboard.press('KeyQ');assert.equal((await state()).focus,100,'100 yards is the nearest mark');await page.evaluate(()=>window.__steel.setFocus(300));
  await page.keyboard.press('Space');for(let i=0;i<13;i++)await page.mouse.wheel(0,-1);assert.equal((await state()).zoom,25);
  const plates=[[0,300,16],[2,700,24],[4,1100,36],[8,1900,52]];
  const aimAt=async(id,focus,eye)=>{await page.evaluate(([id,focus,eye])=>{const s=window.__steel;s.setAim({...s.sightAt(id),elevation:0,windage:0});s.setFocus(focus);s.setEye(eye);},[id,focus,eye]);return page.evaluate(id=>window.__steel.sightAt(id),id);};
  for(const zoom of [25,12]){
    while((await state()).zoom>zoom)await page.mouse.wheel(0,1);
    // Marks 1 mil apart on the reticle: dark lines just above the horizontal one, where the long ticks reach.
    await aimAt(0,300,{x:0,y:0,back:0});
    const perMil=await page.evaluate(()=>{const s=window.__steel.state();return innerHeight*devicePixelRatio/2/Math.tan(2*Math.atan(Math.tan(window.__steel.fov()*Math.PI/360))/2)/1000;});
    const row=CY-Math.round(perMil*.17),v=await page.evaluate(([row])=>{const c=document.getElementById('optic'),d=c.getContext('2d').getImageData(0,row,c.width,1).data;return Array.from({length:c.width},(_,i)=>d[i*4+3]);},[row]);
    const ticks=[];for(let i=1;i<v.length-1;i++)if(Math.abs(i-CX)<perMil*5.4&&v[i]>90&&v[i]>=v[i-1]&&v[i]>v[i+1]){const w=v[i-1]+v[i]+v[i+1];ticks.push((v[i-1]*(i-1)+v[i]*i+v[i+1]*(i+1))/w);}
    const wide=ticks.filter(t=>Math.abs((t-CX)/perMil-Math.round((t-CX)/perMil))<.06),span=(wide.at(-1)-wide[0]),mils=Math.round(span/perMil),reticle=span/mils;
    assert.ok(mils>=8,`found ${wide.length} marks over ${mils} mil`);
    for(const [id,yards,inches] of plates){
      await aimAt(id,yards,{x:0,y:0,back:0});const [a,b]=plateEdges(await line(),CX),s=await page.evaluate(id=>window.__steel.plate(id),id);
      const half=inches*.0254/2,truth=angle([s.x-half,s.y-EYE,s.z],[s.x+half,s.y-EYE,s.z]),seen=(b-a)/reticle;
      report.reticle.push({zoom,yards,trueMil:+truth.toFixed(3),onReticle:+seen.toFixed(3),pixels:+(b-a).toFixed(1),centreOffPixels:+((a+b)/2+.5-CX).toFixed(2)});
      assert.ok(Math.abs(b-a-truth*reticle)<1.6,`${zoom}x ${yards} yd: ${seen} mil on the reticle, really ${truth}`);assert.ok(Math.abs((a+b)/2+.5-CX)<1.2,`${yards} centred ${(a+b)/2}`);
    }
    if(zoom===25){
      // True field: the picture's width in mils against the published 4.92 ft at 100 yd.
      const field=2*(await state()).eyepiece*2/reticle,published=2*Math.atan(4.92/600)*1000;report.fieldMil={seen:+field.toFixed(2),published:+published.toFixed(2)};
      assert.ok(Math.abs(field/published-1)<.02,`field ${field} vs ${published}`);
      // Parallax: focus at 300 yd, look at 1,100 yd through a spot 14 mm right of the lens centre.
      const eye={x:.56,y:0,back:0};
      for(const [id,yards,focus] of [[4,1100,300],[4,1100,1100],[0,300,1100]]){
        await aimAt(id,focus,eye);const [a,b]=plateEdges(await line(),CX),moved=((a+b)/2+.5-CX)/reticle,expected=-.014*(1/(yards*YARD)-1/(focus*YARD))*1000*-1;
        report.parallax.push({yards,focus,movedMil:+moved.toFixed(4),expectedMil:+(-expected).toFixed(4)});
        assert.ok(Math.abs(moved+expected)<.02,`parallax ${yards} focused ${focus}: moved ${moved}, expected ${-expected}`);
      }
      // Blur and scope shadow.
      const steep=v=>{let m=0;for(let i=CX-160;i<CX+160;i++)m=Math.max(m,Math.abs(v[i+1]-v[i]));return m;};
      await aimAt(4,1100,{x:0,y:0,back:0});const sharp=steep(await line());await aimAt(4,150,{x:0,y:0,back:0});const soft=steep(await line());assert.ok(soft<sharp*.5,`blur ${soft} vs ${sharp}`);
      await aimAt(4,1100,{x:3,y:0,back:0});const shaded=await line();
      await aimAt(4,1100,{x:0,y:0,back:30});const ring=await line();const r=(await state()).eyepiece*2,mean=(v,at)=>v.slice(at-20,at+20).reduce((s,x)=>s+x)/40;
      assert.ok(mean(ring,Math.round(CX-r*.93))<8&&mean(ring,Math.round(CX+r*.93))<8&&mean(ring,CX+120)>60,'black ring when the eye is too far back');assert.ok(mean(shaded,CX+120)<30,'dark when the eye is far off to one side');
      await page.evaluate(()=>window.__steel.setEye());
    }
  }
  await page.evaluate(()=>document.body.classList.remove('probe','no-reticle'));
  await aimAt(4,1100,{x:1.2,y:.5,back:14});await settle();await page.screenshot({path:'screenshots/27-scope-shadow.png'});await page.evaluate(()=>window.__steel.setEye());
  await aimAt(4,1100);await page.screenshot({path:'screenshots/28-scope-1100.png'});await page.keyboard.press('Space');await settle();await page.screenshot({path:'screenshots/29-granite-pass.png'});
  // A phone may take the graphics card away and give it back: the picture must be the same afterwards.
  const picture=async()=>page.evaluate(async png=>{const i=new Image();i.src='data:image/png;base64,'+png;await i.decode();const c=document.createElement('canvas');c.width=96;c.height=64;const x=c.getContext('2d');x.drawImage(i,0,0,96,64);return [...x.getImageData(0,0,96,64).data];},(await page.screenshot()).toString('base64'));
  const whole=await picture();
  await page.evaluate(()=>new Promise(r=>{const w=document.querySelector('#world'),x=w.getContext('webgl2').getExtension('WEBGL_lose_context');w.addEventListener('webglcontextrestored',()=>setTimeout(r,500));x.loseContext();setTimeout(()=>x.restoreContext(),300);}));
  await settle();const back=await picture();report.contextLossDifference=+(whole.reduce((s,v,i)=>s+Math.abs(v-back[i]),0)/whole.length).toFixed(2);
  await page.screenshot({path:'screenshots/30-after-context-loss.png'});assert.ok(report.contextLossDifference<3,'picture after losing the graphics context: '+report.contextLossDifference);
  // Speed and memory.
  await page.locator('body').press('KeyH');const fps=async()=>page.evaluate(()=>new Promise(r=>{let n=0;const t=performance.now(),f=()=>{n++;const d=performance.now()-t;d>2500?r(n*1000/d):requestAnimationFrame(f);};f();}));
  report.graphics=await page.evaluate(()=>{const g=document.createElement('canvas').getContext('webgl2',{powerPreference:'high-performance'}),e=g.getExtension('WEBGL_debug_renderer_info');return g.getParameter(e.UNMASKED_RENDERER_WEBGL);});
  report.openView={fps:Math.round(await fps()),...(await state()).stats};await page.keyboard.press('Space');report.scopeView={fps:Math.round(await fps()),...(await state()).stats};
  report.scriptMegabytes=await page.evaluate(()=>Math.round(performance.memory.usedJSHeapSize/1e6));
  assert.ok(report.openView.megabytes<700&&report.scopeView.megabytes<700,'graphics memory');assert.deepEqual(errors,[]);
  report.passed=true;await writeFile('screenshots/scope-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,1));
}catch(e){await page.screenshot({path:'screenshots/scope-failure.png'});console.log(JSON.stringify(report),errors);throw e;}
finally{await browser.close();}

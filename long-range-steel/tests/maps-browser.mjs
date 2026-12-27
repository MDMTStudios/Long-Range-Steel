import {chromium} from '@playwright/test';
import { off, training } from './menu.mjs';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL||'msedge',args:['--enable-webgl','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1440,height:960}}),errors=[],checked=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
await page.addInitScript(()=>{HTMLElement.prototype.requestPointerLock=()=>Promise.reject(new DOMException('Unavailable in embedded preview'));});
const state=()=>page.evaluate(()=>window.__steel.state());
const ready=()=>page.waitForFunction(()=>window.__steel?.state().ready&&window.__steel.state().solution,{}, {timeout:60000});
try{
  await page.goto((process.env.TEST_URL||'http://127.0.0.1:5173')+'/?test=1');await ready();await training(page);
  assert.equal((await state()).map,'mountain','new visitors start in the mountain range');
  for(const [id,count,max] of [['mountain',12,2500],['canyon',10,1500],['meadow',10,1200]]){
    if((await state()).map!==id){await page.selectOption('#map-select',id);await page.waitForURL('**map='+id);await ready();}
    const s=await state();assert.equal(s.targetCount,count);assert.equal(s.maxYards,max);
    assert.equal(await page.locator('#target-buttons button').count(),count);
    await page.screenshot({path:`screenshots/map-${id}-menu.png`});
    await off(page,'sway','spread');await page.locator('#wind-mode').selectOption('steady');await page.locator('#challenge').click();await page.locator('#begin').click();
    await page.waitForFunction(()=>!window.__steel.state().paused);
    await page.screenshot({path:`screenshots/map-${id}-overview.png`});
    await page.locator(`[data-target="${count-1}"]`).click();
    await page.waitForFunction(n=>window.__steel.state().selected===n&&!!window.__steel.state().solution,count-1);
    assert.equal(await page.locator('#range-distance').innerText(),max.toLocaleString('en-US'));
    await page.keyboard.press('BracketLeft');assert.equal((await state()).selected,count-2);
    await page.keyboard.press('BracketRight');await page.waitForFunction(()=>!!window.__steel.state().solution);
    await page.evaluate(n=>{const s=window.__steel.state();window.__steel.setAim({...window.__steel.sightAt(n),elevation:Math.round(s.solution.elevation*10)/10,windage:Math.round(s.solution.windage*10)/10});},count-1);
    const before=(await state()).aim.elevation;
    await page.keyboard.press('ArrowUp');assert.ok(Math.abs((await state()).aim.elevation-before-.1)<1e-6);
    await page.keyboard.press('ArrowDown');assert.ok((await page.locator('#elevation').innerText()).includes(before.toFixed(1)));
    await page.keyboard.press('Space');
    for(let i=0;i<13;i++)await page.mouse.wheel(0,-1);
    await page.keyboard.press('KeyF');
    await page.waitForFunction(()=>window.__steel.state().shots===1&&window.__steel.state().effectCount>0);
    await page.screenshot({path:`screenshots/map-${id}-flight.png`});
    await page.waitForFunction(()=>window.__steel.state().hits===1,{}, {timeout:30000});
    const hit=await state();assert.equal(hit.impact.plate.yards,max);assert.equal(hit.flightCount,1,'sound has not returned at impact');
    await page.keyboard.press('KeyV');await page.screenshot({path:`screenshots/map-${id}-far-hit.png`});
    await page.waitForFunction(()=>window.__steel.state().flightCount===0&&window.__steel.state().effectCount===0,{}, {timeout:30000});
    assert.ok((await page.locator('#challenge-progress').innerText()).includes(`1 / ${count} PLATES`));
    await page.keyboard.press('Escape');await page.waitForFunction(()=>window.__steel.state().paused);
    checked.push({map:id,targets:count,farthest:max,hit:true,tracer:true,delayedSound:true,fallbackFiring:true});
  }
  await page.reload();await ready();assert.equal((await state()).map,'meadow');await training(page);
  await page.selectOption('#map-select','mountain');await page.waitForURL('**map=mountain');await ready();
  await page.setViewportSize({width:820,height:900});await page.screenshot({path:'screenshots/map-mountain-narrow.png'});
  assert.equal(await page.locator('#map-select').isVisible(),true);assert.equal(await page.locator('#begin').isVisible(),true);
  assert.deepEqual(errors,[]);
  const report={passed:true,checked,errors};await writeFile('screenshots/maps-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}catch(e){await page.screenshot({path:'screenshots/maps-failure.png'});console.log(await state().catch(()=>null),errors);throw e;}
finally{await browser.close();}

import { chromium } from '@playwright/test';
import { off, settings, training, wind } from './menu.mjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

// Start Vite separately. Use BROWSER_CHANNEL=msedge for an installed Edge browser.
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_CHANNEL?{channel:process.env.BROWSER_CHANNEL}:{}),args:['--enable-webgl','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1440,height:960},deviceScaleFactor:1});
const errors=[],warnings=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(m.type()==='warning')warnings.push(m.text());});
await mkdir('screenshots',{recursive:true});
const state=()=>page.evaluate(()=>window.__steel.state());
const wait=fn=>page.waitForFunction(fn,{},{timeout:30000});
const trigger=async()=>{await page.mouse.down();await page.mouse.up();};
try {
  await page.goto((process.env.TEST_URL||'http://127.0.0.1:5173')+'/?test=1&map=desert');
  await page.waitForFunction(()=>window.__steel?.state().ready&&window.__steel?.state().solution,{}, {timeout:60000});
  await training(page);await page.screenshot({path:'screenshots/01-range-menu.png'});
  await off(page,'sway','spread');await wind(page,'steady');await page.locator('#challenge').click();
  await page.locator('#begin').click();await wait(()=>!window.__steel.state().paused);
  assert.equal(await page.evaluate(()=>!!document.pointerLockElement),true,'pointer lock acquired');
  await page.keyboard.press('Space');await page.mouse.wheel(0,-300);await page.keyboard.press('ArrowLeft');
  assert.equal((await state()).zoom,13);assert.equal((await state()).scoped,true);assert.equal((await state()).aim.windage,-.1);
  await trigger();
  await wait(()=>window.__steel.state().hits===1&&window.__steel.state().flightCount===0);
  await page.screenshot({path:'screenshots/02-scope-hit.png'});
  await page.keyboard.press('KeyV');assert.equal((await state()).review,true);
  await page.screenshot({path:'screenshots/03-shot-review.png'});
  await page.waitForTimeout(1400);
  // Visible fine-aim control causes a deliberate miss.
  await page.keyboard.down('KeyL');await page.waitForTimeout(2200);await page.keyboard.up('KeyL');
  await trigger();await wait(()=>window.__steel.state().misses===1&&window.__steel.state().flightCount===0);
  await page.waitForTimeout(1400);await page.keyboard.press('KeyR');await wait(()=>window.__steel.state().ammo===5);
  await page.keyboard.press('Escape');await wait(()=>window.__steel.state().paused);
  assert.equal(await page.evaluate(()=>!!document.pointerLockElement),false,'pointer released');
  const t=(await state()).clock;await page.waitForTimeout(250);assert.equal((await state()).clock,t,'pause freezes simulation');
  await settings(page,'conditions',async()=>{
  await page.locator('#wind-speed').fill('10');await page.locator('#wind-speed').dispatchEvent('change');
  await page.locator('#wind-direction').selectOption('270');await page.locator('#temperature').fill('25');await page.locator('#temperature').dispatchEvent('change');
  await page.locator('#pressure').fill('950');await page.locator('#pressure').dispatchEvent('change');
  await page.locator('#humidity').fill('55');await page.locator('#humidity').dispatchEvent('change');
  });
  assert.equal((await state()).conditions.windDeg,270);
  await page.locator('#begin').click();await wait(()=>!window.__steel.state().paused);
  // The opt-in test bridge sets exact sight direction only. All turret operations use real key events.
  for(let id=1;id<5;id++) {
    await page.keyboard.press(`Digit${id+1}`);await wait(()=>!!window.__steel.state().solution);
    await page.evaluate(id=>window.__steel.setAim(window.__steel.sightAt(id)),id);
    const s=await state();const e=Math.round(s.solution.elevation*10),w=Math.round(s.solution.windage*10);
    for(let n=0;n<Math.abs(e);n++)await page.keyboard.press(e>0?'ArrowUp':'ArrowDown');
    for(let n=0;n<Math.abs(w);n++)await page.keyboard.press(w>0?'ArrowRight':'ArrowLeft');
    await page.keyboard.press('ShiftLeft');await trigger();
    await page.waitForFunction(id=>window.__steel.state().hitPlates.includes(id)&&window.__steel.state().flightCount===0,id,{timeout:30000});await page.waitForTimeout(1400); // The bolt cycles before the next shot.
  }
  assert.equal((await state()).hitPlates.length,5);
  await page.screenshot({path:'screenshots/04-thousand-yards.png'});
  await page.keyboard.press('Escape');await wait(()=>window.__steel.state().paused);await page.locator('#restart').click();
  await wait(()=>!window.__steel.state().paused);const restarted=await state();assert.equal(restarted.shots,0);assert.equal(restarted.hits,0);assert.equal(restarted.ammo,5);assert.equal(restarted.aim.elevation,0);
  await page.screenshot({path:'screenshots/05-supported-rifle.png'});
  await page.keyboard.press('Escape');await page.reload();await wait(()=>window.__steel?.state().ready);assert.equal((await state()).conditions.windMph,10);assert.equal(await page.locator('#sway').isChecked(),false);
  assert.deepEqual(errors,[],'browser errors');
  const report={passed:true,checked:['startup','WebAssembly initialization','mouse capture/release','scope','zoom','turrets','hit','deliberate miss','reload','pause freezes clock','weather controls','all five plates','challenge completion','review','restart','saved preferences'],errors,warnings};
  await writeFile('screenshots/browser-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}catch(e){await page.screenshot({path:'screenshots/test-failure.png'});console.log('STATE',await state().catch(()=>null),'ERRORS',errors);throw e;}finally{await browser.close();}

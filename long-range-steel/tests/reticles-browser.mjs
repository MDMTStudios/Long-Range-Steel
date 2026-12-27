import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL||'msedge',args:['--enable-webgl','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1440,height:960}}),errors=[],checks=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
await page.addInitScript(()=>{HTMLElement.prototype.requestPointerLock=()=>Promise.reject(new DOMException('Embedded preview'));});
const ready=()=>page.waitForFunction(()=>window.__steel?.state().ready&&window.__steel.state().solution,{}, {timeout:60000});
const state=()=>page.evaluate(()=>window.__steel.state());
try{
  await page.goto((process.env.TEST_URL||'http://127.0.0.1:5173')+'/?test=1&map=desert');await ready();await page.locator('#sway').uncheck();await page.locator('#spread').uncheck();await page.locator('#wind-mode').selectOption('steady');
  const previews=new Set();
  for(const [id,brand] of [['vortex-ebr-7c','Vortex'],['leupold-pr2','Leupold'],['athlon-aprs6','Athlon'],['nightforce-mil-r','Nightforce']]){
    await page.locator('#equipment-button').click();
    assert.equal(await page.locator('#reticle-select option').count(),7);
    await page.locator('#reticle-select').selectOption(id);
    assert.ok((await page.locator('#reticle-select option:checked').innerText()).includes(brand));
    assert.ok((await page.locator('#reticle-source a').getAttribute('href')).startsWith('https://'));
    assert.ok(await page.locator('#reticle-dimensions dt').count()>=4);
    previews.add(await page.locator('#reticle-preview').evaluate(c=>c.toDataURL()));
    await page.locator('#reticle-preview').screenshot({path:`screenshots/reticle-${id}-detail.png`});
    await page.screenshot({path:`screenshots/reticle-${id}-workbench.png`});
    await page.locator('#profile-name').fill('Saved '+id);await page.locator('#save-setup').click();
    await page.locator('#apply-loadout').click();await page.locator('#equipment-dialog').waitFor({state:'hidden'});
    assert.equal((await state()).loadout.reticle,id);
    assert.ok((await page.locator('#reticle-label').innerText()).includes(brand));
    await page.locator('#begin').click();await page.waitForFunction(()=>!window.__steel.state().paused);
    if(!(await state()).scoped)await page.keyboard.press('Space');
    await page.evaluate(()=>{const s=window.__steel.state();window.__steel.setAim({...window.__steel.sightAt(0),elevation:Math.round(s.solution.elevation*10)/10,windage:Math.round(s.solution.windage*10)/10});});
    for(let i=0;i<25;i++)await page.mouse.wheel(0,-1);
    await page.waitForFunction(()=>window.__steel.state().zoom===25);
    await page.screenshot({path:`screenshots/reticle-${id}-scope.png`});
    const before=(await state()).hits;
    await page.keyboard.press('KeyF');await page.waitForFunction(n=>window.__steel.state().hits===n+1,before);
    await page.waitForFunction(()=>window.__steel.state().flightCount===0&&document.getElementById('shot-status').textContent==='READY');
    await page.keyboard.press('Escape');await page.reload();await ready();
    assert.equal((await state()).loadout.reticle,id,'active choice persists');
    await page.locator('#equipment-button').click();
    const values=await page.locator('#saved-select option').allTextContents();assert.ok(values.some(v=>v==='Saved '+id));
    await page.locator('#equipment-close').click();
    checks.push({id,selection:true,source:true,dimensions:true,scope:true,hit:true,persistence:true});
  }
  assert.equal(previews.size,4,'all new patterns produce different previews');
  await page.setViewportSize({width:860,height:900});await page.locator('#equipment-button').click();
  assert.equal(await page.locator('#equipment-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await page.screenshot({path:'screenshots/reticle-compact-workbench.png'});
  assert.deepEqual(errors,[]);
  const report={passed:true,checks,errors};await writeFile('screenshots/reticles-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}catch(e){await page.screenshot({path:'screenshots/reticles-failure.png'});console.log(await state().catch(()=>null),errors);throw e;}finally{await browser.close();}

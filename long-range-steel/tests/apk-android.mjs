// Plays the installed APK on a running Android emulator with Android's own touch input.
// Page state is read through WebView debugging, which only debuggable Android builds (such as emulators) allow for this app.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const serial = process.env.ANDROID_SERIAL || 'emulator-5580', app = 'com.longrange.steel', port = 9333;
const program = join(process.env.ANDROID_HOME || join(process.env.LOCALAPPDATA, 'Android', 'Sdk'), 'platform-tools', 'adb.exe');
const adb = (...args) => execFileSync(program, ['-s', serial, ...args], { maxBuffer: 1 << 26 });
const shell = (...args) => adb('shell', ...args).toString().trim(), wait = ms => new Promise(r => setTimeout(r, ms));
mkdirSync('screenshots', { recursive: true });
const shot = name => writeFileSync(`screenshots/${name}.png`, adb('exec-out', 'screencap', '-p'));

let socket, next = 0;
async function connect() {
  socket?.close();
  let pid = ''; for (let i = 0; i < 40 && !pid; i++) { try { pid = shell('pidof', app); } catch { /* Not started. */ } await wait(250); }
  adb('forward', `tcp:${port}`, `localabstract:webview_devtools_remote_${pid}`);
  for (let i = 0; i < 40; i++) {
    try {
      const [page] = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      socket = new WebSocket(page.webSocketDebuggerUrl);
      await new Promise((ok, bad) => { socket.onopen = ok; socket.onerror = bad; }); return;
    } catch { await wait(250); }
  }
  throw new Error('No WebView to connect to');
}
const send = (method, params) => new Promise((ok, bad) => {
  const id = ++next, timer = setTimeout(() => bad(new Error('No answer: ' + method)), 15000);
  const listen = e => { const m = JSON.parse(e.data); if (m.id !== id) return; clearTimeout(timer); socket.removeEventListener('message', listen); m.error ? bad(new Error(m.error.message)) : ok(m.result); };
  socket.addEventListener('message', listen); socket.send(JSON.stringify({ id, method, params }));
});
const js = async expression => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; };
async function until(expression, label = expression) { for (let i = 0; i < 80; i++) { if (await js(expression).catch(() => false)) return; await wait(250); } throw new Error('Timed out: ' + label); }
const S = '__steel.state()';
async function tap(selector) {
  const [x, y] = await js(`(()=>{const b=document.querySelector('${selector}').getBoundingClientRect();return [(b.x+b.width/2)*devicePixelRatio,(b.y+b.height/2)*devicePixelRatio].map(Math.round)})()`);
  shell('input', 'tap', String(x), String(y));
}
/** Turns the virtual phone a quarter at a time until the page has the wanted shape. */
async function turn(shape) { for (let i = 0; i < 4; i++) { if (await js(shape)) return; adb('emu', 'rotate'); await wait(2000); } throw new Error('Did not turn: ' + shape); }
const focused = () => shell('dumpsys', 'window').match(/mCurrentFocus=.*/)?.[0] || '';

try {
  shell('am', 'force-stop', app); shell('settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed');
  shell('am', 'start', '-W', '-n', `${app}/.MainActivity`); await connect();
  await js(`location.href='https://appassets.androidplatform.net/index.html?test=1&map=mountain'`); await wait(1500); await connect();
  await until(`${S}.ready&&!!${S}.solution`);
  assert.equal(await js(`${S}.touch`), true);
  await turn('innerWidth>innerHeight');
  const screen = await js('[innerWidth,innerHeight,devicePixelRatio]');
  const size = shell('wm', 'size').match(/\d+/g).map(Number).sort((a, b) => b - a); // The page rounds to whole CSS pixels.
  for (const i of [0, 1]) assert.ok(Math.abs(size[i] - screen[i] * screen[2]) < 4, `fills the screen: ${size} ${screen}`);
  shot('18-apk-menu');
  // Back leaves Settings for the main menu, and only there leaves the game.
  await tap('#open-settings'); await until(`${S}.screen==='settings'`); shell('input', 'keyevent', 'KEYCODE_BACK'); await until(`${S}.screen==='home'`); assert.match(focused(), /longrange/); await tap('#open-training'); await until(`${S}.screen==='training'`);
  await js(`(()=>{window.L=[];for(const t of ['pointerdown','pointerup','pointercancel','blur','lostpointercapture'])addEventListener(t,e=>L.push(t+' '+(e.target.id||'')+' '+Math.round(e.clientX)+' '+Math.round(e.timeStamp)),true)})()`);
  await js(`document.querySelector('#spread').click()`); await js(`(()=>{const e=document.querySelector('#wind-mode');e.value='steady';e.dispatchEvent(new Event('change'))})()`); // This test needs an exact hit.
  await tap('#begin'); await until(`!${S}.paused`); await tap('#touch-next'); await until(`${S}.selected===1&&!!${S}.solution`);
  await tap('#touch-scope'); await until(`${S}.scoped`);
  const yaw = await js(`${S}.aim.yaw`); shell('input', 'swipe', '1100', '500', '1300', '500', '300'); await until(`${S}.aim.yaw>${yaw}`, 'swipe aims').catch(async e => { console.log(await js('window.L'), await js(S)); throw e; }); assert.equal(await js(`${S}.shots`), 0);
  await js(`(()=>{const s=${S},r=v=>Math.round(v*10)/10;__steel.setAim({...__steel.sightAt(1),elevation:r(s.solution.elevation),windage:r(s.solution.windage)})})()`);
  await wait(4000); shot('19-apk-scope');
  await tap('#fire-button'); await until(`${S}.hits===1&&${S}.flightCount===0`, 'hit'); assert.equal(await js(`${S}.shots`), 1);
  assert.equal(await js(`${S}.impact.plate.yards`), 500);
  const frames = await js(`new Promise(d=>{let n=0,t=performance.now();const f=()=>performance.now()-t<3000?(n++,requestAnimationFrame(f)):d(n/3);f()})`);

  // Leaving pauses; coming back keeps the session.
  shell('input', 'keyevent', 'KEYCODE_HOME'); await wait(1500); shell('am', 'start', '-n', `${app}/.MainActivity`); await wait(1000);
  assert.equal(await js(`${S}.paused`), true); assert.equal(await js(`${S}.hits`), 1);
  // Turning the phone keeps the session too.
  await turn('innerHeight>innerWidth'); assert.equal(await js(`${S}.hits`), 1);
  // A drag curve from the phone's own files, through Android's file picker.
  const curve = resolve('../.local~/lrs-test.drg'); writeFileSync(curve, 'CFM, Test bullet, 0.01134\n0.230 0\n0.230 0.8\n0.310 0.95\n0.400 1.05\n0.350 1.5\n0.300 2\n0.240 3\n');
  adb('push', curve, '/sdcard/Download/lrs-test.drg'); shell('am', 'broadcast', '-a', 'android.intent.action.MEDIA_SCANNER_SCAN_FILE', '-d', 'file:///sdcard/Download/lrs-test.drg');
  await js(`(()=>{document.querySelector('#settings-equipment').click();const e=document.querySelector('#profile-dragModel');e.value='custom';e.dispatchEvent(new Event('change'));document.querySelector('#drag-file-button').scrollIntoView({block:'center'})})()`); await wait(300);
  await tap('#drag-file-button'); const seen = () => { try { shell('uiautomator', 'dump', '/sdcard/ui.xml'); return shell('cat', '/sdcard/ui.xml'); } catch { return ''; } };
  let place; for (let i = 0; i < 12 && !place; i++) { await wait(700); place = seen().match(/text="lrs-test\.drg"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/); }
  assert.ok(place, 'the file shows in the picker'); shell('input', 'tap', String((+place[1] + +place[3]) / 2 | 0), String((+place[2] + +place[4]) / 2 | 0));
  await until(`/^7 points/.test(document.querySelector('#drag-summary').textContent)`, 'curve read'); assert.equal(await js(`${S}.hits`), 1, 'the session is still there');
  shell('rm', '/sdcard/Download/lrs-test.drg', '/sdcard/ui.xml'); shell('input', 'keyevent', 'KEYCODE_BACK'); await until(`!document.querySelector('dialog[open]')`, 'Back closes the workbench');
  // Back: play -> pause -> leave.
  await tap('#begin'); await until(`!${S}.paused`); shell('input', 'keyevent', 'KEYCODE_BACK'); await until(`${S}.paused`); assert.match(focused(), /longrange/);
  shell('input', 'keyevent', 'KEYCODE_BACK'); await wait(1500); assert.doesNotMatch(focused(), /longrange/);

  // A normal start: settings are remembered and the test bridge is absent.
  shell('am', 'start', '-n', `${app}/.MainActivity`); await wait(500);
  await js(`(()=>{const e=document.querySelector('#wind-speed');e.value='12';e.dispatchEvent(new Event('change'))})()`); await wait(1500);
  shell('am', 'force-stop', app); shell('am', 'start', '-W', '-n', `${app}/.MainActivity`); await connect();
  await until(`!document.querySelector('#begin').disabled`); assert.equal(await js(`document.querySelector('#wind-speed').value`), '12', 'settings survive a restart');
  assert.equal(await js('typeof __steel'), 'undefined');
  const asked = shell('dumpsys', 'package', app).match(/requested permissions:([\s\S]*?)install permissions:/)[1].match(/[\w.]+/g).sort();
  assert.deepEqual(asked, ['android.permission.INTERNET', 'android.permission.REQUEST_INSTALL_PACKAGES', 'android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION'], 'only what the updater needs');
  console.log(JSON.stringify({ passed: true, screen, framesPerSecond: Math.round(frames), android: shell('getprop', 'ro.build.version.release'), webview: await js(`navigator.userAgent.match(/Chrome\\/\\S+/)[0]`) }));
} catch (e) { shot('apk-failure'); throw e; }
finally { socket?.close(); try { adb('forward', '--remove', `tcp:${port}`); } catch { /* Not set. */ } }

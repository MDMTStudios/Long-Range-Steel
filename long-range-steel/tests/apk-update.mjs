// A real update on a running Android emulator: an older test build finds a newer one on a stand-in for GitHub and replaces itself.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';

const serial = process.env.ANDROID_SERIAL || 'emulator-5580', app = 'com.longrange.steel', debug = 9334, port = 5190;
const program = join(process.env.ANDROID_HOME || join(process.env.LOCALAPPDATA, 'Android', 'Sdk'), 'platform-tools', 'adb.exe');
const adb = (...args) => execFileSync(program, ['-s', serial, ...args]).toString().trim(), shell = (...args) => adb('shell', ...args), wait = ms => new Promise(r => setTimeout(r, ms));
const folder = resolve('../.local~/update-test'), base = `http://10.0.2.2:${port}`; // The emulator's name for this PC.
mkdirSync(folder, { recursive: true });
const build = version => { const file = join(folder, version + '.apk'); execFileSync(process.execPath, ['android/build.mjs'], { env: { ...process.env, TEST_RELEASES: base + '/releases', TEST_APK: file, TEST_VERSION: String(version) } }); return file; };
const files = [build(20000001), build(20000002), build(20000003)]; let newest = readFileSync(files[1]), offered = 20000002;

let damaged = true, missing = true, identified = false;
const server = createServer((q, a) => {
  identified ||= !!q.headers.authorization || !!q.headers.cookie;
  if (q.url === '/file') { a.end(newest); return; }
  if (missing) { a.writeHead(404).end(); return; }
  if (q.url === '/asset') { a.writeHead(302, { Location: base + '/file' }).end(); return; }
  a.end(JSON.stringify({ tag_name: 'v1.0.' + offered, assets: [{ name: 'LongRangeSteel.apk', url: base + '/asset', digest: 'sha256:' + (damaged ? '0'.repeat(64) : createHash('sha256').update(newest).digest('hex')) }] }));
}).listen(port, '127.0.0.1');

let socket, next = 0;
async function connect() {
  socket?.close();
  // The process may end and return at any moment, so look it up on every try.
  for (let i = 0; i < 60; i++) try {
    adb('forward', `tcp:${debug}`, `localabstract:webview_devtools_remote_${shell('pidof', app)}`);
    const [page] = await (await fetch(`http://127.0.0.1:${debug}/json`)).json(); socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((ok, bad) => { socket.onopen = ok; socket.onerror = bad; }); await until(`!document.querySelector('#begin').disabled`); return;
  } catch { await wait(250); }
  throw new Error('No WebView');
}
const js = expression => new Promise((ok, bad) => {
  const id = ++next, timer = setTimeout(() => bad(new Error('No answer')), 10000);
  const listen = e => { const m = JSON.parse(e.data); if (m.id !== id) return; clearTimeout(timer); socket.removeEventListener('message', listen); m.result?.exceptionDetails ? bad(new Error(JSON.stringify(m.result.exceptionDetails))) : ok(m.result.result.value); };
  socket.addEventListener('message', listen); socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
});
async function until(expression) { for (let i = 0; i < 60; i++) { if (await js(expression).catch(() => false)) return; await wait(250); } throw new Error('Timed out: ' + expression + ' ' + await js(`LongRangeApp.state()`).catch(() => '')); }
const message = text => until(`document.querySelector('#update-message').textContent.includes(${JSON.stringify(text)})`);
const installed = () => shell('dumpsys', 'package', app).match(/versionCode=(\d+)/)[1];
const start = async () => { shell('am', 'start', '-W', '-n', `${app}/.MainActivity`); await connect(); };
const home = () => shell('input', 'keyevent', 'KEYCODE_HOME');

try {
  try { adb('uninstall', app); } catch { /* Not installed. */ }
  adb('install', files[0]); await start(); assert.equal(await js(`document.querySelector('#app-update summary').textContent`), 'APP UPDATES · 1.0.20000001');
  await js(`document.querySelector('#app-update').open=true`);
  await message('No release was found'); missing = false;
  await js(`document.querySelector('#update-check').click()`); await message('damaged'); assert.equal(installed(), '20000001');
  damaged = false; await js(`document.querySelector('#update-check').click()`); await until(`document.querySelector('#app-update summary').textContent==='UPDATE READY · 1.0.20000002'`);
  assert.equal(identified, false, 'nothing identifies the player');

  assert.equal(installed(), '20000001', 'not without permission');
  // Without permission nothing installs; INSTALL NOW opens Android's own switch for it.
  home(); await wait(2500); assert.equal(installed(), '20000001'); await start();
  await js(`document.querySelector('#update-install').click()`); let top = ''; for (let i = 0; i < 30 && !/settings/i.test(top); i++) { await wait(300); top = shell('dumpsys', 'activity', 'activities').match(/topResumedActivity=.*/)?.[0] || ''; } assert.match(top, /settings/i);
  // Past the main menu, the update waits.
  await js(`document.querySelector('#open-training').click()`); shell('appops', 'set', app, 'REQUEST_INSTALL_PACKAGES', 'allow'); await start(); await wait(4500); assert.equal(installed(), '20000001', 'not in the middle of something');
  // A session with shots is left alone; without one, leaving the game is enough.
  await js(`LongRangeApp.busy(true)`); home(); await wait(3000); assert.equal(installed(), '20000001', 'not during a session'); await start();
  await js(`(()=>{const e=document.querySelector('#wind-variation');e.value='40';e.dispatchEvent(new Event('change'));LongRangeApp.busy(false)})()`); await wait(1500);
  home(); for (let i = 0; i < 40 && installed() !== '20000002'; i++) await wait(500);
  assert.equal(installed(), '20000002', 'updated without a tap');
  await start(); assert.equal(await js(`document.querySelector('#app-update summary').textContent`), 'APP UPDATES · 1.0.20000002');
  assert.equal(await js(`document.querySelector('#wind-variation').value`), '40', 'settings kept');
  await message('Up to date');
  // A newer version found while the game opens is installed on the main menu, without a tap.
  await wait(35000); // Android asks the player about a second silent update within half a minute.
  newest = readFileSync(files[2]); offered = 20000003; shell('am', 'force-stop', app); shell('am', 'start', '-W', '-n', `${app}/.MainActivity`);
  await connect(); await until(`!document.querySelector('#updating').classList.contains('hidden')`); writeFileSync('screenshots/37-apk-updating.png', execFileSync(program, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }));
  for (let i = 0; i < 60 && installed() !== '20000003'; i++) await wait(500); assert.equal(installed(), '20000003', 'updated on opening');
  await start(); assert.equal(await js(`document.querySelector('#updating').classList.contains('hidden')`), true);
  await message('Up to date'); assert.equal(await js(`document.querySelector('#wind-variation').value`), '40', 'settings kept again');
  console.log(JSON.stringify({ passed: true, checks: ['no release', 'damaged download refused', 'nothing identifies the player', 'permission needed', 'waits for the session', 'updates on leaving', 'updates on opening', 'settings kept'] }));
} finally { socket?.close(); server.close(); server.closeAllConnections(); }

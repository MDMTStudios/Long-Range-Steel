// Builds ..\LongRangeSteel.apk with the installed Android SDK and JDK. No Gradle and no downloads.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), game = resolve(here, '..'), project = resolve(game, '..');
const local = join(project, '.local~'), out = join(local, 'apk'), signing = join(local, 'signing');
// The update test makes its own builds: another file, version and address, and plain http to this PC.
const test = process.env.TEST_RELEASES, apk = test ? resolve(process.env.TEST_APK) : join(project, 'LongRangeSteel.apk');
const releases = test || 'https://api.github.com/repos/MDMTStudios/Long-Range-Steel/releases';
const sdk = process.env.ANDROID_HOME || join(process.env.LOCALAPPDATA, 'Android', 'Sdk');
const jdk = process.env.JAVA_HOME || 'C:\\Program Files\\Android\\Android Studio\\jbr';
const tools = join(sdk, 'build-tools', '36.0.0'), platform = join(sdk, 'platforms', 'android-36', 'android.jar');
const run = (program, args, options = {}) => execFileSync(program, args, { stdio: ['ignore', 'inherit', 'inherit'], ...options });
const java = name => join(jdk, 'bin', name + '.exe');

// The web game.
rmSync(out, { recursive: true, force: true });
for (const d of ['assets/www', 'classes', 'gen', 'res/drawable-nodpi', 'res/values']) mkdirSync(join(out, d), { recursive: true });
run(process.execPath, [join(game, 'node_modules/typescript/bin/tsc'), '--noEmit'], { cwd: game });
run(process.execPath, [join(game, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', join(out, 'assets/www'), '--emptyOutDir', '--logLevel', 'error'], { cwd: game });
// The campaign's art and story stay out of the app, and so out of a public release, until Daniel says otherwise:
// LRS_CAMPAIGN=1 packs them in.
if (process.env.LRS_CAMPAIGN !== '1') rmSync(join(out, 'assets/www/campaign'), { recursive: true, force: true });
cpSync(join(game, 'THIRD_PARTY_LICENSES.md'), join(out, 'assets/www/licenses.txt'));

// Resources, code and packaging. The version number is the build time, so each build installs over the last:
// year, day of the year, hour and minute, UTC. Android allows no number above 2,100,000,000, too small for month and day with minutes.
cpSync(join(here, 'res'), join(out, 'res'), { recursive: true });
cpSync(join(game, 'public/icon-512.png'), join(out, 'res/drawable-nodpi/icon_art.png'));
const now = new Date(), stamp = now.toISOString().replace(/\D/g, ''), day = Math.floor((now - Date.UTC(now.getUTCFullYear(), 0, 0)) / 864e5);
const versionCode = test ? process.env.TEST_VERSION : stamp.slice(2, 4) + String(day).padStart(3, '0') + stamp.slice(8, 12);
writeFileSync(join(out, 'res/values/releases.xml'), `<resources><string name="releases" translatable="false">${releases}</string></resources>`);
const manifest = readFileSync(join(here, 'AndroidManifest.xml'), 'utf8');
writeFileSync(join(out, 'AndroidManifest.xml'), test ? manifest.replace('<application', '<application android:usesCleartextTraffic="true"') : manifest);
run(join(tools, 'aapt2.exe'), ['compile', '--dir', join(out, 'res'), '-o', join(out, 'res.zip')]);
run(join(tools, 'aapt2.exe'), ['link', '-I', platform, '--manifest', join(out, 'AndroidManifest.xml'), '--java', join(out, 'gen'),
  '--min-sdk-version', '28', '--target-sdk-version', '36', '--version-code', versionCode, '--version-name', '1.0.' + versionCode,
  '-o', join(out, 'unaligned.apk'), join(out, 'res.zip')]);
run(java('javac'), ['-source', '17', '-target', '17', '-Xlint:-options', '-encoding', 'UTF-8', '-classpath', platform, '-d', join(out, 'classes'), ...['MainActivity', 'Updater'].map(f => join(here, 'java/com/longrange/steel', f + '.java')), join(out, 'gen/com/longrange/steel/R.java')]);
const classes = readdirSync(join(out, 'classes/com/longrange/steel')).map(f => join(out, 'classes/com/longrange/steel', f));
run(java('java'), ['-cp', join(tools, 'lib/d8.jar'), 'com.android.tools.r8.D8', '--release', '--min-api', '28', '--lib', platform, '--output', out, ...classes]);
run(java('jar'), ['--update', '--file', join(out, 'unaligned.apk'), '-C', out, 'classes.dex', '-C', out, 'assets']); // aapt2 writes backslashes into asset names on Windows
run(join(tools, 'zipalign.exe'), ['-f', '4', join(out, 'unaligned.apk'), join(out, 'aligned.apk')]);

// Android only accepts an update signed with the same key: keep .local~\signing.
const key = join(signing, 'long-range.p12'), password = join(signing, 'password.txt');
if (!existsSync(key)) {
  mkdirSync(signing, { recursive: true });
  writeFileSync(password, randomBytes(24).toString('hex'));
  run(java('keytool'), ['-genkeypair', '-keystore', key, '-storetype', 'PKCS12', '-storepass:file', password, '-alias', 'long-range', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '10950', '-dname', 'CN=Long Range']);
}
run(java('java'), ['-jar', join(tools, 'lib/apksigner.jar'), 'sign', '--ks', key, '--ks-pass', 'file:' + password, '--out', apk, join(out, 'aligned.apk')]);
rmSync(apk + '.idsig', { force: true });
run(java('java'), ['-jar', join(tools, 'lib/apksigner.jar'), 'verify', '--verbose', apk]);
console.log(`${apk}  ${(readFileSync(apk).length / 1e6).toFixed(2)} MB  version 1.0.${versionCode}`);

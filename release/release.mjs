// Builds the APK and publishes it as a release of the public GitHub repository. Installed apps then update themselves.
// Usage: node release/release.mjs "What changed"
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..'), repo = 'MDMTStudios/Long-Range-Steel', name = 'LongRangeSteel.apk';
const get = (program, args) => execFileSync(program, args, { cwd: project, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim();
const git = (...args) => get('git', args), gh = (...args) => get('gh', args);
const stop = why => { console.error(why); process.exit(1); };
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');

const notes = process.argv[2];
if (!notes) stop('Say what changed: node release/release.mjs "What changed"');
if (git('status', '--porcelain')) stop('Commit first: a release must match a commit.');

git('fetch', 'origin'); const commit = git('rev-parse', 'HEAD'); if (git('rev-parse', '@{u}') !== commit) stop('Push first.');
if (gh('repo', 'view', repo, '--json', 'visibility', '-q', '.visibility') !== 'PUBLIC') stop('The repository is not public, so phones could not download the update.');
const version = get(process.execPath, [join(project, 'long-range-steel/android/build.mjs')]).match(/version (1\.0\.\d+)/)[1], tag = 'v' + version; // One release an hour at most: the version is the hour.
gh('release', 'create', tag, join(project, name), '-R', repo, '--target', commit, '--title', 'Long Range ' + version, '--notes', notes, '--latest');

// What phones will download is the file that was built.
const folder = join(project, '.local~/release-check'); rmSync(folder, { recursive: true, force: true }); mkdirSync(folder, { recursive: true });
gh('release', 'download', tag, '-R', repo, '-p', name, '-D', folder);
const local = hash(join(project, name)), asset = JSON.parse(gh('api', `repos/${repo}/releases/latest`));
if (hash(join(folder, name)) !== local || asset.tag_name !== tag || asset.assets[0].digest !== 'sha256:' + local) stop('The published file differs from the built one.');
console.log(`Released ${tag}, download checked: ${local}`);

// Publishes the game: copies the public part of the last commit to the public repository, builds the APK and releases it.
// Installed apps then update themselves. The full history, notes and reference sheets stay in the private repository.
// Usage: node release/release.mjs "What changed"           (add --check to see what would become public, sending nothing)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..'), repo = 'MDMTStudios/Long-Range-Steel', url = `https://github.com/${repo}.git`, name = 'LongRangeSteel.apk';
/** Never public: working notes, this script, and the makers' own reticle sheets, which are theirs. */
const PRIVATE = ['release', 'archive', 'CLAUDE.md', 'HANDOFF.md', 'OPUS HANDOFF PROMPT.md', 'ASSESSMENT AND ROADMAP.md', 'long-range-steel/references'];
const SUSPECT = /github_pat_(?!TEST_|WRONG_)\w{10}|gh[pousr]_\w{20}|-----BEGIN [A-Z ]*PRIVATE KEY|[A-Z]:\\+Users\\|\/c\/Users\/|nextcloud|dm ?machine|\bdaniel\b|[\w.+-]+@(?!users\.noreply\.github\.com)[\w-]+\.(com|net|org)\b/i;
const get = (program, args, env = {}) => execFileSync(program, args, { cwd: project, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, ...env } }).toString().trim();
const git = (...args) => get('git', args), gh = (...args) => get('gh', args);
const stop = why => { console.error(why); process.exit(1); };
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');

const check = process.argv.includes('--check'), notes = process.argv.slice(2).find(a => a !== '--check');
if (!notes && !check) stop('Say what changed: node release/release.mjs "What changed"');
if (git('status', '--porcelain')) stop('Commit first: a release must match a commit.');

// The public tree, made beside the working copy so that no file or branch here changes.
const index = { GIT_INDEX_FILE: join(project, '.local~/public-index') }; rmSync(index.GIT_INDEX_FILE, { force: true });
get('git', ['read-tree', 'HEAD'], index); get('git', ['rm', '-r', '-q', '--cached', '--ignore-unmatch', '--', ...PRIVATE], index);
const files = get('git', ['-c', 'core.quotepath=off', 'ls-files'], index).split('\n'), tree = get('git', ['write-tree'], index);
for (const file of files.filter(f => !/\.(png|jar)$/.test(f))) {
  const found = git('show', `HEAD:${file}`).split('\n').findIndex(line => SUSPECT.test(line) && !/package-lock/.test(file)); if (found >= 0) stop(`Looks private: ${file}:${found + 1}`);
}
console.log(`${files.length} public files, nothing private found.`); if (check) { console.log(files.filter(f => !/screenshots/.test(f)).join('\n')); process.exit(); }

git('fetch', 'origin'); if (git('rev-parse', '@{u}') !== git('rev-parse', 'HEAD')) stop('Push to the private repository first.');
if (gh('repo', 'view', repo, '--json', 'visibility', '-q', '.visibility') !== 'PUBLIC') stop('The repository is not public, so phones could not download the update.');
const last = git('ls-remote', url, 'refs/heads/main').split('\t')[0]; if (last) git('fetch', url, last);
let commit = last;
if (!last || git('rev-parse', `${last}^{tree}`) !== tree) {
  commit = git('commit-tree', tree, ...(last ? ['-p', last] : []), '-m', notes, '-m', 'Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>'); git('push', url, `${commit}:refs/heads/main`);
}

const version = get(process.execPath, [join(project, 'long-range-steel/android/build.mjs')]).match(/version (1\.0\.\d+)/)[1], tag = 'v' + version; // One release an hour at most: the version is the hour.
gh('release', 'create', tag, join(project, name), '-R', repo, '--target', commit, '--title', 'Long Range ' + version, '--notes', notes, '--latest');

// What phones will download is the file that was built.
const folder = join(project, '.local~/release-check'); rmSync(folder, { recursive: true, force: true }); mkdirSync(folder, { recursive: true });
gh('release', 'download', tag, '-R', repo, '-p', name, '-D', folder);
const local = hash(join(project, name)), asset = JSON.parse(gh('api', `repos/${repo}/releases/latest`));
if (hash(join(folder, name)) !== local || asset.tag_name !== tag || asset.assets[0].digest !== 'sha256:' + local) stop('The published file differs from the built one.');
console.log(`Released ${tag}, download checked: ${local}`);

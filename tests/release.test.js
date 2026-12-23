import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const scripts = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../scripts');
const PAGE = '<html><head><link rel="stylesheet" href="css/style.css"></head><body><script type="module" src="js/main.js"></script></body></html>';

// A tiny repository to release from.
function repo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
  const git = (...a) => execFileSync('git', a, { cwd: dir, env, encoding: 'utf8', stdio: 'pipe' }).trim();
  git('init', '-q', '-b', 'main');
  const commit = (files) => {
    for (const [name, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), text);
    }
    git('add', '-A');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'x');
    return git('rev-parse', 'HEAD');
  };
  const build = (out, ...args) => {
    execFileSync('python3', [path.join(scripts, 'build_site.py'), out, ...args], { cwd: dir, env, stdio: 'pipe' });
    const html = fs.readFileSync(path.join(dir, out, 'index.html'), 'utf8');
    return { html, release: html.match(/src="assets\/([0-9a-f]+)\/js/)[1], kept: fs.readdirSync(path.join(dir, out, 'assets')) };
  };
  return { dir, commit, build };
}

test('releases sit side by side, and the live page can be published with the next code', (t) => {
  const { commit, build } = repo(t);
  const live = commit({ 'index.html': PAGE, 'css/style.css': 'a{}', 'js/main.js': "import './a.js';", 'js/a.js': '1' });
  commit({ 'js/a.js': '2' });
  const next = build('site');
  const staged = build('code', '--page', live);
  assert.notEqual(next.release, staged.release);
  for (const r of [next.release, staged.release]) assert.ok(next.kept.includes(r) && staged.kept.includes(r));
  assert.match(staged.html, new RegExp(`name="release" content="${live}"`));
});

test('a broken commit cannot be released, and does not block its own fix', (t) => {
  const { commit, build } = repo(t);
  commit({ 'index.html': PAGE, 'css/style.css': 'a{}', 'js/main.js': '1' });
  const broken = commit({ 'js/main.js': "import './gone.js';" });
  assert.throws(() => build('site'), /gone\.js/);
  commit({ 'js/main.js': '2' });
  assert.equal(build('site').kept.length, 2);
  build('code', '--page', broken); // even if it somehow went live
});

test('a change to the page alone is only live once that page is', async (t) => {
  const { dir, commit, build } = repo(t);
  const before = commit({ 'index.html': PAGE, 'css/style.css': 'a{}', 'js/main.js': '1' });
  const after = commit({ 'index.html': PAGE.replace('<body>', '<body>Hello') });
  const old = build('old', '--page', before);
  const now = build('now');
  assert.equal(old.release, now.release);
  let body = old.html;
  const server = http.createServer((_, res) => res.end(body));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const code = `import sys; sys.path.insert(0, sys.argv[1]); import check_live as c
print(c.page_is_up(sys.argv[3], sys.argv[2]), c.live_commit(sys.argv[2], 'none'))`;
  const ask = async () => (await promisify(execFile)('python3', ['-c', code, scripts, `http://127.0.0.1:${server.address().port}`, after], { cwd: dir, env: { ...process.env, NO_PROXY: '127.0.0.1' } })).stdout.trim();
  assert.equal(await ask(), `False ${before}`);
  body = now.html.replace('</body>', '<script src="added-by-host.js"></script></body>');
  assert.equal(await ask(), `True ${after}`);
  body = PAGE;
  assert.equal(await ask(), 'False none');
});

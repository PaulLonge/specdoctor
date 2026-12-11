// Tests for the fix round after the two trial repos (fastify, x-algorithm): anchors on assigned properties, ambiguous anchors,
// facts forms, word limit, unrecognised file types, .d.ts and Python import resolution, EPIPE, init guesses.
// Run: node --test "*.test.mjs". Every fixture is a fresh temp dir.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { anchorExtent, parseFact, evalFact } from './specdoc.mjs';
import { importGraph, deriveAreas, exemptFilter } from './lib/project.mjs';

const TOOL = path.join(path.dirname(fileURLToPath(import.meta.url)), 'specdoc.mjs');

// A temp project with a fake .git (the project root marker) and the given files; run() runs the tool in it.
function proj(files = {}, { git = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoc-fix-'));
  if (git) spawnSync('git', ['init', '-q'], { cwd: dir, windowsHide: true });
  else fs.mkdirSync(path.join(dir, '.git'));
  const put = (rel, text) => { const abs = path.join(dir, rel); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, text); };
  for (const [k, v] of Object.entries(files)) put(k, v);
  const run = (...args) => { const r = spawnSync(process.execPath, [TOOL, ...args], { cwd: dir, encoding: 'utf8' }); return { code: r.status, out: r.stdout, err: r.stderr }; };
  const page = (id, fields = {}, body = '') => {
    const f = { id, title: `Title ${id}`, status: 'built', summary: `Summary of ${id}.`, ...fields };
    put(`docs/pages/${id}.md`, `---\n${Object.entries(f).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n${body}\n`);
  };
  return { dir, put, run, page, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

// ---------- 1. anchors ----------

const JS = [
  "'use strict'", //                                       1
  'function Reply () {}', //                               2
  'Reply.prototype.send = function (payload) {', //        3
  '  function send (x) { return x }', //                   4  (an inner function of the same name)
  '  return send(payload)', //                              5
  '}', //                                                   6
  'Reply.prototype.getHeader = function (key) {', //        7
  '  return key', //                                        8
  '}', //                                                   9
  'Reply.prototype.status = Reply.prototype.code', //       10
  'module.exports = function build (opts) {', //            11
  '  return opts', //                                       12
  '}', //                                                   13
  'module.exports.CONFIG = {', //                           14
  '  a: 1', //                                              15
  '}', //                                                   16
  'exports.NAME = 5', //                                    17
  'function dup () {}', //                                  18
  'Reply.prototype.dup = function () {}', //                19
].join('\n');
const ext = (src, a) => { const x = anchorExtent(src, 'x.js', a); return x && (x.ambiguous ? { ambiguous: x.ambiguous } : [x.start, x.end]); };

test('anchors: X.prototype.name = function, module.exports = function name, module.exports.NAME = {...}, exports.NAME =', () => {
  assert.deepEqual(ext(JS, 'Reply.prototype.getHeader'), [7, 9], 'the whole assigned property, as written');
  assert.deepEqual(ext(JS, 'getHeader'), [7, 9], 'or just its name');
  assert.deepEqual(ext(JS, 'Reply.prototype.status'), [10, 10]);
  assert.deepEqual(ext(JS, 'build'), [11, 13], 'module.exports = function name');
  assert.deepEqual(ext(JS, 'CONFIG'), [14, 16], 'module.exports.NAME = {...}');
  assert.deepEqual(ext(JS, 'module.exports.CONFIG'), [14, 16]);
  assert.deepEqual(ext(JS, 'NAME'), [17, 17], 'exports.NAME =');
  assert.deepEqual(ext(JS, 'exports.NAME'), [17, 17]);
  assert.equal(ext(JS, 'Reply.prototype.nothing'), null);
});

test('anchors: the top-level definition beats an inner function of the same name (reply.js#send)', () => {
  assert.deepEqual(ext(JS, 'send'), [3, 6], 'not the inner `function send` on line 4');
  assert.deepEqual(ext(JS, 'Reply.prototype.send'), [3, 6]);
});

test('anchors: more than one definition is ambiguous, with the lines; name@line picks one; one exported or non-alias wins', () => {
  assert.deepEqual(ext(JS, 'dup'), { ambiguous: [18, 19] });
  assert.deepEqual(ext(JS, 'dup@19'), [19, 19]);
  assert.deepEqual(ext(JS, 'dup@18'), [18, 18]);
  assert.deepEqual(ext('function a () {}\nmodule.exports.a = function () {}', 'a'), [2, 2], 'two top-level: the exported one');
  assert.deepEqual(ext('function fastify () {\n}\nmodule.exports = fastify\nmodule.exports.fastify = fastify', 'fastify'), [1, 2], 'an `exports.x = x` alias never beats the declaration');
  assert.deepEqual(ext('export function foo () {}\nfunction wrap () {\n  function foo () {}\n}', 'foo'), [1, 1], 'top-level over nested');
});

test('anchors: check says "ambiguous (n matches: lines ...)", not "does not exist" or a silent pick', () => {
  const p = proj({ 'src/x.js': 'function dup () {}\nReply.prototype.dup = function () {}\n' });
  try {
    p.page('a', { code: '[src/x.js#dup]' });
    const r = p.run('check');
    assert.match(r.out, /ERROR a\.md: ambiguous anchor src\/x\.js#dup \(2 matches: lines 1, 2\)/);
    assert.doesNotMatch(r.out, /does not exist|not found/);
  } finally { p.done(); }
});

// ---------- 2. facts ----------

test('facts: NAME: Type = value (Rust, TypeScript) and "key": value (Python dict, JSON-like)', () => {
  const p = proj({
    'src/a.rs': 'pub const MAX_X: i64 = 300_000;\nconst Y: usize = 5; // five\nstatic Z: &str = "hi";\n',
    'src/b.py': 'CFG = {\n    "batch_size": 32,\n    "lr": 0.001,\n}\nx: int = 4\n',
    'src/c.ts': 'export const LIMIT: Record<string, number> = { a: 1 };\nconst N: number = 7;\n',
  });
  try {
    const ev = (line) => { const f = parseFact(line); return f && evalFact(f, p.dir); };
    assert.equal(ev('src/a.rs: MAX_X: i64 = 300_000').ok, true);
    assert.equal(ev('src/a.rs: MAX_X: i64 = 5').ok, false);
    assert.equal(ev('src/a.rs: Y: usize = 5').ok, true);
    assert.equal(ev('src/a.rs: Z: &str = hi').ok, true);
    assert.equal(ev('src/b.py: "batch_size": 32').ok, true);
    assert.equal(ev('src/b.py: "lr": 0.001,').ok, true, 'a trailing comma is ignored');
    assert.equal(ev('src/b.py: "lr": 0.5').ok, false);
    assert.equal(ev('src/b.py: x: int = 4').ok, true);
    assert.equal(ev('src/c.ts: N: number = 7').ok, true);
    assert.equal(ev('src/a.rs: MAX_X = 300_000').ok, true, 'the old NAME = value still works');
    assert.deepEqual(parseFact('src/a.rs: MAX_X: i64 = 300_000'), { line: 'src/a.rs: MAX_X: i64 = 300_000', file: 'src/a.rs', kind: 'eq', name: 'MAX_X', value: '300_000' });
  } finally { p.done(); }
});

test('facts: matches /regex/flags [= capture] and no-match /regex/flags run over the whole file, anchor or folder, across lines', () => {
  const p = proj({ 'src/c.rs': 'param!(\n    batch_size,\n    default = 300\n);\nparam!(lr, default = 2);\n' });
  try {
    const ev = (line) => evalFact(parseFact(line), p.dir);
    assert.equal(ev('src/c.rs: matches /param!\\(\\s*batch_size,\\s*default = 300\\s*\\)/').ok, true, 'a call spanning three lines');
    assert.match(ev('src/c.rs: matches /param!\\(\\s*batch_size,\\s*default = 300\\s*\\)/').actual, /line 1/);
    assert.equal(ev('src/c.rs: matches /param!\\(\\s*batch_size,\\s*default = 301/').ok, false);
    assert.equal(ev('src/c.rs: matches /param!\\(\\s*batch_size,\\s*default = (\\d+)/ = 300').ok, true, 'a capture group compared with a value');
    const wrong = ev('src/c.rs: matches /param!\\(\\s*batch_size,\\s*default = (\\d+)/ = 400');
    assert.equal(wrong.ok, false);
    assert.equal(wrong.actual, '300', 'the failure says what the file has');
    assert.equal(ev('src/c.rs: matches /PARAM!\\(lr/i').ok, true, 'flags');
    assert.equal(ev('src/c.rs: no-match /default = 999/').ok, true);
    assert.equal(ev('src/c.rs: no-match /default = 300/').ok, false);
    assert.equal(ev('src: matches /default = 300/').ok, true, 'a folder');
    assert.match(ev('src/c.rs: matches /(/').note, /bad regex/);
  } finally { p.done(); }
});

test('facts: a regex fact scoped to an anchor reads only that part', () => {
  const p = proj({ 'a.js': 'function one () { return 1 }\nfunction two () { return 2 }\n' });
  try {
    const ev = (line) => evalFact(parseFact(line), p.dir);
    assert.equal(ev('a.js#one: matches /return 1/').ok, true);
    assert.equal(ev('a.js#one: matches /return 2/').ok, false);
  } finally { p.done(); }
});

// ---------- 3. word limit ----------

test('word limit: the facts block does not count; a page near the limit is warned before it goes over', () => {
  const p = proj();
  try {
    p.put('docs/pages/specdoc.json', '{ "maxWords": 20 }');
    const facts = '```facts\n' + Array.from({ length: 15 }, (_, i) => `nothing${i}.txt: absent`).join('\n') + '\n```';
    p.page('a', {}, 'ten words of prose here, only ten words in all.\n\n' + facts);
    p.page('b', {}, Array(19).fill('word').join(' '));
    p.page('c', {}, Array(21).fill('over').join(' '));
    p.run('index');
    const r = p.run('check');
    assert.doesNotMatch(r.out, /a\.md/, 'facts do not count (a is 40+ words with them, 9 without)');
    assert.match(r.out, /WARN b\.md: body is 19 words, near the limit of 20/);
    assert.match(r.out, /WARN c\.md: body is 21 words \(limit 20/);
  } finally { p.done(); }
});

// ---------- 4. areas of unrecognised file types ----------

test('areas: a folder of files the map cannot read (.strato, .bot, .df) is still an area; docs and config are not', () => {
  const files = ['rules/a.bot', 'rules/b.bot', 'strato/cols.strato', 'df/x.df', 'src/app.js', 'docs/readme.md', 'config/a.yaml', 'img/logo.png', 'Makefile'];
  assert.deepEqual(deriveAreas(files).map((a) => a.name), ['df', 'rules', 'src', 'strato']);
  const p = proj({ 'rules/a.bot': 'x', 'strato/c.strato': 'y', 'src/a.js': 'export {}', 'docs/pages/specdoc.json': '{}' });
  try {
    const r = JSON.parse(p.run('areas', '--json').out);
    assert.deepEqual(r.map((a) => [a.name, a.files]).sort(), [['rules', 1], ['src', 1], ['strato', 1]]);
  } finally { p.done(); }
});

// ---------- 5. .d.ts resolution ----------

test('imports: from a .ts or .d.ts file `../fastify` is fastify.d.ts; from a .js file it is fastify.js', () => {
  const files = { 'fastify.js': 'module.exports = 1', 'fastify.d.ts': 'export {}', 'types/a.d.ts': "import x from '../fastify'", 'lib/b.ts': "import '../fastify'", 'lib/c.js': "require('../fastify')", 'types/index.d.ts': "import './a'" };
  const p = proj(files);
  try {
    const g = importGraph(p.dir, Object.keys(files).sort());
    const to = (f) => g.edges.get(f)[0].to;
    assert.equal(to('types/a.d.ts'), 'fastify.d.ts');
    assert.equal(to('lib/b.ts'), 'fastify.d.ts');
    assert.equal(to('lib/c.js'), 'fastify.js');
    assert.equal(to('types/index.d.ts'), 'types/a.d.ts');
  } finally { p.done(); }
});

// ---------- 6. Python name collisions ----------

test('imports: `import types` is the standard library, never grox/core/types.py; a sys.path script folder still resolves', () => {
  const files = {
    'grox/core/types.py': 'X = 1', 'grox/core/engine.py': 'Y = 1',
    'phoenix/a.py': 'import types\nfrom types import X\n',
    'phoenix/b.py': 'import sys\nsys.path.insert(0, "../grox/core")\nimport types\nimport engine\n',
    'phoenix/c.py': 'import engine\n',
    'grox/d.py': 'import engine\n',
  };
  const p = proj(files);
  try {
    const g = importGraph(p.dir, Object.keys(files).sort());
    const to = (f) => g.edges.get(f).map((e) => e.to).filter(Boolean);
    assert.deepEqual(to('phoenix/a.py'), [], 'a standard-library name is not found by file name alone');
    assert.deepEqual(to('phoenix/b.py'), ['grox/core/engine.py'], 'types is still the stdlib; engine is found because the file touches sys.path');
    assert.deepEqual(to('phoenix/c.py'), [], 'a unique file name in another top folder is not enough without sys.path');
    assert.deepEqual(to('grox/d.py'), ['grox/core/engine.py'], 'but it is in its own top folder');
  } finally { p.done(); }
});

// ---------- 7. EPIPE ----------

test('EPIPE: `specdoc list --json | head` exits quietly', async () => {
  const p = proj();
  try {
    for (let i = 0; i < 400; i++) p.page(`p${i}`, { summary: `Summary of page ${i}. ${'filler words '.repeat(30)}` });
    const r = await new Promise((resolve) => {
      const c = spawn(process.execPath, [TOOL, 'list', '--json'], { cwd: p.dir, stdio: ['ignore', 'pipe', 'pipe'] });
      let err = '';
      c.stderr.on('data', (d) => { err += d; });
      c.stdout.once('data', () => c.stdout.destroy());
      c.on('close', (code) => resolve({ code, err }));
    });
    assert.equal(r.err, '');
    assert.equal(r.code, 0);
  } finally { p.done(); }
});

// ---------- 8. no stamps and a link error ----------

test('check: a page with a link problem still gets its "no stamps" warning (a stamped link is not a stamped code entry)', () => {
  const p = proj({ 'src/x.ts': 'export {}\n' });
  try {
    p.page('a', { code: '[src/x.ts]', links: '[src/x.ts@deadbeef, src/gone.ts]' });
    p.run('index');
    const r = p.run('check');
    assert.match(r.out, /ERROR a\.md: links entry "src\/gone\.ts" names no file/);
    assert.match(r.out, /WARN a\.md: no stamps \(run: specdoc stamp a\)/);
    assert.match(r.out, /WARN a\.md: src\/x\.ts changed since stamped/);
  } finally { p.done(); }
});

// ---------- 9. titles with colons ----------

test('a page title or summary with colons needs no quotes, in check, index, list and pack', () => {
  const p = proj();
  try {
    p.page('a', { title: 'Dev: the map: a: b', summary: 'Why: because: reasons' }, 'Body.');
    p.run('index');
    assert.match(p.run('check').out, /0 errors, 0 warnings/);
    assert.match(p.run('list').out, /^a\s+built\s+Dev: the map: a: b$/m);
    assert.match(p.run('index', '--stdout').out, /\| Dev: the map: a: b \| Why: because: reasons \|/);
    assert.match(p.run('pack', 'a').out, /^## Dev: the map: a: b \(built\)$/m);
  } finally { p.done(); }
});

// ---------- 10. init ----------

test('init: coverage.src is where the code is; tests, docs, examples, root config and a vendored specdoc are left out', () => {
  const p = proj({
    'lib/a.js': 'export {}', 'lib/a.test.js': 'export {}', 'fastify.js': 'export {}', 'eslint.config.js': 'export {}', 'types/x.d.ts': 'export {}',
    'test/b.test.js': 'export {}', 'docs/guide.md': '# g', 'examples/e.js': 'export {}',
    'tools/specdoc/specdoc.mjs': 'export {}', 'tools/specdoc/lib/project.mjs': 'export {}', 'tools/other.js': 'export {}',
  });
  try {
    const r = p.run('init');
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /^guessed coverage\.src: lib, tools, types, fastify\.js /m);
    const cfg = JSON.parse(fs.readFileSync(path.join(p.dir, 'docs/pages/specdoc.json'), 'utf8'));
    assert.deepEqual(cfg.coverage.src, ['lib', 'tools', 'types', 'fastify.js']);
    assert.deepEqual(cfg.coverage.ignore, ['**/*.test.*', '**/*.spec.*', '**/*_test.*', 'tools/specdoc/**']);
    assert.equal(p.run('coverage').code, 0);
  } finally { p.done(); }
});

test('init: coverage.src for code in top-level folders only (no src or lib)', () => {
  const p = proj({ 'home-mixer/a.rs': '', 'phoenix/b.py': '', 'rules/c.bot': '', 'README.md': '# x' });
  try {
    p.run('init');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(p.dir, 'docs/pages/specdoc.json'), 'utf8')).coverage.src, ['home-mixer', 'phoenix', 'rules']);
  } finally { p.done(); }
});

test('init --rules: warns when the rules file is gitignored', () => {
  const p = proj({ '.gitignore': 'CLAUDE.md\n', 'lib/a.js': 'export {}' }, { git: true });
  try {
    const r = p.run('init', '--rules', 'CLAUDE.md');
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /^WARN CLAUDE\.md is gitignored: the rules block will not be committed/m);
    const q = p.run('init', '--rules', 'AGENTS.md');
    assert.doesNotMatch(q.out, /gitignored/);
  } finally { p.done(); }
});

test('areas and overview leave out tests and a vendored specdoc as debt; the tool as the project itself is not exempt', () => {
  const files = ['src/a.js', 'src/a.test.js', 'src/__tests__/b.js', 'tests/c.js', 'tools/specdoc/specdoc.mjs', 'tools/specdoc/lib/project.mjs', 'test_x.py', 'src/model/Foo.java', 'src/model/FooTest.java'];
  const ex = exemptFilter(files);
  assert.deepEqual(files.filter(ex), ['src/a.test.js', 'src/__tests__/b.js', 'tests/c.js', 'tools/specdoc/specdoc.mjs', 'tools/specdoc/lib/project.mjs', 'test_x.py', 'src/model/FooTest.java']);
  assert.deepEqual(deriveAreas(files).map((a) => a.name), ['src']);
  assert.deepEqual(['specdoc.mjs', 'lib/project.mjs', 'specdoc.test.mjs'].filter(exemptFilter(['specdoc.mjs', 'lib/project.mjs', 'specdoc.test.mjs'])), ['specdoc.test.mjs']);
  const p = proj({ 'src/a.js': 'export {}', 'src/a.test.js': 'export {}', 'tests/c.js': 'export {}', 'tools/specdoc/specdoc.mjs': '', 'tools/specdoc/lib/project.mjs': '' });
  try {
    p.page('x', { code: '[src/a.js]' });
    const o = JSON.parse(p.run('overview', '--json').out);
    assert.equal(o.unclaimed, 0, 'only src/a.js needs a page, and x claims it');
    assert.deepEqual(o.areas.map((a) => [a.name, a.files]), [['src', 1]]);
  } finally { p.done(); }
});

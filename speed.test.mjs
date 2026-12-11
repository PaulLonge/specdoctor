// Tests for what keeps session start fast in a big project: the parse cache (.specdoctor/parse-cache.json), folder facts that
// never open media files and strip comments only where the words appear, and the file list that asks git for deleted files
// once. Run: node --test "*.test.mjs".

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { importGraph, projectFiles, parseCacheFile } from './lib/project.mjs';
import { parseFact, evalFact } from './specdoc.mjs';

function proj(files, { state = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoctor-speed-'));
  if (state) fs.mkdirSync(path.join(dir, '.specdoctor'));
  const put = (rel, data) => { const abs = path.join(dir, rel); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, data); };
  for (const [k, v] of Object.entries(files)) put(k, v);
  return { dir, put, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
const edgesOf = (g, f) => g.edges.get(f).map((e) => `${e.spec}->${e.to}`);

test('parse cache: a second run gives the same graph from the cache; an edited file is read again; a removed file drops out', () => {
  const p = proj({ 'src/a.ts': "import { b } from './b';\nexport const A = 1;\n", 'src/b.ts': 'export function b() {}\n', 'src/c.py': 'import os\nX = 2\n' });
  try {
    const names = ['src/a.ts', 'src/b.ts', 'src/c.py'];
    const g1 = importGraph(p.dir, names);
    const cache = JSON.parse(fs.readFileSync(parseCacheFile(p.dir), 'utf8'));
    assert.deepEqual(Object.keys(cache.files).sort(), names);
    const g2 = importGraph(p.dir, names);
    assert.deepEqual(edgesOf(g2, 'src/a.ts'), edgesOf(g1, 'src/a.ts'));
    assert.deepEqual(g2.symbols.get('src/a.ts'), g1.symbols.get('src/a.ts'));
    assert.deepEqual(g2.symbols.get('src/c.py'), g1.symbols.get('src/c.py'));
    // a hit is used as it is: a planted entry with the file's own key stands in for reading the file
    const st = fs.statSync(path.join(p.dir, 'src/b.ts'));
    cache.files['src/b.ts'] = { k: `${st.size}:${st.mtimeMs}`, imps: [{ spec: './a', line: 1, dynamic: false }], sym: [], dyn: [] };
    fs.writeFileSync(parseCacheFile(p.dir), JSON.stringify(cache));
    assert.deepEqual(edgesOf(importGraph(p.dir, names), 'src/b.ts'), ['./a->src/a.ts']);
    // an edit changes size or mtime: the file is read again
    p.put('src/b.ts', "import { A } from './a';\nimport { c } from './c2';\nexport function b() {}\n");
    assert.deepEqual(edgesOf(importGraph(p.dir, names), 'src/b.ts'), ['./a->src/a.ts', './c2->null']);
    importGraph(p.dir, ['src/a.ts', 'src/b.ts']);
    assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(parseCacheFile(p.dir), 'utf8')).files).sort(), ['src/a.ts', 'src/b.ts']);
  } finally { p.done(); }
});

test('parse cache: resolution is always fresh (a file that appears later is found), and nothing is written without .specdoctor/', () => {
  const p = proj({ 'src/a.ts': "import { b } from './b';\n" });
  try {
    assert.deepEqual(edgesOf(importGraph(p.dir, ['src/a.ts']), 'src/a.ts'), ['./b->null']);
    p.put('src/b.ts', 'export const b = 1;\n');
    assert.deepEqual(edgesOf(importGraph(p.dir, ['src/a.ts', 'src/b.ts']), 'src/a.ts'), ['./b->src/b.ts']);
  } finally { p.done(); }
  const q = proj({ 'a.ts': 'export const a = 1;\n' }, { state: false });
  try {
    importGraph(q.dir, ['a.ts']);
    assert.equal(fs.existsSync(path.join(q.dir, '.specdoctor')), false);
  } finally { q.done(); }
});

test('folder facts: media files are never read; code-lacks ignores the words in comments and finds them in code', () => {
  const p = proj({
    'site/logo.png': 'SECRET_KEY in the bytes of an image',
    'site/app.js': '// SECRET_KEY must never ship here\nconst x = 1;\n',
    'site/data.json': '{ "a": 1 }',
  }, { state: false });
  try {
    const ev = (line) => evalFact(parseFact(line), p.dir);
    assert.equal(ev('site/: code-lacks "SECRET_KEY"').ok, true);
    assert.equal(ev('site/: lacks "SECRET_KEY"').ok, false); // the comment counts for plain lacks
    assert.match(ev('site/: lacks "SECRET_KEY"').actual, /site\/app\.js line 1/);
    p.put('site/app.js', 'const k = process.env.SECRET_KEY;\n');
    assert.equal(ev('site/: code-lacks "SECRET_KEY"').ok, false);
    assert.equal(ev('site/: code-has "SECRET_KEY"').ok, true);
  } finally { p.done(); }
});

test('folder facts: the result is kept between runs while the folder is unchanged, and worked out again after an edit', () => {
  const TOOL = new URL('./specdoc.mjs', import.meta.url);
  const p = proj({
    'site/a.js': 'const x = 1;\n',
    'docs/pages/specdoc.json': '{}',
    'docs/pages/guard.md': '---\nid: guard\ntitle: Guard\nstatus: built\nsummary: The site never ships the key.\n---\nText.\n\n```facts\nsite/: code-lacks "SECRET_KEY"\n```\n',
  });
  try {
    const check = () => spawnSync(process.execPath, [TOOL.pathname.replace(/^\/([A-Za-z]:)/, '$1'), 'check'], { cwd: p.dir, encoding: 'utf8' });
    assert.equal(check().status, 0);
    const file = path.join(p.dir, '.specdoctor', 'fact-cache.json');
    const cache = JSON.parse(fs.readFileSync(file, 'utf8'));
    const keys = Object.keys(cache.facts);
    assert.equal(keys.length, 1);
    // plant a different result under the same signature: the next run takes it without reading the folder
    cache.facts[keys[0]].result = { ok: false, actual: 'planted', note: 'planted' };
    fs.writeFileSync(file, JSON.stringify(cache));
    assert.match(check().stdout, /planted/);
    // an edit changes the signature: worked out again (and the key really is absent)
    p.put('site/a.js', 'const y = 2;\n');
    const r = check();
    assert.equal(r.status, 0, r.stdout);
    assert.doesNotMatch(r.stdout, /planted/);
  } finally { p.done(); }
  const q = proj({ 'site/a.js': 'x\n', 'docs/pages/specdoc.json': '{}', 'docs/pages/g.md': '---\nid: g\ntitle: G\nstatus: built\nsummary: S.\n---\nT.\n\n```facts\nsite/: lacks "K"\n```\n' }, { state: false });
  try {
    spawnSync(process.execPath, [new URL('./specdoc.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), 'check'], { cwd: q.dir, encoding: 'utf8' });
    assert.equal(fs.existsSync(path.join(q.dir, '.specdoctor', 'fact-cache.json')), false, 'no .specdoctor/: nothing written');
  } finally { q.done(); }
});

test('projectFiles: a tracked file deleted from the working tree is left out (git asked once, not every file checked)', { skip: spawnSync('git', ['--version']).status !== 0 }, () => {
  const p = proj({ 'a.js': 'x\n', 'b.js': 'y\n' }, { state: false });
  try {
    const git = (...args) => spawnSync('git', ['-C', p.dir, ...args], { encoding: 'utf8' });
    git('init', '-q');
    git('add', '.');
    git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'x');
    fs.rmSync(path.join(p.dir, 'b.js'));
    p.put('c.js', 'z\n');
    assert.deepEqual(projectFiles(p.dir), ['a.js', 'c.js']);
  } finally { p.done(); }
});

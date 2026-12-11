// Tests for lib/history.mjs: history samples (time slider) and changes since a base. Every fixture is a fresh temp git repo.
// Run: node --test "*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadConfig, loadPages } from './specdoc.mjs';
import { projectModel } from './lib/project.mjs';
import { mapData } from './lib/map.mjs';
import { historySamples, changesSince } from './lib/history.mjs';

function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoctor-hist-'));
  let n = 0;
  const g = (...a) => {
    const r = spawnSync('git', a, { cwd: dir, encoding: 'utf8', windowsHide: true });
    if (r.status !== 0) throw new Error(`git ${a.join(' ')}: ${r.stderr}`);
    return r.stdout;
  };
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false');
  const put = (rel, text) => { const abs = path.join(dir, rel); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, text); };
  const page = (id, status, code = '') => put(`docs/pages/${id}.md`, `---\nid: ${id}\ntitle: T ${id}\nstatus: ${status}\nsummary: S ${id}.\n${code ? `code: [${code}]\n` : ''}---\nBody.\n`);
  const commit = (msg) => {
    g('add', '-A');
    const when = new Date(Date.UTC(2026, 0, 1, 12) + n++ * 86400000).toISOString().slice(0, 19) + 'Z';
    const env = { ...process.env, GIT_AUTHOR_DATE: `${when}`, GIT_COMMITTER_DATE: `${when}` };
    const r = spawnSync('git', ['commit', '-q', '-m', msg], { cwd: dir, env, encoding: 'utf8', windowsHide: true });
    if (r.status !== 0) throw new Error(r.stderr);
  };
  const model = () => {
    const root = path.join(dir, 'docs/pages');
    const config = loadConfig(root);
    return projectModel(root, dir, config, loadPages(root).pages);
  };
  return { dir, g, put, page, commit, model, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

// c1: page a planned, one api file; c2: a built, +ui file; c3: +page b, +ui file; c4: a live, api file swapped
function story(r) {
  r.put('src/api/one.ts', 'export const one = 1;\n');
  r.page('a', 'planned', 'src/api');
  r.commit('c1');
  r.put('src/ui/view.ts', 'export const v = 1;\n');
  r.page('a', 'built', 'src/api');
  r.commit('c2');
  r.put('src/ui/other.ts', 'export const o = 1;\n');
  r.page('b', 'planned', 'src/ui');
  r.commit('c3');
  fs.rmSync(path.join(r.dir, 'src/api/one.ts'));
  r.put('src/api/two.ts', 'export const two = 2;\n');
  r.page('a', 'live', 'src/api');
  r.commit('c4');
}
const short = (r, ref) => r.g('rev-parse', '--short=7', ref).trim();

test('history: statuses and area file counts over time', () => {
  const r = repo();
  try {
    story(r);
    const h = historySamples(r.model(), { budgetMs: 60000 }); // no time cut: a busy machine must not drop samples
    assert.equal(h.samples.length, 4);
    assert.deepEqual(h.samples.map((s) => s.pages), [{ a: 'planned' }, { a: 'built' }, { a: 'built', b: 'planned' }, { a: 'live', b: 'planned' }]);
    assert.deepEqual(h.samples.map((s) => s.pagesCount), [1, 1, 2, 2]);
    assert.deepEqual(h.samples.map((s) => s.areaFiles.ui), [0, 1, 2, 2]);
    assert.deepEqual(h.samples.map((s) => s.areaFiles.api), [1, 1, 1, 1]);
    assert.equal(h.samples[0].date, '2026-01-01T12:00:00.000Z');
    assert.equal(h.first, h.samples[0].sha);
    assert.equal(h.last, short(r, 'HEAD'));
  } finally { r.done(); }
});

test('history: at most 24 samples, always the first and HEAD; starts at the first commit touching the pages root', () => {
  const r = repo();
  try {
    r.put('src/api/zero.ts', 'export const z = 0;\n');
    r.commit('before pages');
    for (let i = 0; i < 40; i++) { r.put(`src/api/f${i}.ts`, `export const x${i} = ${i};\n`); if (i === 3) r.page('a', 'built', 'src/api'); r.commit(`c${i}`); }
    const h = historySamples(r.model(), { budgetMs: 60000 }); // no time cut: a busy machine must not drop samples
    assert.ok(h.samples.length <= 24 && h.samples.length > 10);
    assert.equal(h.samples[0].pagesCount, 1); // the first sample is the first commit with a page, not the earlier code-only one
    assert.equal(h.samples[0].areaFiles.src, 5);
    assert.equal(h.samples.at(-1).areaFiles.src, 41);
    assert.equal(h.last, short(r, 'HEAD'));
  } finally { r.done(); }
});

test('history: null with fewer than 2 commits', () => {
  const r = repo();
  try {
    r.page('a', 'built'); r.put('src/x.ts', 'export {};\n'); r.commit('only');
    assert.equal(historySamples(r.model()), null);
  } finally { r.done(); }
});

test('changes: vs the merge-base with main, with uncommitted files and claiming pages', () => {
  const r = repo();
  try {
    r.put('src/api/one.ts', 'export const one = 1;\n');
    r.put('src/ui/view.ts', 'export const v = 1;\n');
    r.page('a', 'built', 'src/api');
    r.page('b', 'built', 'src/ui');
    r.commit('base');
    r.g('checkout', '-q', '-b', 'feature');
    r.put('src/api/one.ts', 'export const one = 2;\n');
    r.put('src/api/new.ts', 'export const n = 1;\n');
    r.page('a', 'live', 'src/api');
    r.commit('work');
    r.put('src/ui/view.ts', 'export const v = 2;\n'); // uncommitted edit
    r.put('src/ui/fresh.ts', 'export const f = 1;\n'); // untracked
    fs.rmSync(path.join(r.dir, 'src/api/new.ts')); // committed add, deleted again on disk
    const c = changesSince(r.dir, r.model());
    assert.equal(c.base, 'main');
    assert.equal(c.baseSha, short(r, 'main'));
    const by = Object.fromEntries(c.files.map((f) => [f.path, `${f.status}${f.uncommitted ? '*' : ''}`]));
    assert.deepEqual(by, {
      'docs/pages/a.md': 'M', 'src/api/new.ts': 'D*', 'src/api/one.ts': 'M', 'src/ui/fresh.ts': 'A*', 'src/ui/view.ts': 'M*',
    });
    assert.deepEqual(c.pages, ['a', 'b']);
    assert.deepEqual(c.pageFiles, ['a']);
  } finally { r.done(); }
});

test('changes: on the default branch tip, the last 10 commits; a rename is R', () => {
  const r = repo();
  try {
    story(r);
    for (let i = 0; i < 12; i++) { r.put(`src/api/n${i}.ts`, `export const n${i} = 1;\n`); r.commit(`n${i}`); }
    let c = changesSince(r.dir, r.model());
    assert.equal(c.base, 'last 10 commits');
    assert.equal(c.baseSha, short(r, 'HEAD~10'));
    assert.equal(c.files.length, 10);
    assert.ok(c.files.every((f) => f.status === 'A' && !f.uncommitted));
    r.g('mv', 'src/api/n11.ts', 'src/api/renamed.ts');
    c = changesSince(r.dir, r.model());
    assert.ok(c.files.some((f) => f.path === 'src/api/renamed.ts' && f.status === 'R' && f.uncommitted));
  } finally { r.done(); }
});

test('mapData embeds history and changes; "map": { "history": false } turns history off', () => {
  const r = repo();
  try {
    story(r);
    let model = r.model();
    const data = mapData(model, new Map(model.pages.map((p) => [p.id, p])));
    assert.equal(data.history.samples.length, 4);
    assert.equal(data.changes.base, 'last 10 commits');
    fs.writeFileSync(path.join(r.dir, 'docs/pages/specdoc.json'), JSON.stringify({ map: { history: false } }));
    model = r.model();
    const off = mapData(model, new Map(model.pages.map((p) => [p.id, p])));
    assert.equal(off.history, null);
    assert.ok(off.changes);
    fs.writeFileSync(path.join(r.dir, 'docs/pages/specdoc.json'), JSON.stringify({ map: { history: 'no' } }));
    assert.throws(() => loadConfig(path.join(r.dir, 'docs/pages')), /map\.history must be true or false/);
  } finally { r.done(); }
});

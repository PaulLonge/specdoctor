// Tests for which pages earn their keep: the usage counters (lib/usage-counts.mjs, fed by lib/trail.mjs), `usage`, `prune`, the overview line, the map's
// Prune lens data, and the coverage/survey ranking of unclaimed code (lib/project.mjs rankFiles).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { applyUsage, readUsage, usageFile, USAGE_SESSIONS, USAGE_PAIRS } from './lib/usage-counts.mjs';
import { trailAppend } from './lib/trail.mjs';
import { loadConfig, loadPages } from './specdoc.mjs';
import { projectModel } from './lib/project.mjs';
import { mapData } from './lib/map.mjs';
import { pruneSuggestions, usageLine } from './lib/usage.mjs';

const TOOL = path.join(path.dirname(fileURLToPath(import.meta.url)), 'specdoc.mjs');
const DAY = 86400000;
const fresh = () => ({ v: 1, since: null, events: 0, sessions: {}, pages: {}, pairs: {} });

function proj(files = {}, { gitDir = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoctor-usage-'));
  if (gitDir) fs.mkdirSync(path.join(dir, '.git'));
  const put = (rel, text) => { const abs = path.join(dir, rel); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, text); };
  for (const [k, v] of Object.entries(files)) put(k, v);
  const page = (id, fields = {}, body = 'A page.') => {
    const f = { id, title: `Title ${id}`, status: 'built', summary: `Summary of ${id}.`, ...fields };
    put(`docs/pages/${id}.md`, `---\n${Object.entries(f).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n${body}\n`);
  };
  const run = (args, input) => {
    const r = spawnSync(process.execPath, [TOOL, ...args], { cwd: dir, encoding: 'utf8', input });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  const hook = (event, input = {}, sid = 's1') => {
    const r = run(['hook', event], JSON.stringify({ session_id: sid, cwd: dir, ...input }));
    assert.equal(r.code, 0);
  };
  const model = () => { const root = path.join(dir, 'docs/pages'); const config = loadConfig(root); const { pages, byId } = loadPages(root); return { m: projectModel(root, dir, config, pages), byId }; };
  const setUsage = (u) => { fs.mkdirSync(path.join(dir, '.specdoctor'), { recursive: true }); fs.writeFileSync(usageFile(dir), JSON.stringify(u)); };
  return { dir, put, page, run, hook, model, setUsage, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

function git(dir, args, env = {}) {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, ...env } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}
const commitAt = (dir, msg, daysAgo) => { const d = new Date(Date.now() - daysAgo * DAY).toISOString(); git(dir, ['add', '-A']); git(dir, ['commit', '-q', '-m', msg], { GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d }); };

// ---------- the counters ----------

test('usage counters: delivered and owed once per page per session; co-reads per pair; stamps count every time', () => {
  const u = fresh();
  applyUsage(u, { t: '2026-12-01T00:00:00Z', session: 'a', kind: 'read', pages: ['x', 'y'] });
  applyUsage(u, { t: '2026-12-01T00:01:00Z', session: 'a', kind: 'read', pages: ['x'] }); // same session: not again
  applyUsage(u, { t: '2026-12-01T00:02:00Z', session: 'a', kind: 'edit', pages: ['z'] });
  applyUsage(u, { t: '2026-12-01T00:02:00Z', session: 'a', kind: 'owed', pages: ['z'] });
  applyUsage(u, { t: '2026-12-01T00:03:00Z', session: 'a', kind: 'owed', pages: ['z'] });
  applyUsage(u, { t: '2026-12-02T00:00:00Z', session: 'b', kind: 'start', pages: ['x', 'y'] });
  applyUsage(u, { t: '2026-12-02T00:00:00Z', session: 'b', kind: 'stop', pages: ['x'] }); // not a delivery
  applyUsage(u, { t: '2026-12-02T00:00:00Z', session: 'b', kind: 'comment', pages: ['x'] });
  applyUsage(u, { t: '2026-12-03T00:00:00Z', session: null, kind: 'read', pages: ['x'] });
  applyUsage(u, { t: '2026-12-03T00:00:00Z', session: null, kind: 'read', pages: ['x'] }); // no session: every time
  assert.equal(u.since, '2026-12-01T00:00:00Z');
  assert.deepEqual([u.pages.x.delivered, u.pages.y.delivered, u.pages.z.delivered], [4, 2, 1]);
  assert.equal(u.pages.x.lastDelivered, '2026-12-03T00:00:00Z');
  assert.deepEqual([u.pages.z.owed, u.pages.z.lastOwed], [1, '2026-12-01T00:02:00Z']);
  assert.deepEqual(u.pairs, { 'x|y': 2, 'x|z': 1, 'y|z': 1 });

  applyUsage(u, { session: null, kind: 'stamp', pages: ['x', 'y'] }); // unknown: neither
  applyUsage(u, { session: null, kind: 'stamp', pages: ['x', 'y'], pageChanged: false, auto: true });
  applyUsage(u, { session: null, kind: 'stamp', pages: ['x', 'y'], pageChanged: { x: true, y: false } });
  applyUsage(u, { session: null, kind: 'stamp', pages: ['x', 'y'], pageChanged: ['y'], auto: ['x'] });
  assert.deepEqual([u.pages.x.stamps, u.pages.x.unchanged, u.pages.x.changed, u.pages.x.auto], [4, 2, 1, 2], 'a list names the pages it is true for');
  assert.deepEqual([u.pages.y.stamps, u.pages.y.unchanged, u.pages.y.changed, u.pages.y.auto], [4, 2, 1, 1]);
});

test('usage counters: only the last sessions are remembered and only the top pairs kept', () => {
  const u = fresh();
  for (let s = 0; s < USAGE_SESSIONS + 10; s++) {
    const t = new Date(Date.UTC(2026, 0, 1) + s * 60000).toISOString();
    applyUsage(u, { t, session: `s${s}`, kind: 'read', pages: ['hot-a', 'hot-b'] });
    for (let k = 0; k < 20; k++) applyUsage(u, { t, session: `s${s}`, kind: 'read', pages: [`p${s}-${k}`] });
  }
  assert.equal(Object.keys(u.sessions).length, USAGE_SESSIONS);
  assert.ok(!u.sessions.s0 && u.sessions[`s${USAGE_SESSIONS + 9}`], 'the oldest sessions go');
  assert.ok(Object.keys(u.pairs).length <= USAGE_PAIRS * 1.25);
  assert.equal(u.pairs['hot-a|hot-b'], USAGE_SESSIONS + 10, 'the strongest pair survives every cut');
});

test('usage counters: hooks and stamp fill .specdoctor/usage.json; a corrupt file starts over and nothing throws', () => {
  const p = proj({ 'src/a.ts': 'export const A = 1;\n', 'src/b.ts': 'export const B = 2;\n' });
  p.page('a', { code: '[src/a.ts]' });
  p.page('b', { code: '[src/b.ts]' });
  p.run(['stamp', 'a', 'b']);
  p.hook('session-start');
  p.hook('post-tool', { tool_name: 'Read', tool_input: { file_path: 'src/a.ts' } });
  p.hook('post-tool', { tool_name: 'Read', tool_input: { file_path: 'src/a.ts' } });
  fs.writeFileSync(path.join(p.dir, 'src/b.ts'), 'export const B = 3;\n'); // a real change: an edit that changes no stamp owes nothing
  p.hook('post-tool', { tool_name: 'Edit', tool_input: { file_path: 'src/b.ts' } });
  p.hook('post-tool', { tool_name: 'Read', tool_input: { file_path: 'src/a.ts' } }, 's2');
  const u = readUsage(p.dir);
  assert.deepEqual([u.pages.a.delivered, u.pages.b.delivered, u.pages.b.owed, u.pages.a.stamps], [2, 1, 1, 1]);
  assert.equal(u.pairs['a|b'], 1);

  const out = p.run(['usage']);
  assert.equal(out.code, 0);
  assert.match(out.out, /^page\s+delivered\s+last\s+owed\s+stamps\s+unchanged\s+auto/);
  assert.match(out.out, /\na\s+2\s+0d ago\s+0\s+1\s+0\s+0\n/);
  assert.match(out.out, /re-stamps that changed nothing: 0 of 2\./, "stamp events now record pageChanged");
  const json = JSON.parse(p.run(['usage', '--json']).out);
  assert.equal(json.summary.stamps, 2);
  assert.equal(json.pages[0].id, 'a');

  fs.writeFileSync(usageFile(p.dir), '{"v":1,"pag');
  assert.deepEqual(readUsage(p.dir).pages, {});
  assert.ok(trailAppend(p.dir, { session: 's3', kind: 'read', pages: ['a'] }));
  assert.equal(readUsage(p.dir).pages.a.delivered, 1, 'counting starts over');
  assert.ok(trailAppend('\0bad', { kind: 'read', pages: ['a'] }) === null);
  p.done();
});

test('usage: the summary line counts only stamps that recorded whether the page changed', () => {
  const p = proj({ 'src/a.ts': 'export const A = 1;\n' });
  p.page('a', { code: '[src/a.ts]' });
  const u = fresh();
  for (let i = 0; i < 4; i++) applyUsage(u, { session: null, kind: 'stamp', pages: ['a'], pageChanged: i === 0 });
  applyUsage(u, { session: null, kind: 'stamp', pages: ['a'] });
  p.setUsage(u);
  assert.match(p.run(['usage']).out, /re-stamps that changed nothing: 3 of 4 \(1 more did not record it\)\./);
  p.done();
});

// ---------- prune ----------

test('prune: not judged on a young counter; then idle pages, and merge candidates by co-read, same claim and folder', () => {
  const p = proj({ 'src/x/a.ts': 'export function one() {}\nexport function two() {}\n', 'src/x/b.ts': 'export const B = 1;\n', 'src/y/c.ts': 'export const C = 1;\n', 'src/y/d.ts': 'export const D = 1;\n', 'src/big.ts': 'export function f() {}\nexport function g() {}\n' });
  p.put('docs/pages/specdoc.json', JSON.stringify({ areas: { x: ['src/x', 'src/big.ts'], y: 'src/y' } }));
  p.page('pa', { code: '[src/x/a.ts]' });
  p.page('pb', { code: '[src/x/b.ts]' }); // same folder as pa (whole files)
  p.page('pc', { code: '[src/y/c.ts]' });
  p.page('pd', { code: '[src/y/d.ts]', area: 'x' }); // read with pc, but another area
  p.page('pf', { code: '[src/big.ts#f]' });
  p.page('pg', { code: '[src/big.ts#g]' }); // anchors of one file: separate on purpose
  p.page('pe', { code: '[src/y/c.ts]' }); // same claim as pc
  p.page('why', { type: 'decision', status: 'live' });
  p.page('long', { code: '[src/y/d.ts]', area: 'y' }, 'word '.repeat(200));

  const now = Date.now();
  const u = fresh();
  u.since = new Date(now - 5 * DAY).toISOString();
  p.setUsage(u);
  let r = p.run(['prune']);
  assert.match(r.out, /Idle pages: not judged\. The counters have run 5 days; prune needs 42/);
  assert.match(p.run(['prune', '--days', '3']).out, /Idle pages \(\d+\)/);
  assert.equal(p.run(['prune', '--days', 'x']).code, 2);

  u.since = new Date(now - 60 * DAY).toISOString();
  for (let s = 0; s < 4; s++) applyUsage(u, { t: new Date(now - (10 + s) * DAY).toISOString(), session: `s${s}`, kind: 'read', pages: ['pc', 'pa'] });
  applyUsage(u, { t: new Date(now - 50 * DAY).toISOString(), session: 'old', kind: 'read', pages: ['pb'] });
  p.setUsage(u);
  const { m } = p.model();
  r = pruneSuggestions(m, u, { now });
  assert.ok(r.enough);
  assert.deepEqual(r.idle.map((x) => x.id).sort(), ['long', 'pb', 'pd', 'pe', 'pf', 'pg'], 'no git: page edit times unknown; why claims no code');
  assert.equal(r.idle.find((x) => x.id === 'pb').lastDelivered.slice(0, 10), new Date(now - 50 * DAY).toISOString().slice(0, 10));
  assert.equal(r.noCode, 1);
  const pairs = r.merge.map((x) => `${x.a}+${x.b}`);
  assert.deepEqual(pairs, ['pc+pe', 'pa+pb'], 'pc+pa are read together but in two areas; pf+pg are anchors; long is not small');
  assert.match(r.merge[0].why, /both claim src\/y\/c\.ts/);
  assert.match(r.merge[1].why, /both claim files in src\/x\//);

  // read together in most sessions: the strongest reason
  for (let s = 0; s < 3; s++) applyUsage(u, { t: new Date(now - DAY).toISOString(), session: `t${s}`, kind: 'read', pages: ['pf', 'pg'] });
  r = pruneSuggestions(m, u, { now });
  assert.deepEqual([r.merge[0].a, r.merge[0].b, r.merge[0].why], ['pf', 'pg', 'delivered together in 3 of 3 sessions']);
  p.setUsage(u);
  const text = p.run(['prune']).out;
  assert.match(text, /Idle pages \(\d+\): built or live, claim code/);
  assert.match(text, /pf \+ pg {2}\(x, \d+ words together\): delivered together in 3 of 3 sessions/);
  assert.match(text, /\(1 page claims no code/);
  assert.match(text, /Suggestions only: nothing was changed\./);
  const json = JSON.parse(p.run(['prune', '--json']).out);
  assert.equal(json.days, 42);

  // the map's Prune lens gets the same lists
  const { m: m2, byId } = p.model();
  const d = mapData(m2, byId, { now: now / 1000 });
  assert.ok(d.prune.idle.length && d.prune.merge.length);
  assert.deepEqual(d.prune.usage, { days: 42, counted: 60, enough: true });
  p.done();
});

test('prune: with git, a page edited inside the window is not idle', () => {
  const p = proj({ 'src/a.ts': 'export const A = 1;\n', 'src/b.ts': 'export const B = 1;\n' }, { gitDir: false });
  git(p.dir, ['init', '-q', '-b', 'main']);
  p.page('old', { code: '[src/a.ts]' });
  commitAt(p.dir, 'old page', 100);
  p.page('new', { code: '[src/b.ts]' });
  commitAt(p.dir, 'new page', 2);
  const u = fresh();
  u.since = new Date(Date.now() - 90 * DAY).toISOString();
  const { m } = p.model();
  assert.deepEqual(pruneSuggestions(m, u).idle.map((x) => x.id), ['old']);
  p.done();
});

// ---------- overview ----------

test('overview: one Usage line only when prune has idle pages or most re-stamps changed nothing', () => {
  const p = proj({ 'src/a.ts': 'export const A = 1;\n' });
  p.page('a', { code: '[src/a.ts]' });
  p.run(['stamp', 'a']);
  const u = fresh();
  u.since = new Date().toISOString();
  applyUsage(u, { session: 's', kind: 'read', pages: ['a'] });
  p.setUsage(u);
  assert.doesNotMatch(p.run(['overview']).out, /Usage:/);
  for (let i = 0; i < 10; i++) applyUsage(u, { session: null, kind: 'stamp', pages: ['a'], pageChanged: i > 7 });
  p.setUsage(u);
  assert.match(p.run(['overview']).out, /\nUsage: re-stamps that changed nothing: 8 of 10 \(`.*usage`\)\.\n/);
  u.since = new Date(Date.now() - 50 * DAY).toISOString();
  u.pages.a.lastDelivered = new Date(Date.now() - 45 * DAY).toISOString();
  p.setUsage(u);
  const { m } = p.model();
  assert.match(usageLine(m, 'specdoc'), /^Usage: 1 page not delivered or owed in 42 days \(`specdoc prune`\); re-stamps/);
  p.done();
});

// ---------- which code deserves a page ----------

test('coverage ranking: settled and most imported first, churning files last; survey marks them; no git is fan-in only', () => {
  const files = {
    'src/core.ts': 'export const CORE = 1;\nexport function core() {}\n',
    'src/a.ts': "import { core } from './core';\nexport function a() { return core(); }\n",
    'src/b.ts': "import { core } from './core';\nimport { a } from './a';\nexport function b() { return a() + core(); }\n",
    'src/busy.ts': "import { core } from './core';\nexport function busy() { return core(); }\n",
  };
  const p = proj(files, { gitDir: false });
  p.put('docs/pages/specdoc.json', JSON.stringify({ coverage: { src: ['src'] } }));
  p.page('b', { code: '[src/b.ts]' });
  git(p.dir, ['init', '-q', '-b', 'main']);
  commitAt(p.dir, 'start', 200);
  for (let i = 0; i < 3; i++) { p.put('src/busy.ts', files['src/busy.ts'] + `// ${i}\n`); commitAt(p.dir, `busy ${i}`, 5 - i); }
  p.put('src/new.ts', 'export const N = 1;\n');
  const out = p.run(['coverage']).out;
  assert.match(out, /^Deserves a page first \(2\): settled and depended on\n {2}src\/core\.ts {2}settled 200 days, used by 3 files\n {2}src\/a\.ts {2}settled 200 days, used by 1 file\n/);
  assert.match(out, /Still changing \(2\): a page can wait \(or use status: sketch\)\n {2}src\/busy\.ts {2}3 commits in 30 days, used by 0 files\n {2}src\/new\.ts {2}not committed yet, used by 0 files\n/);
  assert.match(out, /Unclaimed \(4\):/, 'the folder listing follows as before');
  const json = JSON.parse(p.run(['coverage', '--json']).out);
  assert.deepEqual(json.ranked.map((r) => [r.file, r.importers, r.changing]), [['src/core.ts', 3, false], ['src/a.ts', 1, false], ['src/busy.ts', 0, true], ['src/new.ts', 0, true]]);
  assert.match(p.run(['survey']).out, /busy: src\/busy\.ts.*\(still changing: a page can wait, or use status: sketch\)/);
  p.done();

  const q = proj(files);
  q.put('docs/pages/specdoc.json', JSON.stringify({ coverage: { src: ['src'] } }));
  q.page('b', { code: '[src/b.ts]' });
  const plain = q.run(['coverage']).out;
  assert.match(plain, /^Deserves a page first \(2\): settled and depended on\n {2}src\/core\.ts {2}used by 3 files\n/);
  assert.doesNotMatch(plain, /Still changing/);
  q.done();
});

// Tests for the baseline, SARIF output and hook levels. Every fixture is a fresh temp project with a .git folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { classify, keyOf, applyBaseline } from './lib/baseline.mjs';
import { toSarif } from './lib/sarif.mjs';
import { report } from './lib/ci.mjs';

const TOOL = path.join(path.dirname(fileURLToPath(import.meta.url)), 'specdoc.mjs');

function proj(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoctor-ci-'));
  fs.mkdirSync(path.join(dir, '.git'));
  const put = (rel, text) => { const abs = path.join(dir, rel); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, text); };
  for (const [k, v] of Object.entries(files)) put(k, v);
  const page = (id, fields = {}, body = '') => {
    const f = { id, title: `Title ${id}`, status: 'built', summary: `Summary of ${id}.`, ...fields };
    put(`docs/pages/${id}.md`, `---\n${Object.entries(f).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n${body}\n`);
  };
  const run = (args, input) => { const r = spawnSync(process.execPath, [TOOL, ...args], { cwd: dir, encoding: 'utf8', input }); return { code: r.status, out: r.stdout, err: r.stderr }; };
  return { dir, put, page, run, read: (rel) => fs.readFileSync(path.join(dir, rel), 'utf8'), done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

const SRC = { 'src/a.js': 'export const LIMIT = 60;\n' };
// one failing fact (the file says 60), one stale-free page
const failing = (p, n = 50) => { p.put('src/a.js', `export const LIMIT = ${n === 50 ? 60 : n};\n`); p.page('a', { code: '[src/a.js]' }, '```facts\nsrc/a.js: LIMIT = 50\n```'); p.run(['stamp', 'a']); p.run(['index']); };

// ---------- baseline ----------

test('baseline key: page + kind + target; numbers in the note and word counts do not change it', () => {
  const f1 = { level: 'error', file: 'a.md', id: 'a', message: 'fact fails: src/a.js: LIMIT = 50 (file says 60)' };
  const f2 = { ...f1, message: 'fact fails: src/a.js: LIMIT = 50 (file says 75)' };
  assert.equal(keyOf(f1), 'a|fact-fails|src/a.js: LIMIT = 50');
  assert.equal(keyOf(f1), keyOf(f2));
  assert.notEqual(keyOf(f1), keyOf({ ...f1, id: 'b' }));
  assert.notEqual(keyOf(f1), keyOf({ ...f1, message: 'fact fails: src/a.js: LIMIT = 51 (file says 60)' }));
  const w = (n) => keyOf({ level: 'warning', file: 'a.md', id: 'a', message: `body is ${n} words (limit 900; the facts block does not count)` });
  assert.equal(w(901), w(1400));
  assert.equal(classify({ message: 'src/x.js#f changed since stamped' }).target, 'src/x.js#f');
  assert.equal(classify({ message: 'something new 12' }).target, 'something new #');
});

test('check --baseline-write records findings; check then reports them as known and passes', () => {
  const p = proj();
  failing(p);
  assert.equal(p.run(['check']).code, 1);
  const w = p.run(['check', '--baseline-write']);
  assert.equal(w.code, 0);
  assert.match(w.out, /baseline written: 1 findings/);
  const file = JSON.parse(p.read('docs/pages/specdoc-baseline.json'));
  assert.equal(file.version, 1);
  assert.deepEqual(file.findings.map((x) => [x.key, x.page, x.kind, x.target, x.level]), [['a|fact-fails|src/a.js: LIMIT = 50', 'a', 'fact-fails', 'src/a.js: LIMIT = 50', 'error']]);
  const r = p.run(['check']);
  assert.equal(r.code, 0);
  assert.match(r.out, /INFO a\.md: known: fact fails: src\/a\.js: LIMIT = 50 \(file says 60\)/);
  assert.match(r.out, /1 pages, 0 errors, 0 warnings, 1 baselined/);
  // the number in the note changes: still the same finding
  p.put('src/a.js', 'export const LIMIT = 75;\n');
  p.run(['stamp', 'a']);
  assert.equal(p.run(['check']).code, 0);
  // --no-baseline ignores the file
  assert.equal(p.run(['check', '--no-baseline']).code, 1);
  p.done();
});

test('baseline: a new finding fails, a fixed one is reported and --baseline-write prunes it; json marks known ones', () => {
  const p = proj();
  failing(p);
  p.run(['check', '--baseline-write']);
  p.page('b', { code: '[src/a.js]' }, '```facts\nsrc/a.js: LIMIT = 1\n```');
  p.run(['stamp', 'b']);
  p.run(['index']);
  const r = p.run(['check']);
  assert.equal(r.code, 1, 'the new failing fact counts');
  assert.match(r.out, /ERROR b\.md: fact fails/);
  assert.match(r.out, /1 errors, .*1 baselined/);
  const j = JSON.parse(p.run(['check', '--json']).out);
  assert.equal(j.errors.length, 1);
  assert.equal(j.known.length, 1);
  assert.equal(j.known[0].baselined, true);
  assert.deepEqual(j.fixed, []);
  // fix page a's fact: the baseline entry is fixed
  p.put('src/a.js', 'export const LIMIT = 50;\n');
  p.page('b', { code: '[src/a.js]' }, '```facts\nsrc/a.js: LIMIT = 50\n```');
  p.run(['stamp', 'a', 'b']);
  const ok = p.run(['check']);
  assert.equal(ok.code, 0);
  assert.match(ok.out, /INFO fixed, remove from baseline: a\|fact-fails\|src\/a\.js: LIMIT = 50/);
  assert.match(ok.out, /1 fixed/);
  p.run(['check', '--baseline-write']);
  assert.deepEqual(JSON.parse(p.read('docs/pages/specdoc-baseline.json')).findings, []);
  assert.doesNotMatch(p.run(['check']).out, /fixed/);
  p.done();
});

test('baseline: a broken baseline file is a usage error; info findings are never baselined', () => {
  const p = proj(SRC);
  p.page('a', { code: '[src/a.js]' }, '');
  p.put('docs/pages/specdoc-baseline.json', '{ nope');
  const r = p.run(['check']);
  assert.equal(r.code, 2);
  assert.match(r.err, /specdoc-baseline\.json: invalid JSON/);
  const keys = applyBaseline({ errors: [], warnings: [], info: [{ level: 'info', file: 'a.md', id: 'a', message: 'planned fact fails: x' }] }, { keys: new Set(['a|other|planned fact fails: x']) });
  assert.equal(keys.info.length, 1);
  p.done();
});

test('ci report: baselined findings are not annotations; one summary line says how many', () => {
  const data = { ok: true, errors: [], warnings: [], known: [{ level: 'error', file: 'a.md', id: 'a', message: 'fact fails: x', baselined: true }, { level: 'warning', file: 'b.md', id: 'b', message: 'no stamps', baselined: true }], fixed: ['c|stale|x'] };
  const r = report({ status: 0, stdout: JSON.stringify(data), stderr: '' }, { pagesDir: 'docs/pages' });
  assert.deepEqual(r.annotations, []);
  assert.equal(r.failed, false);
  assert.equal(r.counts.known, 2);
  assert.match(r.summary, /2 known findings in the baseline \(not counted\)/);
  assert.match(r.summary, /1 baselined finding fixed/);
  assert.equal(report({ status: 0, stdout: JSON.stringify(data), stderr: '' }, { failOn: 'warning' }).failed, false);
});

test('baseline: a broken boundary is keyed per import; a new breaking import is new, a moved line is not', () => {
  const p = proj({ 'src/ui/a.js': "import { q } from '../db/q.js';\n", 'src/db/q.js': 'export const q = 1;\n', 'src/db/r.js': 'export const r = 1;\n' });
  p.put('docs/pages/specdoc.json', JSON.stringify({ areas: { ui: 'src/ui', db: 'src/db' } }));
  p.page('arch', {}, '```facts\narea ui never uses db\n```');
  p.run(['index']);
  assert.equal(p.run(['check']).code, 1);
  p.run(['check', '--baseline-write']);
  const keys = JSON.parse(p.read('docs/pages/specdoc-baseline.json')).findings.map((x) => x.key);
  assert.deepEqual(keys, ['arch|boundary|area ui never uses db|src/ui/a.js->../db/q.js']);
  assert.equal(p.run(['check']).code, 0);
  p.put('src/ui/a.js', "// moved down\n\nimport { q } from '../db/q.js';\n");
  assert.equal(p.run(['check']).code, 0, 'a moved line is the same import');
  p.put('src/ui/b.js', "import { r } from '../db/r.js';\n");
  const r = p.run(['check']);
  assert.equal(r.code, 1, 'a new breaking import is new');
  assert.match(r.out, /new: src\/ui\/b\.js->\.\.\/db\/r\.js/);
  const j = JSON.parse(p.run(['check', '--json']).out);
  assert.equal(j.errors.length, 1);
  assert.equal(j.known.length, 0);
  assert.deepEqual(j.fixed, [], 'the known import still breaks, so it is not fixed');
  p.run(['check', '--baseline-write']);
  assert.equal(JSON.parse(p.read('docs/pages/specdoc-baseline.json')).findings.length, 2);
  assert.equal(p.run(['check']).code, 0);
  p.done();
});

// ---------- SARIF ----------

const FACT_F = { level: 'error', file: 'a.md', id: 'a', message: 'fact fails: area ui never uses db (1 import breaks it: src/ui/banner.js:2 imports "../db/q")' };
const STALE_F = { level: 'warning', file: 'sub/b.md', id: 'b', message: 'src/b.js#f changed since stamped' };

test('sarif: 2.1.0 shape, rules per kind, levels, page primary location, code as related location', () => {
  const s = toSarif({ errors: [FACT_F], warnings: [STALE_F, { level: 'warning', file: 'specdoc.json', id: null, message: 'unknown key "x"' }] }, { pagesDir: 'docs/pages/' });
  assert.equal(s.version, '2.1.0');
  assert.match(s.$schema, /sarif-2\.1\.0/);
  assert.equal(s.runs.length, 1);
  const run = s.runs[0];
  assert.equal(run.tool.driver.name, 'specdoctor');
  assert.deepEqual(run.tool.driver.rules.map((r) => r.id), ['specdoctor/fact-fails', 'specdoctor/stale', 'specdoctor/unknown-key']);
  for (const r of run.tool.driver.rules) assert.ok(r.shortDescription.text.length > 10);
  const [a, b, c] = run.results;
  assert.equal(a.level, 'error');
  assert.equal(a.ruleId, 'specdoctor/fact-fails');
  assert.deepEqual(a.locations[0].physicalLocation, { artifactLocation: { uri: 'docs/pages/a.md' }, region: { startLine: 1 } });
  assert.deepEqual(a.relatedLocations[0].physicalLocation, { artifactLocation: { uri: 'src/ui/banner.js' }, region: { startLine: 2 } });
  assert.equal(b.level, 'warning');
  assert.equal(b.locations[0].physicalLocation.artifactLocation.uri, 'docs/pages/sub/b.md');
  assert.equal(b.relatedLocations[0].physicalLocation.artifactLocation.uri, 'src/b.js');
  assert.equal(c.locations[0].physicalLocation.artifactLocation.uri, 'specdoc.json');
  assert.equal(c.relatedLocations, undefined);
  for (const r of run.results) assert.ok(r.message.text && r.partialFingerprints['specdoctorKey/v1']);
  assert.equal(a.partialFingerprints['specdoctorKey/v1'], keyOf(FACT_F));
});

test('sarif: baselined findings are notes with a suppression; a code folder prefix is applied to code uris', () => {
  const s = toSarif({ errors: [FACT_F], warnings: [], known: [{ ...STALE_F, baselined: true }], fixed: [] }, { pagesDir: 'x/docs/pages', codeBase: 'x' });
  const [a, known] = s.runs[0].results;
  assert.equal(a.baselineState, 'new');
  assert.equal(a.relatedLocations[0].physicalLocation.artifactLocation.uri, 'x/src/ui/banner.js');
  assert.equal(known.level, 'note');
  assert.equal(known.baselineState, 'unchanged');
  assert.equal(known.suppressions[0].kind, 'external');
});

test('check --sarif writes the file (default specdoctor.sarif), - prints to stdout', () => {
  const p = proj();
  failing(p);
  const r = p.run(['check', '--sarif']);
  assert.equal(r.code, 1);
  const s = JSON.parse(p.read('specdoctor.sarif'));
  assert.equal(s.version, '2.1.0');
  assert.equal(s.runs[0].results[0].ruleId, 'specdoctor/fact-fails');
  assert.equal(s.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri, 'docs/pages/a.md');
  const out = p.run(['check', '--sarif', '-']);
  assert.equal(JSON.parse(out.out).runs[0].tool.driver.name, 'specdoctor');
  p.run(['check', '--sarif', 'custom.sarif']);
  assert.ok(fs.existsSync(path.join(p.dir, 'custom.sarif')));
  p.done();
});

test('the action CLI (lib/ci.mjs --sarif) writes SARIF next to its annotations', () => {
  const p = proj();
  failing(p);
  const r = spawnSync(process.execPath, [path.join(path.dirname(TOOL), 'lib', 'ci.mjs'), '--path', p.dir, '--pages', path.join(p.dir, 'docs/pages'), '--sarif', 'out.sarif'], { cwd: p.dir, encoding: 'utf8', env: { ...process.env, GITHUB_WORKSPACE: p.dir, GITHUB_STEP_SUMMARY: '' } });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^::error file=docs\/pages\/a\.md/m);
  assert.equal(JSON.parse(p.read('out.sarif')).runs[0].results.length, 1);
  p.done();
});

// ---------- hook levels ----------

const APP = { 'src/v.js': 'export const MAX = 50;\n' };
function hookRun(level) {
  const p = proj(APP);
  p.page('v', { code: '[src/v.js]' }, '```facts\nsrc/v.js: MAX = 50\n```');
  p.run(['stamp', 'v']);
  if (level) p.put('docs/pages/specdoc.json', JSON.stringify({ hooks: { level } }));
  const sid = `lv-${path.basename(p.dir)}`;
  const hook = (event, input = {}) => { const r = p.run(['hook', event], JSON.stringify({ session_id: sid, cwd: p.dir, ...input })); assert.equal(r.code, 0); return r.out.trim() ? JSON.parse(r.out) : null; };
  const trail = () => fs.readFileSync(path.join(p.dir, '.specdoctor', 'trail.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const play = () => {
    const start = hook('session-start');
    const read = hook('post-tool', { tool_name: 'Read', tool_input: { file_path: 'src/v.js' } });
    p.put('src/v.js', 'export const MAX = 51;\n');
    const edit = hook('post-tool', { tool_name: 'Edit', tool_input: { file_path: 'src/v.js' } });
    const stop = hook('stop');
    return { start, read, edit, stop, stop2: hook('stop', { stop_hook_active: true }) };
  };
  return { p, hook, trail, play };
}

test('hook level block (the default, also when set): notes arrive and Stop sends the agent back once', () => {
  for (const level of [null, 'block']) {
    const h = hookRun(level);
    const r = h.play();
    assert.match(r.start.hookSpecificOutput.additionalContext, /overview/);
    assert.match(r.read.hookSpecificOutput.additionalContext, /described by/);
    assert.match(r.edit.hookSpecificOutput.additionalContext, /leaves v owed/);
    assert.equal(r.stop.decision, 'block');
    assert.match(r.stop.reason, /- v: /);
    assert.equal(r.stop2, null);
    h.p.done();
  }
});

test('hook level warn: notes still arrive, Stop only says (systemMessage), never blocks', () => {
  const h = hookRun('warn');
  const r = h.play();
  assert.match(r.start.hookSpecificOutput.additionalContext, /overview/);
  assert.match(r.edit.hookSpecificOutput.additionalContext, /leaves v owed/);
  assert.equal(r.stop.decision, undefined);
  assert.match(r.stop.systemMessage, /pages you touched are owed/);
  assert.match(r.stop.systemMessage, /- v: /);
  assert.equal(r.stop2, null);
  h.p.done();
});

test('hook level observe: nothing injected, Stop silent, the trail still records', () => {
  const h = hookRun('observe');
  const r = h.play();
  assert.deepEqual([r.start, r.read, r.edit, r.stop, r.stop2], [null, null, null, null, null]);
  const kinds = h.trail().map((e) => e.kind);
  for (const k of ['start', 'read', 'edit', 'owed', 'stop']) assert.ok(kinds.includes(k), `trail has ${k}: ${kinds}`);
  assert.deepEqual(h.trail().find((e) => e.kind === 'stop').pages, ['v']);
  h.p.done();
});

test('hook level: an unknown level is a config error', () => {
  const p = proj(APP);
  p.page('v', { code: '[src/v.js]' }, '');
  p.put('docs/pages/specdoc.json', '{ "hooks": { "level": "loud" } }');
  const r = p.run(['check']);
  assert.equal(r.code, 2);
  assert.match(r.err, /hooks must be/);
  p.done();
});

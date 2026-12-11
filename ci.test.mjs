// Tests for lib/ci.mjs (the GitHub Action's formatter). Fixtures are check --json output; one test runs the real tool on a broken temp project.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { report, parseArgs } from './lib/ci.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CI = path.join(HERE, 'lib', 'ci.mjs');
const raw = (o) => ({ status: 0, stdout: JSON.stringify(o), stderr: '' });
const STALE = { level: 'warning', file: 'a.md', id: 'a', message: 'src/a.js changed since stamped' };
const FACT = { level: 'error', file: 'sub/b.md', id: 'b', message: 'fact failed: src/b.js: has "x|y"\nsecond line, 100%' };

test('clean check: success summary, no annotations, passes', () => {
  const r = report(raw({ ok: true, errors: [], warnings: [] }));
  assert.deepEqual(r.annotations, []);
  assert.match(r.summary, /checks clean/);
  assert.equal(r.failed, false);
});

test('changed-since-stamped is a warning and does not fail by default', () => {
  const r = report(raw({ ok: true, errors: [], warnings: [STALE] }), { pagesDir: 'docs/pages' });
  assert.equal(r.failed, false);
  assert.equal(r.counts.stale, 1);
  assert.equal(r.annotations[0], '::warning file=docs/pages/a.md,line=1,title=specdoctor%3A a::src/a.js changed since stamped (re-read the page, then stamp)');
  assert.match(r.summary, /\| :warning: warning \| a \| src\/a\.js changed since stamped/);
});

test('errors fail, are escaped, and name the page file under the pages dir', () => {
  const r = report(raw({ ok: false, errors: [FACT], warnings: [STALE] }), { pagesDir: 'sub/docs\\pages/' });
  assert.equal(r.failed, true);
  assert.equal(r.annotations[0], '::error file=sub/docs/pages/sub/b.md,line=1,title=specdoctor%3A b::fact failed: src/b.js: has "x|y"%0Asecond line, 100%25');
  assert.match(r.summary, /1 error, 1 warning \(1 entry changed since stamped/);
  assert.match(r.summary, /has "x\\\|y" second line/); // pipe escaped, newline flattened for the table
});

test('fail-on: warning fails on any warning; none never fails', () => {
  const o = raw({ ok: true, errors: [], warnings: [STALE] });
  assert.equal(report(o, { failOn: 'warning' }).failed, true);
  assert.equal(report(raw({ ok: false, errors: [FACT], warnings: [] }), { failOn: 'none' }).failed, false);
});

test('findings without a page file (config) point at the file as given; unparsable output fails with the reason', () => {
  const r = report(raw({ ok: true, errors: [], warnings: [{ level: 'warning', file: 'specdoc.json', id: null, message: 'unknown key "x"' }] }), {});
  assert.match(r.annotations[0], /^::warning file=specdoc\.json,line=1,title=specdoctor::unknown key/);
  const bad = report({ status: 2, stdout: '', stderr: 'specdoc: pages root not found: docs/pages\n' }, { failOn: 'none' });
  assert.equal(bad.failed, true);
  assert.match(bad.annotations[0], /^::error title=specdoctor::specdoctor check could not run: specdoc: pages root not found/);
});

test('parseArgs rejects unknown options and bad fail-on', () => {
  assert.equal(parseArgs([]).failOn, 'error');
  assert.throws(() => parseArgs(['--fail-on', 'sometimes']), /fail-on/);
  assert.throws(() => parseArgs(['--nope', 'x']), /bad argument/);
});

test('end to end on a broken temp project: exit 1, annotation on the page, summary file written', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoctor-ci-'));
  try {
    fs.mkdirSync(path.join(dir, 'docs', 'pages'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'a.js'), 'export const LIMIT = 3;\n');
    fs.writeFileSync(path.join(dir, 'docs', 'pages', 'limit.md'),
      '---\nid: limit\ntitle: Limit\nstatus: built\nsummary: The limit.\ncode: [a.js]\n---\nThe limit is stated.\n\n```facts\na.js: LIMIT = 99\n```\n');
    const summary = path.join(dir, 'summary.md');
    const run = (args) => spawnSync(process.execPath, [CI, '--path', dir, ...args], { encoding: 'utf8', cwd: dir, env: { ...process.env, GITHUB_STEP_SUMMARY: summary, GITHUB_WORKSPACE: dir } });
    const r = run([]);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /^::error file=docs\/pages\/limit\.md,line=1,title=specdoctor%3A limit::/m);
    assert.match(fs.readFileSync(summary, 'utf8'), /\| :x: error \| limit \|/);
    assert.equal(run(['--fail-on', 'none']).status, 0);
    assert.equal(run(['--pages', 'nowhere']).status, 1); // check could not run
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

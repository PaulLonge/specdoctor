// Tests for cold start (docs/pages/cold-start.md): `setup` on an existing project, and the hook notes that get area pages and
// detail pages written as the work reaches the code. Run: node --test "*.test.mjs". Every fixture is a fresh temp dir.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOL = path.join(path.dirname(fileURLToPath(import.meta.url)), 'specdoc.mjs');

// a small JS project with code and no pages: src/db/q.js is imported by 3 files, src/db/rare.js by 1
const CODE = {
  'package.json': '{ "name": "shop" }\n',
  'src/db/q.js': 'export const LIMIT = 5;\nexport function q() { return LIMIT; }\n',
  'src/db/rare.js': 'export const rare = () => 1;\n',
  'src/ui/view.js': "import { q } from '../db/q.js';\nimport { rare } from '../db/rare.js';\nexport const view = () => q() + rare();\n",
  'src/ui/list.js': "import { q } from '../db/q.js';\nexport const list = () => [q()];\n",
  'src/api/get.js': "import { q } from '../db/q.js';\nexport const get = () => q();\n",
};

function proj(files = CODE) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoctor-cold-'));
  fs.mkdirSync(path.join(dir, '.git'));
  const put = (rel, text) => { const abs = path.join(dir, rel); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, text); };
  for (const [k, v] of Object.entries(files)) put(k, v);
  const run = (args, input) => {
    const r = spawnSync(process.execPath, [TOOL, ...args], { cwd: dir, encoding: 'utf8', input });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  const has = (rel) => fs.existsSync(path.join(dir, rel));
  const read = (rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
  let n = 0;
  const session = () => `cold-${path.basename(dir)}-${n++}`;
  const hook = (event, sid, input = {}) => {
    const r = run(['hook', event], JSON.stringify({ session_id: sid, cwd: dir, ...input }));
    assert.equal(r.code, 0);
    return r.out.trim() ? JSON.parse(r.out) : null;
  };
  const touch = (tool, file) => ({ tool_name: tool, tool_input: { file_path: path.join(dir, file) } });
  const config = (patch) => { const f = 'docs/pages/specdoc.json'; put(f, JSON.stringify({ ...JSON.parse(read(f)), ...patch }, null, 2)); };
  const fill = (id, summary = 'Where the data lives: queries and their limits.') => {
    const f = `docs/pages/${id}.md`;
    put(f, read(f).replace(/^summary: .*$/m, `summary: ${summary}`));
  };
  return { dir, put, run, has, read, session, hook, touch, config, fill, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

// every file's text under the project, except the local state folder
function snapshot(dir) {
  const out = {};
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const abs = path.join(d, e.name);
      const rel = path.relative(dir, abs).replace(/\\/g, '/');
      if (rel === '.git' || rel === '.specdoctor') continue;
      if (e.isDirectory()) walk(abs); else out[rel] = fs.readFileSync(abs, 'utf8');
    }
  };
  walk(dir);
  return out;
}

const contextOf = (r) => r?.hookSpecificOutput?.additionalContext || '';
const words = (s) => s.split(/\s+/).filter(Boolean).length;

test('setup on a bare project: pages root, rules, hooks, one area page per area, nothing else', () => {
  const p = proj();
  const r = p.run(['setup']);
  assert.equal(r.code, 0, r.err);
  const lines = r.out.trim().split('\n');
  assert.match(lines.at(-1), /^Next: /, 'ends with the one next step');
  assert.equal(lines.filter((l) => /^Next: /.test(l)).length, 1);
  assert.match(r.out, /created \(rules block\) CLAUDE\.md/);
  assert.match(r.out, /created \.claude\/settings\.json: hooks/);
  assert.match(r.out, /wrote 3 areas to specdoc\.json/);
  assert.match(r.out, /wrote 3 area pages/);
  const pages = fs.readdirSync(path.join(p.dir, 'docs/pages')).filter((f) => f.endsWith('.md') && f !== 'INDEX.md').sort();
  assert.deepEqual(pages, ['area-api.md', 'area-db.md', 'area-ui.md'], 'area pages only: no detail pages up front');
  assert.match(p.read('docs/pages/area-ui.md'), /type: area[\s\S]*area ui uses only db/, 'with the boundary fact');
  assert.match(p.read('docs/pages/area-ui.md'), /summary: \(survey draft: /);
  assert.match(p.read('docs/pages/INDEX.md'), /area-db/, 'indexed');
  assert.ok(JSON.parse(p.read('.claude/settings.json')).hooks.PostToolUse);
  assert.match(p.read('.gitignore'), /\.specdoctor\//);
  const c = p.run(['check']);
  assert.equal(c.code, 0, c.out);
  assert.match(c.out, /3 pages, 0 errors, 0 warnings/);
  p.done();
});

test('setup again changes nothing', () => {
  const p = proj();
  assert.equal(p.run(['setup']).code, 0);
  const before = snapshot(p.dir);
  const r = p.run(['setup']);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^already set up: nothing changed\nNext: /);
  assert.deepEqual(snapshot(p.dir), before);
  p.done();
});

test('setup never overwrites: an existing area page and specdoc.json areas stay as they are', () => {
  const p = proj();
  p.put('docs/pages/specdoc.json', JSON.stringify({ areas: { db: 'src/db', ui: 'src/ui', api: 'src/api' } }, null, 2) + '\n');
  p.put('docs/pages/data.md', '---\nid: data\ntitle: Data\nstatus: built\nsummary: The data layer.\ntype: area\narea: db\n---\nOurs.\n');
  const cfg = p.read('docs/pages/specdoc.json');
  const r = p.run(['setup']);
  assert.equal(r.code, 0, r.err);
  assert.equal(p.read('docs/pages/data.md'), '---\nid: data\ntitle: Data\nstatus: built\nsummary: The data layer.\ntype: area\narea: db\n---\nOurs.\n');
  assert.ok(!p.has('docs/pages/area-db.md'), 'db already has its area page');
  assert.ok(p.has('docs/pages/area-ui.md') && p.has('docs/pages/area-api.md'));
  assert.deepEqual(JSON.parse(p.read('docs/pages/specdoc.json')).areas, JSON.parse(cfg).areas);
  p.done();
});

test('setup: the rules go where the agents read them; hooks only with .claude/ or CLAUDE.md', () => {
  // CLAUDE.md exists: the block is appended, the hooks are added
  let p = proj({ ...CODE, 'CLAUDE.md': '# Shop\nOur notes.\n' });
  p.run(['setup']);
  assert.match(p.read('CLAUDE.md'), /^# Shop\nOur notes\.\n\n<!-- specdoc:rules -->/);
  assert.ok(p.has('.claude/settings.json'));
  assert.ok(!p.has('AGENTS.md'));
  p.done();
  // AGENTS.md only: the block (with the no-hooks rule) there, no CLAUDE.md, no hooks
  p = proj({ ...CODE, 'AGENTS.md': '# Agents\n' });
  const r = p.run(['setup']);
  assert.match(p.read('AGENTS.md'), /12\. \*\*No hooks here/);
  assert.ok(!p.has('CLAUDE.md'), 'no CLAUDE.md written when another agent file exists');
  assert.ok(!p.has('.claude/settings.json'), 'no hooks without Claude Code');
  assert.match(r.out, /Next: .*overview your agent reads at session start/);
  p.done();
  // AGENTS.md and .cursor/: both, still no hooks
  p = proj({ ...CODE, 'AGENTS.md': '# Agents\n', '.cursor/rules/other.mdc': 'x\n' });
  p.run(['setup']);
  assert.match(p.read('.cursor/rules/specdoctor.mdc'), /alwaysApply: true[\s\S]*specdoc:rules/);
  assert.match(p.read('AGENTS.md'), /specdoc:rules/);
  assert.ok(!p.has('CLAUDE.md') && !p.has('.claude/settings.json'));
  p.done();
  // .claude/ only: Claude Code is in use, so CLAUDE.md and the hooks
  p = proj({ ...CODE, '.claude/settings.local.json': '{}\n' });
  p.run(['setup']);
  assert.ok(p.has('CLAUDE.md') && p.has('.claude/settings.json'));
  assert.equal(p.read('.claude/settings.local.json'), '{}\n');
  p.done();
  // none: CLAUDE.md, and with it the hooks (so a re-run, which sees CLAUDE.md, changes nothing)
  p = proj();
  p.run(['setup']);
  assert.ok(p.has('CLAUDE.md') && p.has('.claude/settings.json'));
  assert.ok(!p.has('AGENTS.md'));
  p.done();
});

test('hooks: a read in a draft area gets one short note per area per session; a written purpose stops it', () => {
  const p = proj();
  p.run(['setup']);
  const s = p.session();
  const first = contextOf(p.hook('post-tool', s, p.touch('Read', 'src/ui/list.js')));
  assert.match(first, /area ui has no purpose yet \(docs\/pages\/area-ui\.md\)/);
  assert.ok(words(first) < 45, `short (${words(first)} words)`);
  assert.equal(p.hook('post-tool', s, p.touch('Read', 'src/ui/view.js')), null, 'same area, same session: once');
  assert.match(contextOf(p.hook('post-tool', s, p.touch('Read', 'src/db/rare.js'))), /area db has no purpose yet/, 'another area: its own note');
  assert.match(contextOf(p.hook('post-tool', p.session(), p.touch('Read', 'src/ui/list.js'))), /area ui has no purpose yet/, 'a new session: again');
  p.fill('area-api');
  assert.equal(p.hook('post-tool', p.session(), p.touch('Read', 'src/api/get.js')), null, 'purpose written: no note');
  assert.equal(p.hook('post-tool', p.session(), p.touch('Read', 'package.json')), null, 'a file in no area: no note');
  p.done();
});

test('hooks: Stop asks once, only after an edit in a draft area; block sends back, warn and observe only note', () => {
  const p = proj();
  p.run(['setup']);
  // reads alone: Stop never asks
  let s = p.session();
  p.hook('post-tool', s, p.touch('Read', 'src/ui/list.js'));
  assert.equal(p.hook('stop', s), null, 'reads alone: no question');
  // an edit in a draft area: blocked once
  s = p.session();
  p.hook('post-tool', s, p.touch('Edit', 'src/ui/list.js'));
  const r = p.hook('stop', s);
  assert.equal(r.decision, 'block');
  assert.match(r.reason, /edited code in area ui \(docs\/pages\/area-ui\.md\), whose page is still a survey draft/);
  assert.ok(words(r.reason) < 50, `short (${words(r.reason)} words)`);
  assert.equal(p.hook('stop', s, { stop_hook_active: true }), null, 'the second stop passes');
  assert.equal(p.hook('stop', s), null, 'asked once per session');
  // purpose written before Stop: nothing to ask
  s = p.session();
  p.hook('post-tool', s, p.touch('Edit', 'src/db/rare.js'));
  p.fill('area-db');
  assert.equal(p.hook('stop', s), null, 'purpose written: no question');
  // warn: a message to the person, never a block
  p.config({ hooks: { level: 'warn' } });
  s = p.session();
  assert.match(contextOf(p.hook('post-tool', s, p.touch('Edit', 'src/api/get.js'))), /area api has no purpose yet/, 'warn still notes');
  const w = p.hook('stop', s);
  assert.equal(w.decision, undefined);
  assert.match(w.systemMessage, /area api/);
  // observe: nothing at all
  p.config({ hooks: { level: 'observe' } });
  s = p.session();
  assert.equal(p.hook('post-tool', s, p.touch('Edit', 'src/api/get.js')), null);
  assert.equal(p.hook('stop', s), null);
  p.done();
});

test('hooks: editing a settled, much-imported file no page claims gets one note per session', () => {
  const p = proj();
  p.run(['setup']);
  for (const id of ['area-ui', 'area-db', 'area-api']) p.fill(id, `The ${id} part.`); // only the coverage note is left
  let s = p.session();
  assert.equal(p.hook('post-tool', s, p.touch('Read', 'src/db/q.js')), null, 'a read: no note');
  assert.equal(p.hook('post-tool', s, p.touch('Edit', 'src/db/rare.js')), null, 'imported by one file: no note');
  const n = contextOf(p.hook('post-tool', s, p.touch('Edit', 'src/db/q.js')));
  assert.match(n, /no page claims src\/db\/q\.js; it is settled and 3 files import it/);
  assert.ok(words(n) < 45, `short (${words(n)} words)`);
  assert.equal(p.hook('post-tool', s, p.touch('Edit', 'src/db/q.js')), null, 'once per session');
  assert.equal(p.hook('stop', s), null, 'not a Stop item');
  // SessionStart keeps the candidates (the overview built the graph): the edit then ranks only its own file
  s = p.session();
  assert.match(contextOf(p.hook('session-start', s)), /overview/);
  assert.match(contextOf(p.hook('post-tool', s, p.touch('Edit', 'src/db/q.js'))), /no page claims src\/db\/q\.js/);
  // claimed: no note
  p.put('docs/pages/query.md', '---\nid: query\ntitle: Query\nstatus: built\nsummary: The one query.\ncode: [src/db/q.js]\n---\nIt queries.\n');
  s = p.session();
  const claimed = contextOf(p.hook('post-tool', s, p.touch('Edit', 'src/db/q.js')));
  assert.match(claimed, /described by:\n- query/, 'its page arrives instead');
  assert.doesNotMatch(claimed, /deserves/, 'a page claims it: no note');
  p.done();
});

const HAS_GIT = (() => { const r = spawnSync('git', ['--version'], { windowsHide: true }); return !r.error && r.status === 0; })();

test('hooks: a much-imported file still changing (3 commits in 30 days) gets no note', { skip: !HAS_GIT && 'no git' }, () => {
  const p = proj();
  fs.rmSync(path.join(p.dir, '.git'), { recursive: true });
  const g = (...a) => { const r = spawnSync('git', a, { cwd: p.dir, encoding: 'utf8', windowsHide: true }); assert.equal(r.status, 0, r.stderr); };
  g('init', '-q');
  g('config', 'user.email', 't@example.com');
  g('config', 'user.name', 'T');
  g('config', 'commit.gpgsign', 'false');
  p.put('src/db/conn.js', 'export const conn = 1;\n'); // the control: as imported, committed once
  for (const n of [1, 2, 3]) p.put(`src/api/c${n}.js`, "import { conn } from '../db/conn.js';\nexport const c = conn;\n");
  g('add', '-A');
  g('commit', '-qm', 'one');
  for (const n of [6, 7]) { p.put('src/db/q.js', `export const LIMIT = ${n};\nexport function q() { return LIMIT; }\n`); g('commit', '-qam', `limit ${n}`); }
  p.run(['setup']);
  for (const id of ['area-ui', 'area-db', 'area-api']) p.fill(id, `The ${id} part.`);
  const s = p.session();
  p.hook('session-start', s);
  assert.equal(p.hook('post-tool', s, p.touch('Edit', 'src/db/q.js')), null, 'still changing: a page can wait');
  assert.match(contextOf(p.hook('post-tool', s, p.touch('Edit', 'src/db/conn.js'))), /no page claims src\/db\/conn\.js; it is settled and 3 files/, 'committed once: settled');
  p.done();
});

test('overview: "Area pages: N of M written" only while some are still drafts', () => {
  const p = proj();
  p.run(['setup']);
  assert.match(p.run(['overview']).out, /^Area pages: 0 of 3 written/m);
  p.fill('area-db');
  assert.match(p.run(['overview']).out, /^Area pages: 1 of 3 written/m);
  p.fill('area-ui', 'Screens.');
  p.fill('area-api', 'The HTTP routes.');
  assert.doesNotMatch(p.run(['overview']).out, /Area pages:/);
  p.done();
});

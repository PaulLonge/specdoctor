// Tests for the v6 parts: the model (areas, imports, boundaries), overview, hooks, survey, suggest, decisions, map.
// Run: node --test "*.test.mjs". Every fixture is a fresh temp dir.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { deriveAreas, jsImports, pyImports, importGraph, areaEdges, loadAreas, parseBoundary, regexSymbols, placeLabel, areaOf } from './lib/project.mjs';
import { decisionQuotes, humanMessages } from './lib/decisions.mjs';
import { mergeHooks } from './lib/hooks.mjs';

const TOOL = path.join(path.dirname(fileURLToPath(import.meta.url)), 'specdoc.mjs');
const HAS_PY = ['python3', 'python', 'py'].some((x) => { const r = spawnSync(x, ['-c', 'import ast'], { windowsHide: true }); return !r.error && r.status === 0; });

function proj(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoctor-'));
  fs.mkdirSync(path.join(dir, '.git'));
  const put = (rel, text) => { const abs = path.join(dir, rel); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, text); };
  for (const [k, v] of Object.entries(files)) put(k, v);
  const page = (id, fields = {}, body = '', sub = '') => {
    const f = { id, title: `Title ${id}`, status: 'built', summary: `Summary of ${id}.`, ...fields };
    put(path.join('docs/pages', sub, `${id}.md`), `---\n${Object.entries(f).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n${body}\n`);
  };
  const run = (args, input) => {
    const r = spawnSync(process.execPath, [TOOL, ...args], { cwd: dir, encoding: 'utf8', input });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  const read = (rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
  return { dir, put, page, run, read, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

// a small TS + Python project with three areas: src/ui, src/db, scripts
const APP = {
  'src/ui/view.ts': "import { query } from '../db/query';\nimport { fmt } from '@shared/fmt';\nexport const MAX_ROWS = 50;\nexport function view() { return query(MAX_ROWS); }\n",
  'src/ui/button.tsx': "import { view } from './view.js';\nexport default function Button() { return view(); }\n",
  'src/db/query.ts': "export const TIMEOUT_MS = 3000;\nexport function query(n: number) { return n; }\n",
  'src/shared/fmt.ts': 'export const fmt = (s: string) => s.trim();\n',
  'tsconfig.json': '{ // comment\n "compilerOptions": { "baseUrl": ".", "paths": { "@shared/*": ["src/shared/*"] } } }\n',
  'tools/build.py': "import sys\nfrom helpers import clean\nfrom .local import x\nLIMIT = 7\n\ndef build():\n    return clean()\n",
  'tools/helpers.py': 'def clean():\n    return 1\n',
  'tools/local.py': 'x = 1\n',
};

// ---------- the model ----------

test('areas: container folders split into subfolder areas, others are one area, root files are "root"', () => {
  const a = deriveAreas(['src/ui/a.ts', 'src/db/b.ts', 'src/main.ts', 'tools/x.py', 'run.sh', 'docs/readme.md']);
  assert.deepEqual(a.map((x) => `${x.name}=${x.folders.join(',')}`), ['db=src/db', 'root=', 'src=src', 'tools=tools', 'ui=src/ui']);
  const c = loadAreas({ areas: { web: 'src/ui', data: ['src/db', 'src/shared'], tools: { folders: ['tools'], purpose: 'Build scripts.' } } }, []);
  assert.deepEqual(c.map((x) => [x.name, x.folders, x.purpose]), [['web', ['src/ui'], ''], ['data', ['src/db', 'src/shared'], ''], ['tools', ['tools'], 'Build scripts.']]);
});

test('imports: regex JS (static, dynamic, require, export from; comments ignored), HTML and Python', () => {
  const js = jsImports("import a from './a';\n// import b from './b';\nexport { c } from \"./c\";\nconst d = require('./d');\nawait import('./e');\nimport type { T } from './t';\n");
  assert.deepEqual(js.map((x) => x.spec), ['./a', './c', './d', './e', './t']);
  assert.equal(js.find((x) => x.spec === './e').dynamic, true);
  assert.deepEqual(jsImports('<script src="app.js"></script><link rel="stylesheet" href="s.css"><script src="https://cdn/x.js"></script>', 'i.html').map((x) => x.spec), ['app.js', 's.css']);
  const py = pyImports('import os, a.b as c\nfrom ..pkg import (x,\n  y)\nfrom . import z\n');
  assert.deepEqual(py.map((x) => [x.module, x.level, x.names]), [['os', 0, []], ['a.b', 0, []], ['pkg', 2, ['x', 'y']], ['', 1, ['z']]]);
});

test('import graph: relative, .js -> .ts, tsconfig paths, python siblings and relative imports; area edges', () => {
  const p = proj(APP);
  const files = Object.keys(APP).sort();
  const g = importGraph(p.dir, files);
  const to = (f) => g.edges.get(f).map((e) => e.to);
  assert.deepEqual(to('src/ui/view.ts'), ['src/db/query.ts', 'src/shared/fmt.ts']);
  assert.deepEqual(to('src/ui/button.tsx'), ['src/ui/view.ts']);
  assert.deepEqual(to('tools/build.py'), [null, 'tools/helpers.py', 'tools/local.py']);
  const areas = deriveAreas(files);
  const e = areaEdges(g, areas);
  assert.deepEqual([...e.get('ui').keys()].sort(), ['db', 'shared']);
  assert.deepEqual(regexSymbols(APP['src/ui/view.ts'], 'v.ts').map((s) => [s.name, s.kind, s.value ?? null]), [['MAX_ROWS', 'const', '50'], ['view', 'function', null]]);
  p.done();
});

test('boundary facts: parse, hold, break (an error on an active page), malformed and unknown areas', () => {
  assert.deepEqual(parseBoundary('area ui uses db only via "@db"'), { line: 'area ui uses db only via "@db"', kind: 'boundary', rule: 'via', from: 'ui', to: 'db', via: '@db' });
  assert.equal(parseBoundary('area ui uses only db, shared').allowed.length, 2);
  assert.equal(parseBoundary('area ui frobs db').rule, 'malformed');
  const p = proj(APP);
  p.page('arch', { type: 'architecture' }, '```facts\narea db uses nothing\narea ui uses only db, shared\narea tools never uses ui\n```');
  p.run(['index']);
  assert.equal(p.run(['check']).code, 0);
  p.page('arch', { type: 'architecture' }, '```facts\narea ui never uses db\narea ui uses db only via "@db"\narea nope uses nothing\narea ui frobs\n```');
  p.run(['index']);
  const r = p.run(['check']);
  assert.equal(r.code, 1);
  assert.match(r.out, /fact fails: area ui never uses db \(1 import breaks it: src\/ui\/view\.ts:1 imports "\.\.\/db\/query"\)/);
  assert.match(r.out, /fact fails: area ui uses db only via "@db" \(1 import breaks it/);
  assert.match(r.out, /no area named "nope"/);
  assert.match(r.out, /malformed fact line: area ui frobs/);
  p.done();
});

test('parsers "auto": Python ast reads imports and symbols (skipped without Python)', { skip: !HAS_PY }, () => {
  const p = proj(APP);
  const g = importGraph(p.dir, Object.keys(APP).sort(), { parsers: 'auto' });
  assert.match(g.parser, /python ast/);
  assert.deepEqual(g.edges.get('tools/build.py').map((e) => e.to), [null, 'tools/helpers.py', 'tools/local.py']);
  assert.deepEqual(g.symbols.get('tools/build.py').map((s) => [s.name, s.value ?? null]), [['LIMIT', '7'], ['build', null]]);
  p.done();
});

// ---------- overview ----------

test('overview: areas with files, pages and uses; owed lists changed pages, failing facts and survey drafts', () => {
  const p = proj(APP);
  p.put('docs/pages/specdoc.json', JSON.stringify({ areas: { ui: { folders: ['src/ui'], purpose: 'What people see.' }, db: 'src/db', shared: 'src/shared', tools: 'tools' } }));
  p.page('view', { code: '[src/ui/view.ts]' }, '```facts\nsrc/ui/view.ts: MAX_ROWS = 50\n```');
  p.page('query', { code: '[src/db/query.ts]', summary: '(survey draft: what query is for)' });
  p.page('later', { status: 'planned' });
  p.run(['stamp', '--all']);
  p.put('src/db/query.ts', APP['src/db/query.ts'] + 'export const edited = 1;\n'); // code: a comment alone keeps the stamp
  const r = p.run(['overview']);
  assert.equal(r.code, 0);
  assert.match(r.out, /^# .+: overview \(specdoctor, \d{4}-\d\d-\d\d\)/);
  assert.match(r.out, /- \*\*ui\*\* \(src\/ui\/, 2 files; 1 page: 1 built\): What people see\. Uses db, shared\./);
  assert.match(r.out, /re-read query against src\/db\/query\.ts, then stamp/);
  assert.match(r.out, /1 survey draft \(query\): when your work reaches one, write its purpose/);
  assert.match(r.out, /## Planned \(1\)\n- later: Summary of later\./);
  assert.match(r.err, /~\d+ tokens/);
  const j = JSON.parse(p.run(['overview', '--json']).out);
  assert.deepEqual(j.progress, { done: 2, of: 3 });
  assert.equal(j.trust.changed, 1);
  p.done();
});

// ---------- hooks ----------

test('hooks: a read brings the claiming pages once; an edit marks them owed; a new file must be claimed', () => {
  const p = proj(APP);
  p.page('view', { code: '[src/ui/view.ts#view]' }, '```facts\nsrc/ui/view.ts: MAX_ROWS = 50\n```');
  p.run(['stamp', 'view']);
  const hook = (event, input) => { const r = p.run(['hook', event], JSON.stringify({ session_id: `t-${path.basename(p.dir)}`, cwd: p.dir, ...input })); assert.equal(r.code, 0); return r.out.trim() ? JSON.parse(r.out) : null; };
  const start = hook('session-start', {});
  assert.match(start.hookSpecificOutput.additionalContext, /overview/);
  const read = hook('post-tool', { tool_name: 'Read', tool_input: { file_path: path.join(p.dir, 'src/ui/view.ts') } });
  assert.match(read.hookSpecificOutput.additionalContext, /src\/ui\/view\.ts is described by:\n- view \(built\): Title view\. Summary of view\. \[claims #view\]\n {2}facts: src\/ui\/view\.ts: MAX_ROWS = 50\n {2}page: docs\/pages\/view\.md/);
  assert.equal(hook('post-tool', { tool_name: 'Read', tool_input: { file_path: 'src/ui/view.ts' } }), null, 'second read: nothing new');
  assert.equal(hook('post-tool', { tool_name: 'Edit', tool_input: { file_path: 'src/ui/view.ts' } }), null, 'an edit that changes no claimed code owes nothing');
  assert.equal(hook('stop', {}), null, 'nothing changed in the anchor yet: nothing owed');
  p.put('src/ui/view.ts', APP['src/ui/view.ts'].replace('return query(MAX_ROWS)', 'return query(MAX_ROWS + 1)'));
  const edit = hook('post-tool', { tool_name: 'Edit', tool_input: { file_path: 'src/ui/view.ts' } });
  assert.match(edit.hookSpecificOutput.additionalContext, /editing src\/ui\/view\.ts leaves view owed/, 'no git: verdict unknown, re-read the page');
  p.put('src/ui/new.ts', 'export const x = 1;\n');
  const made = hook('post-tool', { tool_name: 'Write', tool_input: { file_path: 'src/ui/new.ts' }, tool_response: { type: 'create' } });
  assert.match(made.hookSpecificOutput.additionalContext, /no page claims the new file src\/ui\/new\.ts/);
  const s1 = hook('stop', {});
  assert.equal(s1.decision, 'block');
  assert.match(s1.reason, /- view: src\/ui\/view\.ts#view changed since stamped/);
  assert.match(s1.reason, /- src\/ui\/new\.ts: new file, no page claims it/);
  assert.equal(hook('stop', { stop_hook_active: true }), null, 'the second stop always passes');
  assert.equal(hook('stop', {}), null, 'items already reported never block again');
  assert.equal(p.run(['hook', 'post-tool'], 'not json').code, 0, 'bad input is silent');
  p.done();
});

test('hooks: decisions from chat (when on) propose the human\'s words, verbatim, once', () => {
  const p = proj(APP);
  p.put('docs/pages/specdoc.json', '{ "decisions": true }');
  const line = (uuid, content, extra = {}) => JSON.stringify({ type: 'user', uuid, timestamp: '2026-12-10T10:00:00Z', message: { role: 'user', content }, ...extra });
  p.put('t.jsonl', [line('1', 'I think default should be explore'), line('2', [{ type: 'tool_result', content: 'x' }]),
    line('3', 'what does this do?'), line('4', '<command-name>/clear</command-name>'), line('5', 'secret', { isMeta: true })].join('\n'));
  const msgs = humanMessages(path.join(p.dir, 't.jsonl'));
  assert.deepEqual(msgs.map((m) => m.uuid), ['1', '3']);
  const input = JSON.stringify({ session_id: `d-${path.basename(p.dir)}`, cwd: p.dir, transcript_path: path.join(p.dir, 't.jsonl') });
  const r = JSON.parse(p.run(['hook', 'stop'], input).out);
  assert.match(r.reason, /- \(2026-12-10\) "I think default should be explore"/);
  assert.doesNotMatch(r.reason, /what does this do/);
  assert.equal(p.run(['hook', 'stop'], input).out.trim(), '', 'proposed once');
  assert.deepEqual(decisionQuotes('Sure.'), []);
  assert.deepEqual(decisionQuotes('Let\'s go with paper as the default skin.'), ['Let\'s go with paper as the default skin.']);
  p.done();
});

test('init --hooks: writes .claude/settings.json, keeps other settings and hooks, re-run is a no-op', () => {
  const p = proj(APP);
  p.put('.claude/settings.json', JSON.stringify({ model: 'x', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] } }));
  assert.match(p.run(['init', '--hooks']).out, /updated \.claude\/settings\.json: hooks SessionStart/);
  const s = JSON.parse(p.read('.claude/settings.json'));
  assert.equal(s.model, 'x');
  assert.equal(s.hooks.Stop.length, 2);
  assert.equal(s.hooks.Stop[0].hooks[0].command, 'echo mine');
  assert.match(s.hooks.SessionStart[0].hooks[0].command, /^node ".+specdoc\.mjs" --root "\$CLAUDE_PROJECT_DIR\/docs\/pages" hook session-start$/);
  assert.equal(s.hooks.PostToolUse[0].matcher, 'Read|Edit|Write|MultiEdit|NotebookEdit');
  assert.match(p.run(['init', '--hooks']).out, /hooks up to date/);
  assert.equal(JSON.parse(mergeHooks(p.read('.claude/settings.json'), 'node x')).hooks.Stop.length, 2, 'our entry is replaced, not added');
  p.done();
});

// ---------- survey, suggest ----------

test('survey: dry run lists areas and drafts; --write makes stamped pages that check clean, never overwriting', () => {
  const p = proj(APP);
  const dry = p.run(['survey']);
  assert.match(dry.out, /^survey \(dry run; --write to write it\): 4 areas, \d+ page drafts/);
  assert.match(dry.out, /area ui: src\/ui\/, 2 files, uses db, shared/);
  assert.equal(fs.existsSync(path.join(p.dir, 'docs/pages')), false);
  const w = p.run(['survey', '--write']);
  assert.equal(w.code, 0, w.err);
  assert.match(w.out, /wrote 4 areas to specdoc\.json/);
  assert.match(w.out, /stamp --all/);
  const view = p.read('docs/pages/ui/view.md');
  assert.match(view, /^code: \[src\/ui\/view\.ts#view@[0-9a-f]{8}\]$/m);
  assert.match(view, /```facts\nsrc\/ui\/view\.ts: MAX_ROWS = 50\n```/);
  assert.match(p.read('docs/pages/area-ui.md'), /area ui uses only db, shared/);
  const c = p.run(['check']);
  assert.equal(c.code, 0, c.out);
  assert.match(c.out, /0 errors, 0 warnings/);
  fs.writeFileSync(path.join(p.dir, 'docs/pages/ui/view.md'), 'mine');
  const again = p.run(['survey', '--write']);
  assert.equal(p.read('docs/pages/ui/view.md'), 'mine');
  assert.doesNotMatch(again.out, /wrote 4 areas/, 'configured areas are kept');
  p.done();
});

test('suggest: proposes facts for constants the page names or states, each proved today; --write adds them', () => {
  const p = proj(APP);
  p.page('view', { code: '[src/ui/view.ts]' }, 'Shows at most 50 rows. The query gives up after TIMEOUT_MS (see src/db/query.ts).');
  p.run(['index']);
  const r = p.run(['suggest', 'view']);
  assert.match(r.out, /src\/ui\/view\.ts: MAX_ROWS = 50 {4}# the page states 50/);
  assert.match(r.out, /src\/db\/query\.ts: TIMEOUT_MS = 3000 {4}# the page names TIMEOUT_MS/);
  p.run(['suggest', 'view', '--write']);
  assert.match(p.read('docs/pages/view.md'), /```facts\nsrc\/ui\/view\.ts: MAX_ROWS = 50\nsrc\/db\/query\.ts: TIMEOUT_MS = 3000\n```/);
  assert.match(p.run(['suggest', 'view']).out, /no facts to suggest/);
  p.done();
});

// ---------- map ----------

test('map: one self-contained HTML file with the data; --json; skins; an unknown or removed skin falls back to paper with a warning', () => {
  const p = proj(APP);
  p.page('view', { code: '[src/ui/view.ts]', area: 'ui' }, 'Body with [[later]].');
  p.page('later', { status: 'planned', code: '[src/ui/button.tsx]' }, 'Needs [[view]] and [[next]].');
  p.page('next', { status: 'planned' });
  p.page('why', { type: 'decision', links: '[view]' }, '> "Fifty rows is plenty" (Paul, 10 Dec)');
  p.page('old', { status: 'dropped', code: '[tools/local.py]' });
  p.run(['stamp', '--all']);
  p.run(['index']);
  const r = p.run(['map']);
  assert.equal(r.code, 0, r.err);
  const html = p.read('.specdoctor/map.html');
  assert.match(html, /^<!DOCTYPE html>/);
  assert.doesNotMatch(html, /<script src=|<link [^>]*href="http/, 'no network');
  const data = JSON.parse(html.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/)[1]);
  assert.equal(data.skin, 'paper');
  assert.deepEqual(data.plan.find((x) => x.id === 'later'), { id: 'later', needs: ['next'], touches: ['src/ui/button.tsx'], idleDays: null });
  assert.deepEqual(data.pages.find((x) => x.id === 'view').decisions, ['why']);
  assert.deepEqual(data.prune.droppedLeft, [{ page: 'old', files: ['tools/local.py'], holding: 0 }]);
  assert.ok(data.prune.unused.includes('src/ui/button.tsx'));
  assert.deepEqual(data.areas.find((a) => a.name === 'ui').uses, { db: 1, shared: 1 });
  const j = JSON.parse(p.run(['map', '--json']).out);
  assert.equal(j.pages.length, 5);
  assert.match(p.run(['map', '--skin', 'night', '-o', 'm.html']).out, /wrote m\.html/);
  assert.match(p.read('m.html'), /data-skin="night"/);
  // a removed or unknown skin (flag or config) warns and falls back to paper; it never fails
  for (const old of ['terminal', 'amber', 'blueprint', 'neon']) {
    const r2 = p.run(['map', '--skin', old, '-o', 'm.html']);
    assert.equal(r2.code, 0, r2.err);
    assert.match(r2.err, new RegExp('warning: unknown skin "' + old + '" \\(skins: paper, night\\); using paper'));
    assert.match(p.read('m.html'), /data-skin="paper"/);
  }
  p.put('docs/pages/specdoc.json', JSON.stringify({ map: { skin: 'terminal' } }));
  const r3 = p.run(['map', '-o', 'm.html']);
  assert.equal(r3.code, 0, r3.err);
  assert.match(r3.err, /unknown skin "terminal"/);
  assert.match(p.read('m.html'), /data-skin="paper"/);
  p.done();
});

test('config: new keys are validated', () => {
  const p = proj(APP);
  p.page('a');
  for (const [cfg, msg] of [[{ parsers: 'tree' }, /parsers must be/], [{ llm: 'yes' }, /llm must be/], [{ areas: { ui: 3 } }, /areas must be/], [{ decisions: 'on' }, /decisions must be/]]) {
    p.put('docs/pages/specdoc.json', JSON.stringify(cfg));
    const r = p.run(['check']);
    assert.equal(r.code, 2);
    assert.match(r.err, msg);
  }
  p.done();
});

// ---------- fixes found by the gymlog and VRD upgrades ----------

test('facts: a ; inside a type literal does not end the annotation (CLASSES: ReadonlyArray<{ a: T; b: U }> = [])', () => {
  const p = proj({ 'src/rank.ts': 'export const CLASSES: ReadonlyArray<{ min: number; name: string }> = [];\n' });
  p.page('rank', { code: '[src/rank.ts]' }, '```facts\nsrc/rank.ts: CLASSES = []\n```');
  p.run(['index']);
  const r = p.run(['check']);
  assert.equal(r.code, 0, r.out);
  p.done();
});

test('init --rules with an absolute path stores the path from the project root, once', () => {
  const p = proj(APP);
  p.put('CLAUDE.md', '# rules\n');
  p.run(['init', '--rules', 'CLAUDE.md']);
  p.run(['init', '--rules', path.join(p.dir, 'CLAUDE.md')]);
  assert.deepEqual(JSON.parse(p.read('docs/pages/specdoc.json')).rules, ['CLAUDE.md']);
  p.done();
});

test('overview: coverage.ignore files are not owed, pages in no area are counted, the name comes from the git remote', () => {
  const p = proj({ ...APP, 'src/ui/__tests__/view.test.ts': "import { view } from '../view';\n" });
  fs.rmSync(path.join(p.dir, '.git'), { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: p.dir });
  spawnSync('git', ['remote', 'add', 'origin', 'https://example.com/someone/my-repo.git'], { cwd: p.dir });
  p.put('docs/pages/specdoc.json', JSON.stringify({ coverage: { src: ['src'], ignore: ['**/__tests__/**'] } }));
  p.page('view', { code: '[src/ui/view.ts]' });
  p.page('idea', { status: 'planned' });
  p.run(['index']);
  const out = p.run(['overview']).out;
  assert.match(out, /^# my-repo: overview/);
  assert.doesNotMatch(out, /__tests__/);
  assert.match(out, /\(1 page in no area: they claim no code \(decisions, ideas, rules\); 1 planned\)/);
  const r = p.run(['hook', 'post-tool'], JSON.stringify({ session_id: `ig-${path.basename(p.dir)}`, cwd: p.dir, tool_name: 'Write', tool_input: { file_path: 'src/ui/__tests__/new.test.ts' }, tool_response: { type: 'create' } }));
  assert.doesNotMatch(r.out, /no page claims/, 'an ignored new file is not flagged');
  p.done();
});

test('areas may name single files: areaOf finds them, and they read as files (no trailing slash)', () => {
  const files = ['tool.mjs', 'lib/a.mjs', 'lib/b.mjs'];
  const areas = loadAreas({ areas: { core: ['tool.mjs'], lib: 'lib', b: ['lib/b.mjs'] } }, files);
  assert.deepEqual(files.map((f) => areaOf(f, areas)?.name), ['core', 'lib', 'b']);
  assert.deepEqual(['tool.mjs', 'lib', ''].map((f) => placeLabel(f, files)), ['tool.mjs', 'lib/', '(root)']);
});

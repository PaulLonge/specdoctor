// Tests for making "owed a re-read" rare, specific and cheap: code-aware stamps (with the old raw-bytes stamps still fresh),
// the relevance verdict, targeted hook notes, auto-stamp at stop, suggested facts, stamp events and status sketch.
// Fixtures that need git are real repos (git init in a temp dir).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { codeText, scanCode } from './lib/codetext.mjs';
import { changedTerms, pageTerms, terms } from './lib/relevance.mjs';
import { anchorExtent } from './specdoc.mjs';

const TOOL = path.join(path.dirname(fileURLToPath(import.meta.url)), 'specdoc.mjs');
const raw8 = (text) => crypto.createHash('sha256').update(text.replace(/\r\n/g, '\n'), 'latin1').digest('hex').slice(0, 8); // the pre-code-aware stamp

function proj(files = {}, { gitRepo = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoctor-owed-'));
  const put = (rel, text) => { const abs = path.join(dir, rel); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, text); };
  const g = (...args) => spawnSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', '-c', 'core.autocrlf=false', ...args], { cwd: dir, encoding: 'utf8' });
  if (gitRepo) g('init', '-q'); else fs.mkdirSync(path.join(dir, '.git'));
  for (const [k, v] of Object.entries(files)) put(k, v);
  const page = (id, fields = {}, body = '') => {
    const f = { id, title: `Title ${id}`, status: 'built', summary: `Summary of ${id}.`, ...fields };
    put(`docs/pages/${id}.md`, `---\n${Object.entries(f).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n${body}\n`);
  };
  const run = (...args) => { const r = spawnSync(process.execPath, [TOOL, ...args], { cwd: dir, encoding: 'utf8' }); return { code: r.status, out: r.stdout, err: r.stderr }; };
  const sid = `o-${path.basename(dir)}`;
  const hook = (event, input = {}) => {
    const r = spawnSync(process.execPath, [TOOL, 'hook', event], { cwd: dir, encoding: 'utf8', input: JSON.stringify({ session_id: sid, cwd: dir, ...input }) });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim() ? JSON.parse(r.stdout) : null;
  };
  const edit = (rel, text) => { put(rel, text); return hook('post-tool', { tool_name: 'Edit', tool_input: { file_path: rel } }); };
  const commit = (msg = 'c') => { g('add', '-A'); g('commit', '-q', '-m', msg); };
  const read = (rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
  const trail = () => read('.specdoctor/trail.jsonl').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return { dir, put, page, run, hook, edit, commit, read, trail, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

// ---------- code-aware stamps ----------

test('codeText: comment, blank-line and reflow edits give the same text; strings, URLs and regexes are kept', () => {
  const a = '// head\nconst url = "http://x/*y"; // why\n/* block\n   more */\nconst re = /\\/\\//g;\nfoo( a,\n  b );\n';
  const b = 'const url="http://x/*y";\n\n\nconst re=/\\/\\//g; foo(a, b);';
  assert.equal(codeText(a, 'a.js'), codeText(b, 'a.js'));
  assert.equal(codeText(a, 'a.js'), 'const url="http://x/*y";const re=/\\/\\//g;foo(a,b);');
  assert.notEqual(codeText(a, 'a.js'), codeText(a.replace('http://x', 'http://z'), 'a.js'), 'a change inside a string counts');
  assert.equal(codeText('const t = `a ${"}"} // kept`; // gone', 'a.ts'), 'const t=`a ${"}"} // kept`;');
  assert.equal(codeText('x = a - -b; y = i++ + j', 'a.js'), 'x=a- -b;y=i++ +j', 'a space that changes meaning stays');
  // Python: indentation and lines kept, comments and docstrings gone, brackets may reflow
  assert.equal(codeText('def f(x):\n    """Doc."""\n    # c\n    return x  # t\n\nz = (1,\n     2)\n', 'a.py'), 'def f(x):\n    return x\nz=(1,2)');
  assert.notEqual(codeText('if a:\n    b()\nc()\n', 'a.py'), codeText('if a:\n    b()\n    c()\n', 'a.py'), 'indentation matters in Python');
  // Rust: lifetimes are not strings, nested block comments
  assert.equal(codeText("fn f<'a>(x: &'a str) -> &'a str { \"http://x\" } /* a /* b */ c */ // d", 'a.rs'), "fn f<'a>(x:&'a str)->&'a str{\"http://x\"}");
  assert.equal(codeText('a { background: url(http://x/y.png); } // c', 'a.scss'), 'a { background: url(http://x/y.png); }');
  assert.equal(codeText('echo ${#x} $# # comment', 'a.sh'), 'echo ${#x} $#');
  assert.equal(codeText('# Title', 'README.md'), null, 'not code: null');
  assert.deepEqual(scanCode('a\n// c\nb  =  1\n', 'a.js').lines, ['a', '', 'b=1', '']);
});

test('stamps: a comment or formatting edit keeps a code stamp; a code edit or any edit to a non-code file changes it', () => {
  const p = proj({ 'src/a.js': 'export const LIMIT = 60;\n', 'data/a.json': '{ "x": 1 }\n' });
  p.page('a', { code: '[src/a.js, data/a.json]' });
  p.run('stamp', 'a');
  p.run('index');
  assert.match(p.run('check').out, /0 errors, 0 warnings/);
  p.put('src/a.js', '// the limit\nexport const LIMIT   =   60; // per minute\n\n');
  assert.match(p.run('check').out, /0 errors, 0 warnings/, 'comments and whitespace do not count');
  p.put('src/a.js', 'export const LIMIT = 61;\n');
  assert.match(p.run('check').out, /^WARN a\.md: src\/a\.js changed since stamped$/m, 'no git: verdict unknown, the message as before');
  p.put('data/a.json', '{"x": 1}\n');
  assert.match(p.run('check').out, /^WARN a\.md: data\/a\.json changed since stamped$/m, 'json keeps the byte stamp');
  p.done();
});

test('back-compat: a stamp in the old raw-bytes form is still fresh (file, anchor, folder); stamp rewrites it in the new form', () => {
  const src = 'export const LIMIT = 60;\n// the cap\nexport function cap(n) {\n  return Math.min(n, LIMIT);\n}\n';
  const p = proj({ 'src/a.js': src, 'src/kit/b.js': 'export const B = 2;\n' });
  const extent = anchorExtent(src, 'src/a.js', 'cap').text; // what the anchor covers (from the comment above it)
  assert.match(extent, /^\/\/ the cap\n/);
  p.page('a', { code: `[src/a.js@${raw8(src)}]` });
  p.page('kit', { code: '[src/kit/]' });
  p.run('stamp', 'kit');
  // the old folder form: sorted `relpath\0rawfilestamp` lines
  const oldFolder = crypto.createHash('sha256').update(`b.js\0${raw8('export const B = 2;\n')}`, 'utf8').digest('hex').slice(0, 8);
  p.put('docs/pages/kit.md', p.read('docs/pages/kit.md').replace(/src\/kit\/@[0-9a-f]{8}/, `src/kit/@${oldFolder}`));
  p.run('stamp', 'a');
  p.run('index');
  const newFile = /src\/a\.js@([0-9a-f]{8})/.exec(p.read('docs/pages/a.md'))[1];
  assert.notEqual(newFile, raw8(src), 'stamp writes the new form');
  p.put('docs/pages/a.md', p.read('docs/pages/a.md').replace(`src/a.js@${newFile}`, `src/a.js@${raw8(src)}`));
  const out = p.run('check').out;
  assert.match(out, /0 errors, 0 warnings/, `old forms are fresh: ${out}`);
  // anchors: the old form hashes the extent's text
  const anchorRaw = crypto.createHash('sha256').update(extent, 'utf8').digest('hex').slice(0, 8);
  p.page('c', { code: '[src/a.js#cap]' });
  p.run('stamp', 'c');
  p.run('index');
  const s = p.read('docs/pages/c.md');
  const anchorNew = /#cap@([0-9a-f]{8})/.exec(s)[1];
  p.put('docs/pages/c.md', s.replace(`#cap@${anchorNew}`, `#cap@${anchorRaw}`));
  assert.match(p.run('check').out, /0 errors, 0 warnings/, 'an old anchor stamp is fresh');
  // once the code changes, both forms are stale
  p.put('src/a.js', src.replace('Math.min', 'Math.max'));
  const after = p.run('check').out;
  assert.match(after, /WARN a\.md: src\/a\.js changed since stamped/);
  assert.match(after, /WARN c\.md: src\/a\.js#cap changed since stamped/);
  p.done();
});

// ---------- relevance ----------

test('terms: names and numbers; a changed line counts the names that changed and the name it assigns', () => {
  assert.deepEqual([...terms('const MAX_REQUESTS = 60; x(1, 0)')], ['MAX_REQUESTS', '60']);
  const t = changedTerms([{ norm: 'const MAX_REQUESTS=60;' }], [{ norm: 'const MAX_REQUESTS=100;' }]);
  assert.deepEqual([...t].sort(), ['100', '60', 'MAX_REQUESTS']);
  assert.deepEqual([...changedTerms([{ norm: 'export{alpha,beta};' }], [{ norm: 'export{alpha,beta,gamma};' }])], ['gamma']);
  const pt = pageTerms({ summary: 'Caps requests.', body: 'At most 60 a minute (`MAX_REQUESTS`); see rateLimit() and [[other]].\n\n```facts\nsrc/l.js: WINDOW_MS = 60000\n```\n' });
  assert.ok(pt.prose.has('60') && pt.prose.has('MAX_REQUESTS') && pt.prose.has('rateLimit'));
  assert.ok(!pt.prose.has('other') && !pt.prose.has('minute'), 'links and plain words are not terms');
  assert.ok(pt.facts.has('WINDOW_MS') && pt.facts.has('60000'));
});

const LIMITER = 'export const MAX_REQUESTS = 60;\nexport const WINDOW_MS = 60000;\n\nexport function allow(count) {\n  return count < MAX_REQUESTS;\n}\n';
const LIMITER_PAGE = 'Requests are capped at 60 per window (`MAX_REQUESTS`).\nThe window is one minute.\n\n```facts\nsrc/limiter.js: WINDOW_MS = 60000\n```';

function limiterRepo() {
  const p = proj({ 'src/limiter.js': LIMITER }, { gitRepo: true });
  p.page('limiter', { code: '[src/limiter.js]' }, LIMITER_PAGE);
  p.run('stamp', 'limiter');
  p.run('index');
  p.commit();
  return p;
}

test('verdict: check and stale say likely (with the terms) or unlikely; without git nothing is added', () => {
  const p = limiterRepo();
  p.put('src/limiter.js', LIMITER.replace('= 60;', '= 100;'));
  assert.match(p.run('check').out, /^WARN limiter\.md: src\/limiter\.js changed since stamped \(likely: 60, MAX_REQUESTS\)$/m);
  const j = JSON.parse(p.run('stale', '--json').out);
  assert.equal(j[0].verdict, 'likely');
  assert.deepEqual(j[0].terms, ['60', 'MAX_REQUESTS']);
  assert.equal(j[0].entries[0].verdict, 'likely');
  assert.match(p.run('stale').out, /src\/limiter\.js \(likely: 60, MAX_REQUESTS\)/);
  p.put('src/limiter.js', LIMITER + '\nexport function reset() {\n  return true;\n}\n');
  assert.match(p.run('check').out, /^WARN limiter\.md: src\/limiter\.js changed since stamped \(unlikely\)$/m);
  p.done();
});

test('verdict: the base is the commit that holds the stamped code, even after later commits', () => {
  const p = limiterRepo();
  p.put('src/other.js', 'export const x = 2;\n');
  p.commit('unrelated');
  p.put('src/limiter.js', LIMITER.replace('return count < MAX_REQUESTS;', 'return count <= MAX_REQUESTS;'));
  p.commit('code change, page not restamped');
  assert.match(p.run('check').out, /src\/limiter\.js changed since stamped \(likely: MAX_REQUESTS\)/, 'diffed from the stamped state, not HEAD');
  assert.ok(!fs.existsSync(path.join(p.dir, '.specdoctor', 'stamp-bases.json')), 'check never writes');
  p.hook('post-tool', { tool_name: 'Edit', tool_input: { file_path: 'src/limiter.js' } });
  assert.ok(fs.existsSync(path.join(p.dir, '.specdoctor', 'stamp-bases.json')), 'the hooks cache the verified base');
  p.done();
});

// ---------- hooks ----------

test('hooks: a likely edit sends the changed lines, only the page lines that name them, and a fact to add', () => {
  const p = limiterRepo();
  const n = p.edit('src/limiter.js', LIMITER.replace('= 60;', '= 100;')).hookSpecificOutput.additionalContext;
  assert.match(n, /your edit to src\/limiter\.js changes what limiter states \(likely: 60, MAX_REQUESTS\)/);
  assert.match(n, /^ {2}- export const MAX_REQUESTS = 60;$/m);
  assert.match(n, /^ {2}\+ export const MAX_REQUESTS = 100;$/m);
  assert.match(n, /docs\/pages\/limiter\.md says:\n {2}\d+: Requests are capped at 60 per window \(`MAX_REQUESTS`\)\./);
  assert.doesNotMatch(n, /The window is one minute/, 'only the lines that name what changed');
  assert.match(n, /stamp limiter`; if not, fix them first\./);
  assert.match(n, /src\/limiter\.js: has "export const MAX_REQUESTS = 100"/, 'a suggested fact that holds now');
  const s = p.hook('stop');
  assert.equal(s.decision, 'block');
  assert.match(s.reason, /limiter: src\/limiter\.js changed since stamped \(likely: 60, MAX_REQUESTS\)/);
  p.done();
});

test('hooks: a comment-only edit owes nothing; an unlikely edit is one line and is stamped at stop (trail: auto, pageChanged false)', () => {
  const p = limiterRepo();
  p.hook('post-tool', { tool_name: 'Read', tool_input: { file_path: 'src/limiter.js' } }); // the page card arrives here, once
  assert.equal(p.edit('src/limiter.js', '// rate limits\n' + LIMITER), null, 'a comment edit: no note, nothing owed');
  assert.equal(p.hook('stop'), null);
  const n = p.edit('src/limiter.js', LIMITER + '\nexport function reset() {\n  return true;\n}\n').hookSpecificOutput.additionalContext;
  assert.match(n, /^specdoctor: your edit to src\/limiter\.js changed code limiter claims, but nothing limiter states names what changed \(unlikely/);
  assert.equal(n.split('\n').length, 1);
  const s = p.hook('stop');
  assert.equal(s.decision, undefined, 'unlikely never blocks');
  assert.match(s.systemMessage, /stamped automatically \(the change names nothing they state\): limiter\./);
  assert.match(p.run('check').out, /0 errors, 0 warnings/);
  const st = p.trail().filter((e) => e.kind === 'stamp');
  assert.deepEqual(st.at(-1).pages, ['limiter']);
  assert.equal(st.at(-1).auto, true);
  assert.equal(st.at(-1).pageChanged, false);
  p.done();
});

test('hooks: a page whose facts fail is never stamped automatically, even when the change looks unlikely', () => {
  const p = limiterRepo();
  p.put('docs/pages/limiter.md', p.read('docs/pages/limiter.md').replace('WINDOW_MS = 60000', 'WINDOW_MS = 30000'));
  p.commit();
  p.edit('src/limiter.js', LIMITER + '\nexport function reset() {\n  return true;\n}\n');
  const s = p.hook('stop');
  assert.equal(s.decision, 'block');
  assert.match(s.reason, /limiter: fact fails: src\/limiter\.js: WINDOW_MS = 30000/);
  assert.match(p.read('docs/pages/limiter.md'), /src\/limiter\.js@/);
  assert.match(p.run('check').out, /src\/limiter\.js changed since stamped \(unlikely\)/, 'still owed: not stamped');
  p.done();
});

// ---------- stamp events ----------

test('stamp events: one per page, pageChanged says whether the body changed since its previous stamp', () => {
  const p = limiterRepo();
  p.put('src/limiter.js', LIMITER.replace('= 60;', '= 100;'));
  p.run('stamp', 'limiter');
  assert.equal(p.trail().at(-1).pageChanged, false, 'restamped without changing the page: a re-read that changed nothing');
  p.put('src/limiter.js', LIMITER.replace('= 60;', '= 120;'));
  p.put('docs/pages/limiter.md', p.read('docs/pages/limiter.md').replace('capped at 60', 'capped at 120'));
  p.page('other');
  p.run('stamp', 'limiter', 'other');
  const [a, b] = p.trail().slice(-2);
  assert.deepEqual([a.kind, a.pages, a.pageChanged, a.auto], ['stamp', ['limiter'], true, undefined]);
  assert.deepEqual([b.pages, b.pageChanged], [['other'], true], 'a page new to git counts as changed');
  p.done();
});

// ---------- sketch ----------

test('status sketch: valid, may claim code, never owes a stamp, facts still checked (as warnings), not owed in hooks', () => {
  const p = proj({ 'src/s.js': 'export const N = 1;\n' });
  p.page('s', { status: 'sketch', code: '[src/s.js]' }, '```facts\nsrc/s.js: N = 1\n```');
  p.run('stamp', 's');
  p.run('index');
  assert.match(p.run('check').out, /0 errors, 0 warnings/);
  assert.match(p.read('docs/pages/INDEX.md'), /sketch/i);
  p.hook('post-tool', { tool_name: 'Read', tool_input: { file_path: 'src/s.js' } });
  assert.equal(p.edit('src/s.js', 'export const N = 2;\n'), null, 'no note: a sketch is never owed');
  const out = p.run('check').out;
  assert.doesNotMatch(out, /changed since stamped/);
  assert.match(out, /^WARN s\.md: fact fails: src\/s\.js: N = 1/m);
  assert.match(out, /0 errors, 1 warnings/);
  assert.equal(p.hook('stop'), null);
  p.done();
});

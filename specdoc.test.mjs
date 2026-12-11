// Tests for specdoc.mjs. Run: node --test "tools/specdoc/*.test.mjs"
// Every fixture is written to a fresh temp dir; nothing is committed.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseHeader, bodyRefs, findProjectRoot, fileStamp, pageStamp, splitStamp, stripHistory,
  parseFact, evalFact, factLines, globRe, pathStamp, assignedValue, rulesText, NO_HOOK_RULES, linkStamp, anchorExtent, codeOnly, jsonAt } from './specdoc.mjs';

const TOOL = path.join(path.dirname(fileURLToPath(import.meta.url)), 'specdoc.mjs');
const HAS_GIT = !spawnSync('git', ['--version']).error;

// A temp project: <tmp>/.git marks the project root, pages live in <tmp>/docs/pages.
function project() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoc-'));
  fs.mkdirSync(path.join(dir, '.git'));
  const pages = path.join(dir, 'docs', 'pages');
  fs.mkdirSync(pages, { recursive: true });
  const write = (rel, text) => {
    const abs = path.join(pages, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text);
  };
  const read = (rel) => fs.readFileSync(path.join(pages, rel), 'utf8');
  // page('a', { status: 'live', links: '[b]' }, 'body') -> docs/pages/a.md (or sub/a.md via file option)
  const page = (id, fields = {}, body = '', file = `${id}.md`) => {
    const f = { id, title: `Title ${id}`, status: 'built', summary: `Summary of ${id}.`, ...fields };
    const head = Object.entries(f).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${v}`).join('\n');
    write(file, `---\n${head}\n---\n${body}\n`);
  };
  const run = (...args) => {
    let env;
    if (args[0] && typeof args[0] === 'object') env = args.shift().env;
    const r = spawnSync(process.execPath, [TOOL, ...args], { cwd: dir, encoding: 'utf8', env });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  const cleanup = () => fs.rmSync(dir, { recursive: true, force: true });
  return { dir, pages, write, read, page, run, cleanup };
}

// Builds a clean project, runs `index` so check starts clean, returns it.
function cleanProject(setup) {
  const p = project();
  setup(p);
  assert.equal(p.run('index').code, 0);
  return p;
}

// ---------- header parsing ----------

test('parseHeader: scalars, lists, blank values, CRLF, body', () => {
  const r = parseHeader('---\r\nid: a\r\ntitle: A: the first\r\nlinks: [b, c ,d]\r\ncode: []\r\nsuperseded_by:\r\n---\r\nBody [[b]] here.\r\n');
  assert.deepEqual(r.fields, { id: 'a', title: 'A: the first', links: ['b', 'c', 'd'], code: [], superseded_by: '' });
  assert.equal(r.body.trim(), 'Body [[b]] here.');
  assert.deepEqual(bodyRefs('x [[b]] y [[c]] [[b]] [[not an id]]'), ['b', 'c']);
});

test('parseHeader: missing, unclosed and malformed headers', () => {
  assert.match(parseHeader('id: a\n').error, /missing header/);
  assert.match(parseHeader('---\nid: a\n').error, /no closing/);
  assert.match(parseHeader('---\njust words\n---\n').error, /malformed header line 2/);
  assert.match(parseHeader('---\nlinks: [a, b\n---\n').error, /list not closed/);
  assert.match(parseHeader('---\nid: a\nid: b\n---\n').error, /appears twice/);
});

test('findProjectRoot prefers .git over a nearer package.json', () => {
  const p = project();
  const pkg = path.join(p.dir, 'packages', 'x');
  fs.mkdirSync(path.join(pkg, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(pkg, 'package.json'), '{}');
  assert.equal(findProjectRoot(path.join(pkg, 'docs')), p.dir);
  p.cleanup();
});

// ---------- check: clean, errors, warnings, exit codes ----------

test('check: clean pages exit 0 with a count line', () => {
  const p = cleanProject(({ page }) => { page('a', { links: '[b]' }, 'See [[b]].'); page('b'); });
  const r = p.run('check');
  assert.equal(r.code, 0);
  assert.equal(r.out.trim(), '2 pages, 0 errors, 0 warnings');
  p.cleanup();
});

const errorCases = [
  ['missing header', ({ write }) => write('a.md', 'no header here\n'), /missing header/],
  ['malformed header', ({ write }) => write('a.md', '---\nid a\n---\n'), /malformed header line/],
  ['missing required field', ({ page }) => page('a', { summary: undefined }), /missing required field "summary"/],
  ['blank required field', ({ page }) => page('a', { title: '' }), /missing required field "title"/],
  ['id not matching file name', ({ page }) => page('a', {}, '', 'other.md'), /does not match file name "other.md"/],
  ['duplicate id', ({ page }) => { page('a'); page('a', {}, '', 'sub/a.md'); }, /duplicate id "a"/],
  ['bad status', ({ page }) => page('a', { status: 'done' }), /status "done" is not one of/],
  ['broken links entry', ({ page }) => page('a', { links: '[ghost]' }), /links entry "ghost" names no page/],
  ['broken stamped links entry', ({ page }) => page('a', { links: '[ghost@1234abcd]' }), /links entry "ghost" names no page/],
  ['broken body ref', ({ page }) => page('a', {}, 'See [[ghost]].'), /\[\[ghost\]\] in the body names no page/],
  ['superseded without superseded_by', ({ page }) => page('a', { status: 'superseded', superseded_by: '' }), /superseded_by is empty/],
  ['superseded_by not resolving', ({ page }) => page('a', { status: 'superseded', superseded_by: 'ghost' }), /superseded_by "ghost" names no page/],
  ['unclosed history block', ({ page }) => page('a', {}, 'Now.\n<!-- history -->\nOld.'), /unclosed <!-- history --> block/],
  ['history close without open', ({ page }) => page('a', {}, 'Now.\n<!-- /history -->'), /without an opening/],
  ['brief with no header', ({ page, write }) => { page('a'); write('briefs/r.md', '## Asking\nHi.\n'); }, /^ERROR briefs\/r\.md: missing header/m],
  ['brief id not resolving', ({ page, write }) => { page('a'); write('briefs/r.md', '---\ntitle: R\nids: [a, ghost]\n---\n## Asking\n## Questions\n'); }, /briefs\/r\.md: ids entry "ghost" names no page/],
  ['brief without ids', ({ page, write }) => { page('a'); write('briefs/r.md', '---\ntitle: R\n---\n## Asking\n## Questions\n'); }, /missing required field "ids"/],
];

for (const [name, setup, pattern] of errorCases) {
  test(`check error: ${name} (exit 1)`, () => {
    const p = project();
    setup(p);
    const r = p.run('check');
    assert.equal(r.code, 1, r.out + r.err);
    assert.match(r.out, /^ERROR \S+: /m);
    assert.match(r.out, pattern);
    p.cleanup();
  });
}

const warningCases = [
  ['body over maxWords (from specdoc.json)', ({ page, write }) => { write('specdoc.json', '{ "maxWords": 5 }'); page('a', {}, 'one two three four five six'); }, /body is 6 words \(limit 5; /],
  ['missing code path', ({ page, dir }) => { fs.writeFileSync(path.join(dir, 'real.ts'), ''); page('a', { status: 'planned', code: '[real.ts, src/gone.ts]' }); }, /^WARN a\.md: code path "src\/gone\.ts" does not exist$/m],
  ['live page links to dropped page', ({ page }) => { page('a', { status: 'live', links: '[b]' }); page('b', { status: 'dropped' }); }, /live page links to dropped page "b"/],
  ['built page refs superseded page in body', ({ page }) => { page('a', {}, '[[b]]'); page('b', { status: 'superseded', superseded_by: 'c' }); page('c'); }, /built page links to superseded page "b"/],
  ['unknown header key', ({ page }) => page('a', { owner: 'paul' }), /unknown header key "owner"/],
  ['live page links to planned page', ({ page }) => { page('a', { status: 'live' }, 'See [[b]].'); page('b', { status: 'planned' }); }, /^WARN a\.md: live page links to planned page "b" \(use about: for a reference\)$/m],
  ['superseded_by names a dropped page', ({ page }) => { page('a', { status: 'superseded', superseded_by: 'b' }); page('b', { status: 'dropped' }); }, /^WARN a\.md: superseded_by "b" is itself dropped$/m],
  ['built page with code and no stamps', ({ page, dir }) => { fs.writeFileSync(path.join(dir, 'x.ts'), ''); page('a', { links: '[b]', code: '[x.ts]' }); page('b', { status: 'planned' }); }, /^WARN a\.md: no stamps/m],
  ['leftover markers on a built page', ({ page }) => page('a', {}, 'TODO: decide.\n```\nTBD in a fence\n```\nWhy??? NEEDS CLARIFICATION'), /^WARN a\.md: leftover markers in the body: TODO, \?\?\?, NEEDS CLARIFICATION$/m],
  ['brief unknown key and missing section', ({ page, write }) => { page('a'); write('briefs/r.md', '---\ntitle: R\nids: [a]\nowner: x\n---\n## Asking\nHi.\n## Questions\nQ?\n'); }, /briefs\/r\.md: unknown header key "owner"/],
];

for (const [name, setup, pattern] of warningCases) {
  test(`check warning: ${name} (exit 0)`, () => {
    const p = cleanProject(setup);
    const r = p.run('check');
    assert.equal(r.code, 0, r.out + r.err);
    assert.match(r.out, pattern);
    assert.match(r.out, /0 errors, 1 warnings/);
    p.cleanup();
  });
}

test('check: markers ignored on planned pages and inside fences', () => {
  const p = cleanProject(({ page }) => { page('a', { status: 'planned' }, 'TODO'); page('b', {}, '```\nTODO ???\n```'); });
  assert.match(p.run('check').out, /0 errors, 0 warnings/);
  p.cleanup();
});

test('check: planned page linking to a dropped page is not a warning', () => {
  const p = cleanProject(({ page }) => { page('a', { status: 'planned', links: '[b]' }); page('b', { status: 'dropped' }); });
  assert.match(p.run('check').out, /0 errors, 0 warnings/);
  p.cleanup();
});

test('check: a page naming the page it replaced is not a warning', () => {
  const p = cleanProject(({ page }) => { page('a', {}, 'Replaces [[b]].'); page('b', { status: 'superseded', superseded_by: 'a' }); });
  assert.match(p.run('check').out, /0 errors, 0 warnings/);
  p.cleanup();
});

test('check: word count excludes history blocks', () => {
  const p = cleanProject(({ page, write }) => {
    write('specdoc.json', '{ "maxWords": 4 }');
    page('a', {}, 'one two three\n<!-- history -->\nfour five six seven\n<!-- /history -->');
  });
  assert.match(p.run('check').out, /0 errors, 0 warnings/);
  p.cleanup();
});

test('check: missing INDEX.md is a warning', () => {
  const p = project();
  p.page('a');
  const r = p.run('check');
  assert.equal(r.code, 0);
  assert.match(r.out, /^WARN INDEX\.md: missing/m);
  p.cleanup();
});

test('check: a stale INDEX.md is flagged, and index fixes it', () => {
  const p = cleanProject(({ page }) => page('a'));
  p.page('a', { summary: 'A new summary.' });
  assert.match(p.run('check').out, /^WARN INDEX\.md: out of date/m);
  p.run('index');
  assert.match(p.run('check').out, /0 warnings/);
  p.cleanup();
});

test('check --json: shape and finding fields', () => {
  const p = project();
  p.page('a', { links: '[ghost]', owner: 'x' });
  const r = p.run('check', '--json');
  assert.equal(r.code, 1);
  const j = JSON.parse(r.out);
  assert.deepEqual(Object.keys(j), ['ok', 'errors', 'warnings']);
  assert.equal(j.ok, false);
  assert.deepEqual(j.errors[0], { level: 'error', file: 'a.md', id: 'a', message: 'links entry "ghost" names no page' });
  for (const w of j.warnings) assert.deepEqual(Object.keys(w), ['level', 'file', 'id', 'message']);
  assert.equal(j.warnings.find((w) => w.file === 'INDEX.md').id, null);
  p.cleanup();
});

test('exit 2 on usage errors', () => {
  const p = project();
  p.page('a');
  assert.equal(p.run().code, 2);
  assert.equal(p.run('frobnicate').code, 2);
  assert.equal(p.run('check', '--bogus').code, 2);
  assert.equal(p.run('check', '--root', 'no/such/dir').code, 2);
  assert.equal(p.run('pack').code, 2);
  assert.equal(p.run('pack', 'ghost').code, 2);
  assert.equal(p.run('pack', 'a', '--depth', '-1').code, 2);
  assert.equal(p.run('pack', 'a', '--full', 'ghost').code, 2);
  assert.equal(p.run('pack', 'a', '--budget', 'lots').code, 2);
  assert.equal(p.run('pack', '--brief', 'nope').code, 2);
  assert.equal(p.run('stamp').code, 2);
  assert.equal(p.run('stamp', 'a', '--all').code, 2);
  assert.equal(p.run('stamp', 'ghost').code, 2);
  assert.equal(p.run('list', '--status', 'done').code, 2);
  p.write('specdoc.json', '{ not json');
  assert.equal(p.run('check').code, 2);
  p.cleanup();
});

test('--root and --project options', () => {
  const p = project();
  const alt = path.join(p.dir, 'design');
  fs.mkdirSync(path.join(alt, 'src'), { recursive: true });
  fs.writeFileSync(path.join(alt, 'src', 'x.ts'), '');
  fs.writeFileSync(path.join(alt, 'a.md'), '---\nid: a\ntitle: A\nstatus: live\nsummary: s\ncode: [src/x.ts]\n---\n');
  assert.equal(p.run('index', '--root', 'design').code, 0);
  assert.match(p.run('check', '--root', 'design').out, /code path "src\/x\.ts" does not exist/);
  assert.equal(p.run('stamp', 'a', '--root', 'design', '--project', 'design').code, 0);
  assert.match(p.run('check', '--root', 'design', '--project', 'design').out, /0 warnings/);
  p.cleanup();
});

// ---------- stamps ----------

test('fileStamp: CRLF and LF give the same stamp; 8 hex chars', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoc-'));
  fs.writeFileSync(path.join(dir, 'lf.txt'), 'a\nb\n');
  fs.writeFileSync(path.join(dir, 'crlf.txt'), 'a\r\nb\r\n');
  fs.writeFileSync(path.join(dir, 'other.txt'), 'a\nc\n');
  const s = fileStamp(path.join(dir, 'lf.txt'));
  assert.match(s, /^[0-9a-f]{8}$/);
  assert.equal(fileStamp(path.join(dir, 'crlf.txt')), s);
  assert.notEqual(fileStamp(path.join(dir, 'other.txt')), s);
  assert.equal(fileStamp(path.join(dir, 'gone.txt')), null);
  assert.equal(fileStamp(dir), null);
  assert.deepEqual(splitStamp('src/a@b.ts@3f2a1c9b'), { target: 'src/a@b.ts', stamp: '3f2a1c9b' });
  assert.deepEqual(splitStamp('kits@nothex12'), { target: 'kits@nothex12', stamp: null });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('pageStamp hashes status, summary and body only', () => {
  const base = { status: 'built', summary: 's', body: 'b', title: 'T', links: [] };
  const s = pageStamp(base);
  assert.equal(pageStamp({ ...base, title: 'Other', links: ['x'] }), s);
  for (const change of [{ status: 'live' }, { summary: 't' }, { body: 'c' }]) assert.notEqual(pageStamp({ ...base, ...change }), s);
});

test('stamp: round trip keeps everything but the stamped entries, CRLF included', () => {
  const p = project();
  fs.mkdirSync(path.join(p.dir, 'src'));
  fs.writeFileSync(path.join(p.dir, 'src', 'a.ts'), 'code\n');
  p.page('b');
  const original = '---\r\nid: a\r\ntitle: Alpha\r\nstatus: built\r\nsummary: S.\r\nlinks: [b ,  c@00000000]\r\nowner: me\r\ncode:   [src/a.ts]\r\nverified: old\r\n---\r\nBody [[b]].\r\n\r\nMore.  \r\n';
  p.write('a.md', original);
  p.page('c', { status: 'planned' });
  const r = p.run('stamp', 'a');
  assert.equal(r.code, 0, r.out + r.err);
  const sB = linkStamp({ title: 'Title b', status: 'built', summary: 'Summary of b.', superseded_by: '' }); // v5: links stamp the essentials
  const after = p.read('a.md');
  const expected = original
    .replace('links: [b ,  c@00000000]', `links: [b@${sB} ,  c@${after.match(/c@([0-9a-f]{8})/)[1]}]`)
    .replace('code:   [src/a.ts]', `code:   [src/a.ts@${fileStamp(path.join(p.dir, 'src', 'a.ts'))}]`);
  assert.equal(after, expected);
  assert.notEqual(after.match(/c@([0-9a-f]{8})/)[1], '00000000');
  assert.match(r.out, /^a\.md: b@[0-9a-f]{8} \(new\)$/m);
  assert.match(r.out, /^a\.md: c@[0-9a-f]{8} \(was @00000000\)$/m);
  assert.match(r.out, /1 pages, 3 entries changed, 0 unresolved/); // v5: "unresolved" (stamp has no errors now)
  // second run: nothing changes, file byte-identical
  const again = p.run('stamp', 'a');
  assert.match(again.out, /1 pages, 0 entries changed, 0 unresolved/);
  assert.equal(p.read('a.md'), after);
  p.cleanup();
});

// v5 changed this test: a link stamps the linked page's title/status/summary/superseded_by, so a body edit no longer
// cascades and a title edit now does (v4: the reverse).
test('stamp: editing a target title flags dependants; editing its body or links, or restamping it, does not', () => {
  const p = cleanProject(({ page }) => {
    page('a', { links: '[b]' }, 'Uses [[b]].');
    page('b', { links: '[c]' }, 'B body.');
    page('c');
  });
  assert.equal(p.run('stamp', '--all').code, 0);
  assert.match(p.run('check').out, /0 errors, 0 warnings/);
  // b's links, body and its own stamps change: a is not flagged
  p.write('b.md', p.read('b.md').replace('links: [c@', 'links: [a, c@').replace('B body.', 'B body, edited.'));
  assert.match(p.run('check').out, /0 errors, 0 warnings/);
  p.run('stamp', 'b');
  assert.match(p.run('check').out, /0 errors, 0 warnings/);
  // b's title changes: a is flagged, c's dependants are not
  p.write('b.md', p.read('b.md').replace('title: Title b', 'title: Bee'));
  p.run('index');
  const r = p.run('check');
  assert.equal(r.code, 0);
  assert.match(r.out, /^WARN a\.md: b changed since stamped$/m);
  assert.match(r.out, /^1 pages changed since stamped \(specdoc stale\)\n3 pages, 0 errors, 1 warnings$/m);
  const j = JSON.parse(p.run('index', '--json').out);
  assert.deepEqual(j.find((x) => x.id === 'a').stale, ['b']);
  p.run('stamp', 'a');
  assert.match(p.run('check').out, /0 warnings/);
  p.cleanup();
});

test('stamp: a changed code file is flagged; check never writes', () => {
  const p = cleanProject(({ page, dir }) => { fs.writeFileSync(path.join(dir, 'x.ts'), 'one\n'); page('a', { code: '[x.ts]' }); });
  p.run('stamp', 'a');
  fs.writeFileSync(path.join(p.dir, 'x.ts'), 'one\r\n'); // CRLF only: same stamp
  assert.match(p.run('check').out, /0 warnings/);
  fs.writeFileSync(path.join(p.dir, 'x.ts'), 'two\n');
  const before = p.read('a.md');
  const r = p.run('check');
  assert.match(r.out, /^WARN a\.md: x\.ts changed since stamped$/m);
  assert.equal(p.read('a.md'), before);
  p.cleanup();
});

// v5 changed this test: stamp stamps what resolves and warns on the rest (v4 refused the whole page).
test('stamp: partial stamp with unresolved entries; exit 1 only when nothing resolved', () => {
  const p = project();
  p.page('a', { links: '[b, ghost]', code: '[gone.ts]' });
  p.page('b', { links: '[a]' });
  p.page('c', { links: '[nobody]' });
  const r = p.run('stamp', '--all');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^WARN a\.md: code path "gone\.ts" does not exist \(left as is\)$/m);
  assert.match(r.out, /^WARN a\.md: links entry "ghost" names no page \(left as is\)$/m);
  assert.match(p.read('a.md'), /^links: \[b@[0-9a-f]{8}, ghost\]$/m);
  assert.match(p.read('a.md'), /^code: \[gone\.ts\]$/m);
  assert.match(p.read('b.md'), /links: \[a@[0-9a-f]{8}\]/);
  assert.match(r.out, /3 pages, 2 entries changed, 3 unresolved$/m);
  const c = p.run('stamp', 'c');
  assert.equal(c.code, 1, 'nothing could be stamped');
  const q = p.run('stamp', '--all', '--quiet');
  assert.equal(q.out, '3 pages, 0 entries changed, 3 unresolved\n');
  p.cleanup();
});

// ---------- index / list ----------

test('index: status order, id order, links, skips empty tables, deterministic', () => {
  const p = project();
  p.page('zeta', { status: 'live' });
  p.page('alpha', { status: 'live', summary: 'Has a | pipe.' });
  p.page('mid', { status: 'planned' });
  p.page('old', { status: 'superseded', superseded_by: 'alpha' });
  p.page('deep', { status: 'on-preview' }, '', 'sub/folder/deep.md');
  const stdout = p.run('index', '--stdout').out;
  assert.equal(p.run('index').code, 0);
  const written = fs.readFileSync(path.join(p.pages, 'INDEX.md'), 'utf8');
  assert.equal(written, stdout);
  p.run('index');
  assert.equal(fs.readFileSync(path.join(p.pages, 'INDEX.md'), 'utf8'), written, 'second run is byte-identical');
  assert.match(written.split('\n')[0], /Generated by specdoc/);
  const headings = written.split('\n').filter((l) => l.startsWith('## '));
  assert.deepEqual(headings, ['## live (2)', '## on-preview (1)', '## planned (1)', '## superseded (1)']);
  assert.ok(written.indexOf('[alpha](alpha.md)') < written.indexOf('[zeta](zeta.md)'));
  assert.match(written, /\| \[deep\]\(sub\/folder\/deep\.md\) \| Title deep \| Summary of deep\. \|/);
  assert.match(written, /Has a \\\| pipe\./);
  p.cleanup();
});

test('briefs are not pages: skipped by index and the page count', () => {
  const p = cleanProject(({ page, write }) => { page('a'); write('briefs/r.md', '---\ntitle: R\nids: [a]\n---\n## Asking\nA.\n## Questions\nQ.\n'); });
  assert.ok(!p.read('INDEX.md').includes('briefs'));
  assert.match(p.run('check').out, /^1 pages, 0 errors, 0 warnings$/m);
  p.cleanup();
});

test('index --json and list: shape, stripped stamps, filter, deterministic', () => {
  const p = cleanProject(({ page, dir }) => {
    fs.writeFileSync(path.join(dir, 'x.ts'), '');
    page('b', { status: 'live', title: 'Bee', links: '[a]', code: '[x.ts]' });
    page('a', { status: 'planned' });
    page('c', { status: 'dropped' });
  });
  p.run('stamp', 'b');
  const out = p.run('index', '--json').out;
  assert.equal(p.run('index', '--json').out, out);
  const j = JSON.parse(out);
  assert.deepEqual(j.map((x) => x.id), ['b', 'a', 'c']);
  assert.deepEqual(j[0], { id: 'b', title: 'Bee', status: 'live', summary: 'Summary of b.', file: 'b.md', links: ['a'], code: ['x.ts'], stale: [] });
  assert.deepEqual(p.run('list').out.split('\n').filter(Boolean), ['b  live     Bee', 'a  planned  Title a', 'c  dropped  Title c']);
  assert.deepEqual(p.run('list', '--status', 'planned,dropped').out.split('\n').filter(Boolean), ['a  planned  Title a', 'c  dropped  Title c']);
  assert.deepEqual(JSON.parse(p.run('list', '--status', 'live', '--json').out).map((x) => x.id), ['b']);
  p.cleanup();
});

// ---------- pack ----------

// Chain a -> b -> c -> d, a also links dropped x and superseded y (replaced by b).
function packProject() {
  return cleanProject(({ page }) => {
    page('a', { title: 'Alpha', links: '[b, x]', code: '[src/a.ts]', verified: 'abc123' }, '# Heading\nUses [[y]] and [[b]].');
    page('b', { title: 'Bravo', status: 'live' }, 'Next is [[c]].');
    page('c', { title: 'Charlie' }, 'Then [[d]].', 'sub/c.md');
    page('d', { title: 'Delta' }, 'End.');
    page('x', { title: 'Xray', status: 'dropped' }, 'Dropped idea.');
    page('y', { title: 'Yankee', status: 'superseded', superseded_by: 'b' }, 'Old idea.');
    page('e', { title: 'Echo', links: '[a]' }, 'Points at [[a]].');
  });
}

const fullTitles = (text) => text.split('\n').filter((l) => /^## /.test(l) && !/^## (Also referenced|Asking|Questions)$/.test(l)).map((l) => l.slice(3));
const tableTitles = (text) => (text.split('## Also referenced')[1] || '').split('\n').filter((l) => /^\| (?!title|---)/.test(l)).map((l) => l.split(' | ')[0].slice(2));

test('pack: depth 0, 1, 2; linked pages as one summary table in first-mention order', () => {
  const p = packProject();
  const d0 = p.run('pack', 'a', '--depth', '0').out;
  assert.deepEqual(fullTitles(d0), ['Alpha (built)']);
  assert.ok(!d0.includes('## Also referenced'));
  const d1 = p.run('pack', 'a').out;
  assert.deepEqual(fullTitles(d1), ['Alpha (built)']);
  assert.deepEqual(tableTitles(d1), ['Bravo']);
  assert.match(d1, /## Also referenced\n\n\| title \| status \| summary \|\n\|---\|---\|---\|\n\| Bravo \| live \| Summary of b\. \|/);
  assert.ok(!d1.includes('Next is'));
  assert.deepEqual(tableTitles(p.run('pack', 'a', '--depth', '2').out), ['Bravo', 'Charlie']);
  assert.deepEqual(fullTitles(p.run('pack', 'a', '--depth', '2', '--full-links').out), ['Alpha (built)', 'Bravo (live)', 'Charlie (built)']);
  const full = p.run('pack', 'a', '--depth', '2', '--full', 'c').out;
  assert.deepEqual(fullTitles(full), ['Alpha (built)', 'Charlie (built)']);
  assert.deepEqual(tableTitles(full), ['Bravo']);
  p.cleanup();
});

test('pack: linked dropped/superseded pages are left out and listed; kept when named; Replaces line', () => {
  const p = packProject();
  const r = p.run('pack', 'a', '--full-links');
  assert.ok(!r.out.includes('Dropped idea.') && !r.out.includes('Old idea.'));
  assert.match(r.out, /Left out \(linked, but dropped or superseded\): Xray \(dropped\); Yankee \(superseded\)\./);
  assert.match(r.err, /left out: x \(dropped\), y \(superseded\)/);
  assert.match(r.out, /## Bravo \(live\)\n\nReplaces: Yankee\n/);
  assert.ok(!p.run('pack', 'b', '--depth', '0').out.includes('Replaces'), 'only when the replaced page is in the pack or left out');
  const named = p.run('pack', 'y', '--depth', '0').out;
  assert.match(named, /## Yankee \(superseded\)\n\nReplaced by \*\*Bravo\*\* \(not included\)\./);
  assert.match(named, /Old idea\./);
  p.cleanup();
});

test('pack: [[id]] rewriting, headers stripped, no code/verified, headings nested, Packed line', () => {
  const p = packProject();
  const out = p.run('pack', 'a', '--title', 'Review me').out;
  assert.match(out, /^<!-- specdoc pack: generated \d{4}-\d{2}-\d{2}, do not edit; regenerate with specdoc pack -->\n\n# Review me\n\nPacked \d{4}-\d{2}-\d{2}( from \S+)?\n\n## Alpha \(built\)\n\n### Heading\n/);
  assert.match(out, /Uses \*\*Yankee\*\* \(not included\) and \*\*Bravo\*\*\./, 'summary-only page is in the pack: bold title');
  for (const noise of ['\n---\n', 'src/a.ts', 'abc123', 'summary:', 'links:', '## Contents']) assert.ok(!out.includes(noise), noise);
  p.cleanup();
});

test('pack: named order kept, then linked pages breadth-first by first mention; -o writes a file', () => {
  const p = cleanProject(({ page }) => {
    page('n1', { links: '[z]' }, 'See [[m]] then [[a]].');
    page('n2', {}, 'See [[b]] and [[m]].');
    page('z', {}, 'See [[deep]].'); page('m'); page('a'); page('b'); page('deep');
  });
  const out = p.run('pack', 'n2', 'n1', '--depth', '2').out;
  assert.deepEqual(fullTitles(out), ['Title n2 (built)', 'Title n1 (built)']);
  assert.deepEqual(tableTitles(out), ['Title b', 'Title m', 'Title z', 'Title a', 'Title deep']);
  const r = p.run('pack', 'n1', '-o', 'pack.md');
  assert.equal(r.code, 0);
  assert.equal(r.out, '');
  assert.deepEqual(tableTitles(fs.readFileSync(path.join(p.dir, 'pack.md'), 'utf8')), ['Title z', 'Title m', 'Title a']);
  p.cleanup();
});

test('pack: history blocks left out unless --history; their links do not pull pages in', () => {
  const p = cleanProject(({ page }) => {
    page('a', {}, 'Now.\n<!-- history -->\nWas [[b]] once.\n<!-- /history -->\nAfter.');
    page('b');
  });
  const out = p.run('pack', 'a').out;
  assert.ok(!out.includes('Was') && !out.includes('Also referenced'));
  assert.match(out, /Now\.[\s\S]*After\./);
  const withH = p.run('pack', 'a', '--history').out;
  assert.match(withH, /Was \*\*Title b\*\* once\./);
  assert.equal(stripHistory('x<!-- history -->y<!--/history-->z'), 'xz');
  p.cleanup();
});

test('pack: size on stderr; --budget over exits 1 and writes nothing', () => {
  const p = packProject();
  const r = p.run('pack', 'a');
  assert.match(r.err, /size: ~\d+ tokens; words per page: a \d+, \(also referenced\) \d+/);
  const tokens = Number(/~(\d+) tokens/.exec(r.err)[1]);
  assert.equal(p.run('pack', 'a', '--budget', String(tokens)).code, 0);
  const over = p.run('pack', 'a', '--budget', String(tokens - 1), '-o', 'out.md');
  assert.equal(over.code, 1);
  assert.equal(over.out, '');
  assert.match(over.err, /over budget/);
  assert.ok(!fs.existsSync(path.join(p.dir, 'out.md')));
  p.cleanup();
});

test('pack --brief: title, asking, pages, questions last; command line overrides', () => {
  const p = packProject();
  p.write('briefs/review.md', '---\ntitle: Controls review\nids: [a]\ndepth: 0\n---\nIgnored preamble.\n## Asking\nPlease review [[a]].\n## Questions\n1. Is [[b]] right?\n');
  assert.ok(!p.run('check').out.includes('briefs/'), 'a valid brief has no findings');
  const out = p.run('pack', '--brief', 'review').out;
  assert.match(out, /^<!-- specdoc pack[^\n]*-->\n\n# Controls review\n\nPacked [^\n]+\n\n## Asking\n\nPlease review \*\*Alpha\*\*\.\n\n## Alpha \(built\)/);
  assert.ok(out.endsWith('## Questions\n\n1. Is **Bravo** (not included) right?\n'));
  assert.ok(!out.includes('Ignored preamble') && !out.includes('Also referenced'));
  const over = p.run('pack', 'd', '--brief', 'review.md', '--title', 'Other', '--depth', '1').out;
  assert.match(over, /^<!-- specdoc pack[^\n]*-->\n\n# Other\n/);
  assert.deepEqual(fullTitles(over), ['Delta (built)']);
  assert.match(over, /Please review \*\*Alpha\*\* \(not included\)\./);
  p.cleanup();
});

test('pack: Packed line with no git on PATH', () => {
  const p = packProject();
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoc-nogit-'));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== 'path'));
  env.PATH = empty;
  const r = p.run({ env }, 'pack', 'a', '--title', 'T');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, new RegExp(`^<!-- specdoc pack: generated ${new Date().toISOString().slice(0, 10)}[^\\n]*\\n\\n# T\\n\\nPacked ${new Date().toISOString().slice(0, 10)}\\n\\n`));
  fs.rmSync(empty, { recursive: true, force: true });
  p.cleanup();
});

test('pack: Packed line has the commit and +dirty from a real git repo', { skip: !HAS_GIT && 'git not found' }, () => {
  const p = packProject();
  fs.rmSync(path.join(p.dir, '.git'), { recursive: true, force: true });
  const git = (...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: p.dir, encoding: 'utf8' });
  git('init', '-q');
  git('add', '-A');
  assert.equal(git('commit', '-q', '-m', 'pages').status, 0);
  const sha = git('rev-parse', '--short', 'HEAD').stdout.trim();
  const line = () => p.run('pack', 'a').out.split('\n')[2]; // line 0 is the pack marker
  assert.match(line(), new RegExp(`^Packed \\d{4}-\\d{2}-\\d{2} from ${sha}$`));
  fs.writeFileSync(path.join(p.dir, 'outside.txt'), 'not under the pages root');
  assert.match(line(), new RegExp(`from ${sha}$`), 'changes outside the root are not dirty');
  p.page('d', { title: 'Delta' }, 'Changed.');
  assert.match(line(), new RegExp(`from ${sha}\\+dirty$`));
  p.cleanup();
});

// ---------- v3 ----------

// Writes a file under the project root (not the pages root).
const put = (p, rel, text) => {
  const abs = path.join(p.dir, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, text);
};
const lines = (out) => out.split('\n').filter((l) => /^(WARN|ERROR) /.test(l));

test('types: Type column only when a page has one; list/index JSON gain type; list --type; bad type warns', () => {
  const p = project();
  p.page('a');
  p.run('index');
  assert.ok(p.read('INDEX.md').includes('| id | title | summary |'));
  p.page('b', { type: 'floor', status: 'live' });
  p.page('c', { type: 'mechanic' });
  p.page('d', { type: 'floor', status: 'dropped' });
  p.run('index');
  const idx = p.read('INDEX.md');
  assert.match(idx, /\| id \| type \| title \| summary \|\n\|---\|---\|---\|---\|/);
  assert.match(idx, /\| \[b\]\(b\.md\) \| floor \| Title b \|/);
  assert.match(idx, /\| \[a\]\(a\.md\) \| {2}\| Title a \|/);
  const j = JSON.parse(p.run('index', '--json').out);
  assert.equal(j.find((x) => x.id === 'b').type, 'floor');
  assert.ok(!('type' in j.find((x) => x.id === 'a')));
  assert.deepEqual(p.run('list', '--type', 'floor').out.split('\n').filter(Boolean).map((l) => l.split(' ')[0]), ['b', 'd']);
  assert.deepEqual(JSON.parse(p.run('list', '--type', 'floor,mechanic', '--status', 'built', '--json').out).map((x) => x.id), ['c']);
  p.page('e', { type: 'two words' });
  p.run('index');
  assert.match(p.run('check').out, /^WARN e\.md: type "two words" must be one word or hyphenated words$/m);
  p.cleanup();
});

test('pack --type adds every non-retired page of those types after the named pages', () => {
  const p = cleanProject(({ page }) => {
    page('a'); page('f2', { type: 'floor' }); page('f1', { type: 'floor', status: 'planned' });
    page('f0', { type: 'floor', status: 'dropped' }); page('m', { type: 'mechanic' });
  });
  assert.deepEqual(fullTitles(p.run('pack', 'a', '--type', 'floor', '--depth', '0').out), ['Title a (built)', 'Title f1 (planned)', 'Title f2 (built)']);
  assert.deepEqual(fullTitles(p.run('pack', '--type', 'mechanic,floor', '--depth', '0').out), ['Title f1 (planned)', 'Title f2 (built)', 'Title m (built)']);
  assert.equal(p.run('pack', '--type', 'nothing').code, 2);
  p.cleanup();
});

test('replaces: resolves, warns while the old page is still current, and on a conflicting superseded_by', () => {
  const p = cleanProject(({ page }) => {
    page('new', { replaces: '[old, other]' }, 'Replaces [[old]].');
    page('old', { status: 'live' });
    page('other', { status: 'superseded', superseded_by: 'third' });
    page('third');
    page('plan', { status: 'planned', replaces: '[ghost]' });
  });
  const r = p.run('check');
  assert.equal(r.code, 1);
  assert.deepEqual(lines(r.out), [
    'ERROR plan.md: replaces entry "ghost" names no page',
    'WARN new.md: new replaces old, but old is still live',
    'WARN new.md: new replaces other, but other says superseded_by third',
  ]);
  p.cleanup();
});

test('replaces: a built page replacing a retired page is clean; stamped like links; pack shows both directions', () => {
  const p = cleanProject(({ page }) => {
    page('new', { title: 'New', replaces: '[old]', links: '[keep]' }, 'Instead of [[old]].');
    page('old', { title: 'Old', status: 'dropped' }, 'Old body.');
    page('older', { title: 'Older', status: 'superseded', superseded_by: 'new' });
    page('keep', { title: 'Keep' });
  });
  assert.match(p.run('check').out, /0 errors, 0 warnings/);
  assert.equal(p.run('stamp', 'new').code, 0);
  assert.match(p.read('new.md'), /^replaces: \[old@[0-9a-f]{8}\]$/m);
  p.write('old.md', p.read('old.md').replace('Summary of old.', 'Changed.')); // v5: a summary edit (body edits no longer cascade)
  assert.match(p.run('check').out, /^WARN new\.md: old changed since stamped$/m);
  const out = p.run('pack', 'new', 'older').out;
  assert.match(out, /## New \(built\)\n\nReplaces: Older; Old\n/);
  assert.match(out, /Left out \(linked, but dropped or superseded\): Old \(dropped\)\./, 'replaces is followed like a link');
  assert.match(p.run('pack', 'old', '--depth', '0').out, /## Old \(dropped\)\n\nReplaced by \*\*New\*\* \(not included\)\./);
  p.cleanup();
});

test('teaches/uses: untaught term, ordering by orderKey, same order fine, case-insensitive, retired teachers ignored', () => {
  const p = cleanProject(({ page, write }) => {
    write('specdoc.json', '{ "orderKey": "floor" }');
    page('f1', { floor: '1', teaches: '[Dash]', uses: '[dash]' });
    page('f2', { floor: '2', uses: '[swap, Dash, typo]' });
    page('f5', { floor: '5', teaches: '[swap]' });
    page('f7', { floor: '7', teaches: '[swap]' });
    page('f9', { floor: '9', uses: '[ghost-term]' });
    page('gone', { status: 'dropped', teaches: '[ghost-term]' });
    page('free', { uses: '[swap]' });
    page('bad', { floor: 'ten' });
  });
  assert.deepEqual(lines(p.run('check').out), [
    'WARN bad.md: floor "ten" is not a number',
    'WARN f2.md: uses "swap" (floor 2) before it is taught on f5 (floor 5)',
    'WARN f2.md: uses "typo" but no page teaches it',
    'WARN f9.md: uses "ghost-term" but no page teaches it',
  ]);
  const j = JSON.parse(p.run('index', '--json').out);
  assert.deepEqual(j.find((x) => x.id === 'f1').teaches, ['Dash']);
  p.cleanup();
});

test('teaches/uses: default order key is "order"; a teacher without an order does not trigger the ordering rule', () => {
  const p = cleanProject(({ page }) => {
    page('a', { order: '1', uses: '[x]' });
    page('b', { teaches: '[x]' });
    page('c', { order: '3', teaches: '[y]' });
    page('d', { order: '2', uses: '[y]' });
  });
  assert.deepEqual(lines(p.run('check').out), ['WARN d.md: uses "y" (order 2) before it is taught on c (order 3)']);
  p.cleanup();
});

test('facts: each form passing and failing on a temp file', () => {
  const p = project();
  put(p, 'src/a.ts', [
    'export const SPEED = 4; // tiles per tick',
    'const LABEL: string = "Ditto";',
    'export const SPEED = 9;',
    'const obj = {',
    '  LIMIT: 25,',
    '  "QUOTED": \'x\', // a comment',
    '  ONE_LINE: 1, TWO: 2,',
    '};',
    'obj.SHADOW = 1;',
    'const NOT_SHADOW = 2;',
    'if (SPEED_X === 3) {}',
  ].join('\n'));
  put(p, 'cfg.yml', 'name: road # comment\ncount: 4.0\n');
  put(p, 'data.json', JSON.stringify({ floors: [{ label: 'One' }, { label: 'Two', n: [1, 2] }], on: true }));
  const fact = (line) => { const f = parseFact(line); assert.ok(f, line); return evalFact(f, p.dir); };
  const ok = (line) => assert.equal(fact(line).ok, true, `${line}: ${JSON.stringify(fact(line))}`);
  const bad = (line, note) => { const r = fact(line); assert.equal(r.ok, false, line); if (note) assert.equal(r.note, note); };
  ok('src/a.ts: SPEED = 4');
  bad('src/a.ts: SPEED = 9', 'file says 4'); // first assignment wins
  ok('src/a.ts: LABEL = Ditto');
  ok('src/a.ts: LABEL = "Ditto"');
  ok("src/a.ts: LABEL = 'Ditto'");
  ok('src/a.ts: LIMIT = 25');
  ok('src/a.ts: QUOTED = x');
  bad('src/a.ts: ONE_LINE = 1', 'file says 1, TWO: 2'); // the rest of the line, as documented
  bad('src/a.ts: SHADOW = 1', 'SHADOW not found'); // preceded by "."
  bad('src/a.ts: SPEED_X = 3', 'SPEED_X not found'); // === is not an assignment
  ok('src/a.ts: NOT_SHADOW = 2');
  ok('src/a.ts: has "tiles per tick"');
  bad('src/a.ts: has "no such text"', 'not found');
  ok('src/a.ts: lacks "no such text"');
  bad('src/a.ts: lacks "Ditto"', 'found on line 2');
  ok('cfg.yml: name = road');
  bad('cfg.yml: count = 4', 'file says 4.0'); // numbers compare as text
  ok('data.json: floors.1.label = Two');
  ok('data.json: floors.1.label = "Two"');
  ok('data.json: floors.1.n = [1,2]');
  ok('data.json: on = true');
  bad('data.json: on = "true"', 'file says true');
  bad('data.json: floors.5.label = x', 'floors.5.label not found');
  bad('data.json: floors.x = 1', 'floors.x not found');
  bad('gone.ts: X = 1', 'file not found');
  assert.equal(parseFact('no colon here'), null);
  assert.equal(parseFact('src/a.ts: whatever'), null);
  assert.deepEqual(factLines('x\n```facts\na: B = 1\n\n# note\n```\n```\nnot: A = 1\n```\n<!-- history -->\n```facts\nold: C = 1\n```\n<!-- /history -->'), ['a: B = 1']);
  p.cleanup();
});

test('facts in check: failing fact on a built page is an error; planned unchecked; retired page warns while its fact holds', () => {
  const p = cleanProject(({ page, dir }) => {
    fs.writeFileSync(path.join(dir, 'k.ts'), 'export const NOTES = "missed-you";\n');
    const facts = (...l) => `Body.\n\n\`\`\`facts\n${l.join('\n')}\n\`\`\``;
    page('live1', { status: 'live' }, facts('k.ts: NOTES = missed-you', 'k.ts: NOTES = real-replies', 'nope.ts: has "x"', 'not a fact'));
    page('plan', { status: 'planned' }, facts('k.ts: NOTES = anything', 'garbage'));
    page('old', { status: 'dropped' }, facts('k.ts: NOTES = missed-you', 'k.ts: NOTES = other', 'nope.ts: has "x"'));
  });
  const r = p.run('check');
  assert.equal(r.code, 1);
  assert.deepEqual(lines(r.out), [
    'ERROR live1.md: fact fails: k.ts: NOTES = real-replies (file says "missed-you")',
    'ERROR live1.md: fact fails: nope.ts: has "x" (file not found)',
    'ERROR live1.md: malformed fact line: not a fact',
    'WARN old.md: retired page\'s fact still holds: k.ts: NOTES = missed-you',
  ]);
  const j = JSON.parse(p.run('index', '--json').out);
  assert.deepEqual(j.find((x) => x.id === 'live1').facts.slice(0, 2), [
    { line: 'k.ts: NOTES = missed-you', ok: true, actual: '"missed-you"' },
    { line: 'k.ts: NOTES = real-replies', ok: false, actual: '"missed-you"' },
  ]);
  assert.ok(!('facts' in j.find((x) => x.id === 'plan')));
  assert.match(p.run('pack', 'live1').out, /```facts\nk\.ts: NOTES = missed-you\n/, 'facts render as they are');
  p.cleanup();
});

test('switches: on/off/status values against the page status; missing name; config and file errors', () => {
  const p = cleanProject(({ page, write, dir }) => {
    write('specdoc.json', '{ "switches": "gen/switches.json" }');
    fs.mkdirSync(path.join(dir, 'gen'));
    fs.writeFileSync(path.join(dir, 'gen', 'switches.json'), JSON.stringify({ A: true, B: 'off', C: false, D: 'on-preview', E: 'live', F: 42 }));
    page('a', { switch: 'A' }); page('b', { status: 'live', switch: 'B' }); page('c', { status: 'built', switch: 'C' });
    page('d', { switch: 'D' }); page('e', { status: 'live', switch: 'E' }); page('f', { switch: 'F' }); page('g', { switch: 'G' });
  });
  assert.deepEqual(lines(p.run('check').out), [
    'WARN a.md: switch A is on but the page says built',
    'WARN b.md: page says live but switch B is off',
    'WARN d.md: switch D says on-preview but the page says built',
    'WARN f.md: switch F has value 42, which is not on, off or a status',
    'WARN g.md: switch G is not in gen/switches.json',
  ]);
  const j = JSON.parse(p.run('index', '--json').out);
  assert.deepEqual([j.find((x) => x.id === 'a').switch, j.find((x) => x.id === 'a').switchValue, j.find((x) => x.id === 'g').switchValue], ['A', true, null]);
  fs.writeFileSync(path.join(p.dir, 'gen', 'switches.json'), '[1]');
  assert.match(p.run('check').out, /^ERROR a\.md: switch A: switches file gen\/switches\.json is not a JSON object$/m);
  fs.writeFileSync(path.join(p.dir, 'gen', 'switches.json'), '{ nope');
  assert.match(p.run('check').out, /^ERROR a\.md: switch A: switches file gen\/switches\.json is not valid JSON$/m);
  fs.rmSync(path.join(p.dir, 'gen'), { recursive: true });
  assert.match(p.run('check').out, /^ERROR a\.md: switch A: switches file gen\/switches\.json not found$/m);
  p.write('specdoc.json', '{}');
  const r = p.run('check');
  assert.equal(r.code, 1);
  assert.match(r.out, /^ERROR a\.md: switch A: no "switches" file set in specdoc\.json$/m);
  p.cleanup();
});

test('specdoc.json: unknown keys warn, bad values are usage errors', () => {
  const p = cleanProject(({ page, write }) => { write('specdoc.json', '{ "maxWords": 50, "colour": "red" }'); page('a'); });
  assert.deepEqual(lines(p.run('check').out), ['WARN specdoc.json: unknown key "colour"']);
  for (const bad of ['{ "orderKey": 3 }', '{ "switches": "" }', '{ "coverage": { "src": "src" } }', '{ "coverage": { "src": ["s"], "ignore": "x" } }', '{ "rules": "CLAUDE.md" }', '[]']) {
    p.write('specdoc.json', bad);
    assert.equal(p.run('check').code, 2, bad);
  }
  p.cleanup();
});

test('coverage: directory claim, ignore glob, retired-only files, totals; exit 2 without config', () => {
  const p = project();
  p.page('a');
  assert.equal(p.run('coverage').code, 2);
  for (const f of ['src/game/a.ts', 'src/game/b.ts', 'src/ui/c.ts', 'src/ui/c.test.ts', 'src/old/x.ts', 'src/old/y.ts', 'src/.hidden/z.ts', 'src/node_modules/m.js', 'scripts/s.ts']) put(p, f, f);
  p.write('specdoc.json', JSON.stringify({ coverage: { src: ['src', 'scripts'], ignore: ['**/*.test.ts'] } }));
  p.page('game', { code: '[src/game/]' });
  p.page('ui', { status: 'planned', code: '[src/ui/c.ts]' });
  p.page('olda', { status: 'dropped', code: '[src/old, src/game/a.ts]' });
  p.page('oldb', { status: 'superseded', superseded_by: 'game', code: '[src/old/y.ts]' });
  const r = p.run('coverage');
  assert.equal(r.code, 0);
  assert.equal(r.out, [
    'Unclaimed (1):', '  scripts/ (1)', '    scripts/s.ts',
    'Claimed only by retired pages (2):', '  src/old/ (2)', '    src/old/x.ts  [olda]', '    src/old/y.ts  [olda, oldb]',
    '6 files, 3 claimed, 1 unclaimed, 2 claimed only by retired pages', '',
  ].join('\n'));
  const { ranked, ...j } = JSON.parse(p.run('coverage', '--json').out);
  assert.deepEqual(ranked.map((x) => [x.file, x.importers, x.changing]), [['scripts/s.ts', 0, false]]);
  assert.deepEqual(j, { files: 6, claimed: ['src/game/a.ts', 'src/game/b.ts', 'src/ui/c.ts'], unclaimed: ['scripts/s.ts'],
    retiredOnly: [{ file: 'src/old/x.ts', pages: ['olda'] }, { file: 'src/old/y.ts', pages: ['olda', 'oldb'] }] });
  assert.ok(globRe('src/*.ts').test('src/a.ts') && !globRe('src/*.ts').test('src/x/a.ts'));
  assert.ok(globRe('**/gen/**').test('gen/a.ts') && globRe('**/gen/**').test('src/gen/x/a.ts') && globRe('a?.ts').test('ab.ts'));
  p.cleanup();
});

test('coverage: a src entry may be a file (a tool at the root); a missing one is a usage error', () => {
  const p = project();
  for (const f of ['tool.mjs', 'lib/a.mjs', 'lib/a.test.mjs', 'other.mjs']) put(p, f, f);
  p.write('specdoc.json', JSON.stringify({ coverage: { src: ['tool.mjs', 'lib'], ignore: ['**/*.test.mjs'] } }));
  p.page('tool', { code: '[tool.mjs]' });
  const { ranked, ...j } = JSON.parse(p.run('coverage', '--json').out);
  assert.deepEqual(j, { files: 2, claimed: ['tool.mjs'], unclaimed: ['lib/a.mjs'], retiredOnly: [] });
  assert.deepEqual(ranked.map((r) => r.file), ['lib/a.mjs'], 'ranked: the unclaimed code files (coverage-ranking)');
  p.write('specdoc.json', JSON.stringify({ coverage: { src: ['gone.mjs'] } }));
  const r = p.run('coverage');
  assert.equal(r.code, 2);
  assert.match(r.err, /coverage src "gone.mjs" not found/);
  p.cleanup();
});

test('code is literal: [[id]] and TODO inside inline code or a fence are not references or markers (a page can show the syntax)', () => {
  assert.deepEqual(bodyRefs('see [[b]]; write `[[id]]` or ``[[x]]``\n```\n[[c]]\n```\n[[d]]'), ['b', 'd']);
  const p = cleanProject(({ page }) => {
    page('b');
    page('a', {}, 'Links are written `[[id]]`; a `TODO` in code is fine; history goes after `<!-- history -->`. See [[b]].\n\n```\n[[nope]] TBD\n```\n<!-- history -->\nOld notes.\n<!-- /history -->');
  });
  const r = p.run('check');
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /names no page|leftover markers/);
  const pack = p.run('pack', 'a').out;
  assert.match(pack, /`\[\[id\]\]`/, 'inline code kept as written');
  assert.match(pack, /\[\[nope\]\] TBD/, 'fenced code kept as written');
  assert.match(pack, /See \*\*Title b\*\*/);
  assert.doesNotMatch(pack, /Old .*notes/, 'a real history block is still left out');
  assert.match(stripHistory('a `<!-- history -->` b\n<!-- history -->\nx\n<!-- /history -->\nc'), /^a `<!-- history -->` b\n\nc$/);
  p.cleanup();
});

test('directory stamps: a code: folder stamps, and changes when a file under it changes', () => {
  const p = cleanProject(({ page, dir }) => {
    fs.mkdirSync(path.join(dir, 'src', 'kit', 'deep'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'kit', 'a.ts'), 'a\n');
    fs.writeFileSync(path.join(dir, 'src', 'kit', 'deep', 'b.ts'), 'b\n');
    page('a', { code: '[src/kit/]' });
  });
  assert.equal(p.run('stamp', 'a').code, 0);
  const s = pathStamp(path.join(p.dir, 'src', 'kit'));
  assert.match(s, /^[0-9a-f]{8}$/);
  assert.match(p.read('a.md'), new RegExp(`code: \\[src/kit/@${s}\\]`));
  assert.match(p.run('check').out, /0 errors, 0 warnings/);
  fs.writeFileSync(path.join(p.dir, 'src', 'kit', 'deep', 'b.ts'), 'b\r\n'); // CRLF only: same stamp
  assert.equal(pathStamp(path.join(p.dir, 'src', 'kit')), s);
  fs.writeFileSync(path.join(p.dir, 'src', 'kit', 'deep', 'b.ts'), 'changed\n');
  assert.match(p.run('check').out, /^WARN a\.md: src\/kit\/ changed since stamped$/m);
  fs.writeFileSync(path.join(p.dir, 'src', 'kit', 'deep', 'b.ts'), 'b\n');
  fs.writeFileSync(path.join(p.dir, 'src', 'kit', 'new.ts'), '');
  assert.notEqual(pathStamp(path.join(p.dir, 'src', 'kit')), s, 'a new file changes the folder stamp');
  p.cleanup();
});

test('siblings: paths outside the project root warn when missing, stamp leaves them, facts and links read them', () => {
  const p = project();
  const sib = path.join(p.dir, 'sib');
  fs.mkdirSync(path.join(sib, '.git'), { recursive: true });
  fs.mkdirSync(path.join(sib, 'docs', 'pages'), { recursive: true });
  put(p, 'DESIGN.md', 'const MODE = "loop";\n');
  const page = (text) => fs.writeFileSync(path.join(sib, 'docs', 'pages', 'a.md'), text);
  const run = (...args) => p.run(...args, '--root', 'sib/docs/pages');
  page('---\nid: a\ntitle: A\nstatus: built\nsummary: s\nlinks: [../DESIGN.md, ../gone/x.md]\ncode: [../DESIGN.md, ../gone.ts]\n---\n```facts\n../DESIGN.md: MODE = loop\n../gone.ts: X = 1\n```\n');
  assert.equal(run('index').code, 0);
  const r = run('check');
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(lines(r.out), ['WARN a.md: sibling not found: ../gone/x.md', 'WARN a.md: sibling not found: ../gone.ts',
    'WARN a.md: no stamps (run: specdoc stamp a)', 'WARN a.md: sibling not found: ../gone.ts']);
  const st = run('stamp', 'a');
  assert.equal(st.code, 0, st.out);
  assert.match(st.out, /^a\.md: \.\.\/gone\.ts \(sibling not found, left as is\)$/m);
  const text = fs.readFileSync(path.join(sib, 'docs', 'pages', 'a.md'), 'utf8');
  assert.match(text, /^links: \[\.\.\/DESIGN\.md@[0-9a-f]{8}, \.\.\/gone\/x\.md\]$/m);
  assert.match(text, /^code: \[\.\.\/DESIGN\.md@[0-9a-f]{8}, \.\.\/gone\.ts\]$/m);
  page('---\nid: a\ntitle: A\nstatus: built\nsummary: s\nlinks: [docs/nope.md]\n---\n');
  assert.match(run('check').out, /^ERROR a\.md: links entry "docs\/nope\.md" names no file$/m, 'a missing file inside the root is still an error');
  p.cleanup();
});

test('packs are never docs: first-line marker; the loader skips saved packs and check warns', () => {
  const p = packProject();
  const out = p.run('pack', 'b').out;
  assert.equal(out.split('\n')[0], `<!-- specdoc pack: generated ${new Date().toISOString().slice(0, 10)}, do not edit; regenerate with specdoc pack -->`);
  assert.equal(p.run('pack', 'b', '-o', 'docs/pages/sub/saved.md').code, 0);
  const r = p.run('check');
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(lines(r.out).filter((l) => l.includes('saved')), ['WARN sub/saved.md: pack output saved inside the pages root']);
  assert.match(r.out, /^7 pages,/m);
  p.run('index');
  assert.ok(!p.read('INDEX.md').includes('saved'));
  p.cleanup();
});

test('pack --data: whole file and a JSON subpath, before the Questions; brief data; missing is a usage error', () => {
  const p = packProject();
  put(p, 'data/floors.json', JSON.stringify({ floors: [{ n: 1 }, { n: 2, boss: 'Ditto' }] }));
  put(p, 'data/notes.md', 'Has ```` fences ```` inside.\n');
  const out = p.run('pack', 'd', '--data', 'data/floors.json#floors.1', '--data', 'data/notes.md').out;
  assert.match(out, /## Data\n\n### data\/floors\.json#floors\.1\n\n```json\n\{\n {2}"n": 2,\n {2}"boss": "Ditto"\n\}\n```\n\n### data\/notes\.md\n\n`````md\nHas ```` fences ```` inside\.\n`````\n$/);
  const r = p.run('pack', 'd', '--data', 'data/floors.json');
  assert.match(r.err, /\(data\) \d+/);
  p.write('briefs/r.md', '---\ntitle: R\nids: [d]\ndata: [data/floors.json#floors.0.n]\n---\n## Asking\nA.\n## Questions\nQ?\n');
  assert.match(p.run('pack', '--brief', 'r').out, /## Data\n\n### data\/floors\.json#floors\.0\.n\n\n```json\n1\n```\n\n## Questions\n\nQ\?\n$/);
  for (const bad of ['data/none.json', 'data/floors.json#floors.9', 'data/notes.md#x']) assert.equal(p.run('pack', 'd', '--data', bad).code, 2, bad);
  p.cleanup();
});

test('pack --mermaid: one flowchart of the pack pages only, with link, replaces and term edges', () => {
  const p = cleanProject(({ page }) => {
    page('a', { title: 'Alpha "A"', links: '[b]', teaches: '[dash]', replaces: '[old]' }, 'See [[c]].');
    page('b', { title: 'Bravo', uses: '[Dash]' });
    page('c', { title: 'Charlie', uses: '[dash]', status: 'planned' });
    page('old', { title: 'Old', status: 'superseded', superseded_by: 'a' });
    page('far', { title: 'Far', links: '[a]', uses: '[dash]' });
  });
  const out = p.run('pack', 'a', 'old', '--mermaid').out;
  const map = out.split('## Map\n\n')[1];
  assert.equal(map, [
    '```mermaid', 'flowchart LR',
    '  n0["Alpha #quot;A#quot; (built)"]', '  n1["Old (superseded)"]', '  n2["Bravo (built)"]', '  n3["Charlie (planned)"]',
    '  n0 -.->|replaces| n1', '  n0 --> n2', '  n0 --> n3', '  n0 -->|"dash"| n2', '  n0 -->|"dash"| n3', '```', '',
  ].join('\n'));
  assert.ok(!out.includes('Far'));
  p.cleanup();
});

test('pack --since: new, removed, status, edited and renamed pages against a ref or date; changed pages become the pack', { skip: !HAS_GIT && 'git not found' }, () => {
  const p = cleanProject(({ page }) => {
    page('keep', { title: 'Keep' }); page('edit', { title: 'Edit' }, 'Old body.'); page('grow', { title: 'Grow', status: 'planned' });
    page('gone', { title: 'Gone' }); page('ren', { title: 'Ren' });
  });
  fs.rmSync(path.join(p.dir, '.git'), { recursive: true, force: true });
  const git = (...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: p.dir, encoding: 'utf8',
    env: { ...process.env, GIT_COMMITTER_DATE: '2026-01-01T12:00:00Z' } });
  git('init', '-q');
  git('add', '-A');
  assert.equal(git('commit', '-q', '-m', 'v1', '--date', '2026-01-01T12:00:00Z').status, 0);
  git('tag', 'v1');
  p.page('edit', { title: 'Edit' }, 'New body.');
  p.page('grow', { title: 'Grow', status: 'built' });
  fs.rmSync(path.join(p.pages, 'gone.md'));
  p.page('fresh', { title: 'Fresh' });
  p.write('ren.md', '---\nid: renamed\ntitle: Ren\nstatus: built\nsummary: s\n---\n');
  p.write('briefs/b.md', '---\ntitle: B\nids: [keep]\n---\n## Asking\nLook.\n## Questions\nQ?\n');
  const out = p.run('pack', '--since', 'v1').out;
  const sha = git('rev-parse', '--short', 'v1').stdout.trim();
  assert.match(out, new RegExp(`## What changed since v1 \\(${sha}, 2026-01-01\\)\\n\\n\\| Page \\| Change \\|\\n\\|---\\|---\\|\\n` +
    '\\| Edit \\| edited \\|\\n\\| Fresh \\| new \\|\\n\\| Grow \\| status planned -> built \\|\\n\\| Ren \\| renamed id ren -> renamed, edited \\|\\n\\| Gone \\| removed \\|\\n'));
  assert.deepEqual(fullTitles(out).slice(1), ['Edit (built)', 'Fresh (built)', 'Grow (built)', 'Ren (built)']);
  assert.match(p.run('pack', '--since', '2026-01-02').out, /## What changed since 2026-01-02 \(/);
  const brief = p.run('pack', '--brief', 'b', '--since', 'v1').out;
  assert.match(brief, /## Asking\n\nLook\.\n\n## What changed since v1/);
  assert.deepEqual(fullTitles(brief).slice(1), ['Keep (built)'], 'a brief keeps its own pages');
  assert.equal(p.run('pack', '--since', '2025-01-01').code, 2, 'no commit before that date');
  assert.equal(p.run('pack', '--since', 'no-such-ref').code, 2);
  p.cleanup();
});

test('facts: commented-out lines never win "first assignment"', () => {
  const src = [
    '// FLARE_FLOOR = 3', '/* FLARE_FLOOR = 5', ' * FLARE_FLOOR = 6 */', '# FLARE_FLOOR: 7', '<!-- FLARE_FLOOR = 8 -->',
    '   // indented FLARE_FLOOR = 9', 'const FLARE_FLOOR = 4; // was 3',
  ].join('\n');
  assert.equal(assignedValue(src, 'FLARE_FLOOR'), '4');
  assert.equal(assignedValue('// X = 1\n', 'X'), null);
});

test('switches: a list is live when every entry holds; !NAME holds when NAME is off; JSON gives the combined value', () => {
  const p = cleanProject(({ page, write, dir }) => {
    write('specdoc.json', '{ "switches": "sw.json" }');
    fs.writeFileSync(path.join(dir, 'sw.json'), JSON.stringify({ LOOPS: true, TWO: true, RANGER: 'on', THREE: false, PREV: 'on-preview' }));
    page('loop', { switch: '[LOOPS, !TWO]' });
    page('looplive', { status: 'live', switch: '[LOOPS, !TWO]' });
    page('ranger', { switch: '[RANGER, !THREE]' });
    page('prev', { status: 'live', switch: '[LOOPS, PREV]' });
    page('miss', { status: 'live', switch: '[LOOPS, !GONE]' });
  });
  assert.deepEqual(lines(p.run('check').out), [
    'WARN looplive.md: page says live but switch [LOOPS, !TWO] is off',
    'WARN miss.md: switch GONE is not in sw.json',
    'WARN prev.md: page says live but switch [LOOPS, PREV] is off',
    'WARN ranger.md: switch [RANGER, !THREE] is on but the page says built',
  ]);
  const j = Object.fromEntries(JSON.parse(p.run('index', '--json').out).map((x) => [x.id, x]));
  assert.deepEqual(j.loop.switch, ['LOOPS', '!TWO']);
  assert.deepEqual([j.loop.switchValue, j.ranger.switchValue, j.miss.switchValue], [false, true, null]);
  p.cleanup();
});

test('about: resolves, stamps, packs and maps like links, but is exempt from the status rules', () => {
  const p = cleanProject(({ page }) => {
    page('gap', { title: 'Gap', status: 'live', about: '[fix, old]' }, 'Known gap; [[fix]] will close it. Retired [[old]].');
    page('fix', { title: 'Fix', status: 'planned' });
    page('old', { title: 'Old', status: 'dropped' });
    page('plain', { status: 'live' }, 'See [[fix]].');
    page('bad', { status: 'planned', about: '[ghost]' });
  });
  const r = p.run('check');
  assert.deepEqual(lines(r.out), ['ERROR bad.md: about entry "ghost" names no page', 'WARN plain.md: live page links to planned page "fix" (use about: for a reference)']);
  assert.equal(p.run('stamp', 'gap').code, 0);
  assert.match(p.read('gap.md'), /^about: \[fix@[0-9a-f]{8}, old@[0-9a-f]{8}\]$/m);
  p.write('fix.md', p.read('fix.md').replace('Summary of fix.', 'New plan.'));
  assert.match(p.run('check').out, /^WARN gap\.md: fix changed since stamped$/m);
  const out = p.run('pack', 'gap', '--mermaid').out;
  assert.deepEqual(tableTitles(out), ['Fix']);
  assert.match(out, /Left out \(linked, but dropped or superseded\): Old \(dropped\)\./);
  assert.match(out, /\n {2}n0 -\.->\|about\| n1\n```/);
  assert.ok(!/n0 --> n1/.test(out), 'no second, solid edge for the same pair');
  assert.deepEqual(JSON.parse(p.run('index', '--json').out).find((x) => x.id === 'gap').about, ['fix', 'old']);
  p.cleanup();
});

test('pack --since without git is a usage error', () => {
  const p = packProject();
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoc-nogit-'));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== 'path'));
  env.PATH = empty;
  const r = p.run({ env }, 'pack', 'a', '--since', 'HEAD');
  assert.equal(r.code, 2);
  assert.match(r.err, /--since needs git/);
  fs.rmSync(empty, { recursive: true, force: true });
  p.cleanup();
});

// ---------- v4: rules and init ----------

const RULES_FOR = (p) => rulesText('docs/pages', `node ${path.relative(p.dir, TOOL).split(path.sep).join('/')}`);
const BLOCK_FOR = (p, eol = '\n') => ['<!-- specdoc:rules -->', RULES_FOR(p), '<!-- /specdoc:rules -->'].join('\n').replace(/\n/g, eol);

test('init on an empty project creates the root, specdoc.json (src guessed) and INDEX.md; a second run changes nothing', () => {
  const p = project();
  fs.rmSync(p.pages, { recursive: true });
  for (const d of ['src', 'app']) fs.mkdirSync(path.join(p.dir, d));
  fs.writeFileSync(path.join(p.dir, 'lib'), 'a file, not a folder');
  const r = p.run('init');
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, 'created docs/pages\ncreated docs/pages/specdoc.json\nguessed coverage.src: src, app (edit specdoc.json if that is wrong)\ncreated docs/pages/INDEX.md\ncreated .gitignore: .specdoctor/\n');
  assert.equal(fs.readFileSync(path.join(p.dir, '.gitignore'), 'utf8'), '.specdoctor/\n', 'local state (map, trail, comments) is never committed');
  assert.deepEqual(JSON.parse(p.read('specdoc.json')), { coverage: { src: ['src', 'app'], ignore: [] } });
  assert.match(p.run('check').out, /^0 pages, 0 errors, 0 warnings$/m);
  assert.equal(p.run('coverage').code, 0);
  const before = [p.read('specdoc.json'), p.read('INDEX.md')];
  assert.equal(p.run('init').out, 'left alone docs/pages\nleft alone docs/pages/specdoc.json\nleft alone docs/pages/INDEX.md\nleft alone .gitignore (already ignores .specdoctor/)\n');
  assert.deepEqual([p.read('specdoc.json'), p.read('INDEX.md')], before);
  const bare = project();
  fs.rmSync(bare.pages, { recursive: true });
  bare.run('init');
  assert.deepEqual(JSON.parse(bare.read('specdoc.json')), { coverage: { src: [], ignore: [] } }, 'no code and no src/lib/app: an empty src list');
  assert.match(bare.run('coverage').out, /^0 files, 0 claimed, 0 unclaimed, 0 claimed only by retired pages$/m);
  bare.cleanup();
  p.cleanup();
});

test('init --rules: appends to a CRLF file keeping CRLF, re-run is a no-op, replaces between markers, creates a missing file', () => {
  const p = project();
  p.page('a');
  p.run('index');
  put(p, 'CLAUDE.md', '# Project\r\nRule one.\r\n\r\n\r\n');
  put(p, '.gitignore', 'node_modules/\r\n.env');
  const r = p.run('init', '--rules', 'CLAUDE.md');
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, 'left alone docs/pages\ncreated docs/pages/specdoc.json\nno code found to guess coverage.src from: name its folders in specdoc.json\nleft alone docs/pages/INDEX.md\nappended rules block to CLAUDE.md\nappended to .gitignore: .specdoctor/\n');
  assert.equal(fs.readFileSync(path.join(p.dir, '.gitignore'), 'utf8'), 'node_modules/\r\n.env\r\n.specdoctor/\r\n', 'CRLF kept');
  const claude = () => fs.readFileSync(path.join(p.dir, 'CLAUDE.md'), 'utf8');
  assert.equal(claude(), `# Project\r\nRule one.\r\n\r\n${BLOCK_FOR(p, '\r\n')}\r\n`);
  assert.deepEqual(JSON.parse(p.read('specdoc.json')).rules, ['CLAUDE.md']);
  assert.match(p.run('check').out, /0 errors, 0 warnings/);
  const once = claude();
  assert.match(p.run('init', '--rules', 'CLAUDE.md').out, /^left alone docs\/pages\/specdoc\.json\n[\s\S]*^rules block up to date in CLAUDE\.md$/m);
  assert.equal(claude(), once);
  // edited inside the markers: check warns, init --rules puts the current text back and keeps everything around it
  put(p, 'CLAUDE.md', once.replace('Keep pages small', 'Keep pages tiny') + 'After the block.\r\n');
  const stale = p.run('check');
  assert.equal(stale.code, 0);
  assert.deepEqual(lines(stale.out), ['WARN specdoc.json: rules block in CLAUDE.md is out of date (run: specdoc init --rules CLAUDE.md)']);
  assert.match(p.run('init', '--rules', 'CLAUDE.md').out, /^updated rules block in CLAUDE\.md$/m);
  assert.equal(claude(), once + 'After the block.\r\n');
  assert.match(p.run('check').out, /0 errors, 0 warnings/);
  // a missing file is created (LF); specdoc.json gains it; markers removed later is a warning
  assert.match(p.run('init', '--rules', 'docs/RULES.md').out, /^updated \(rules\) docs\/pages\/specdoc\.json\n[\s\S]*^created \(rules block\) docs\/RULES\.md$/m);
  assert.equal(fs.readFileSync(path.join(p.dir, 'docs', 'RULES.md'), 'utf8'), BLOCK_FOR(p) + '\n');
  assert.deepEqual(JSON.parse(p.read('specdoc.json')).rules, ['CLAUDE.md', 'docs/RULES.md']);
  put(p, 'docs/RULES.md', 'no block\n');
  assert.deepEqual(lines(p.run('check').out), ['WARN specdoc.json: no rules block in docs/RULES.md (run: specdoc init --rules docs/RULES.md)']);
  p.cleanup();
});

test('rules prints the block with <root> and <tool> filled in from the project root', () => {
  const p = project();
  const r = p.run('rules');
  assert.equal(r.code, 0);
  assert.equal(r.out, RULES_FOR(p) + '\n');
  assert.ok(!/<root>|<tool>/.test(r.out));
  assert.match(r.out, /^Design lives in `docs\/pages\/` as small pages/m);
  assert.match(r.out, /^1\. \*\*Page before code\.\*\* .*\(INDEX\.md or `specdoc list --json`\)/m); // v5: the command is named once
  assert.match(r.out, /^Tool: `node \S+specdoc\.mjs` \(below: `specdoc`\)\.$/m);
  assert.equal(r.out.split('specdoc.mjs`').length, 2, 'the tool path appears once');
  assert.match(r.out, /`path#symbol`, not the whole file/);
  p.cleanup();
});

test('README carries the current rules text with the default paths', { skip: !fs.existsSync(path.join(path.dirname(TOOL), 'README.md')) && 'README.md not copied' }, () => {
  const readme = fs.readFileSync(path.join(path.dirname(TOOL), 'README.md'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(readme.includes(rulesText('docs/pages', 'node tools/specdoc/specdoc.mjs')), 'README rules block is out of date: paste `rules` output');
});

// specdoctor keeps its own design pages (dogfooding): they must check clean. Skipped in a vendored copy, which has no pages.
const OWN_PAGES = path.join(path.dirname(TOOL), 'docs', 'pages', 'specdoc.json');
test('specdoctor\'s own pages check clean', { skip: !fs.existsSync(OWN_PAGES) && 'no docs/pages next to the tool' }, () => {
  const r = spawnSync(process.execPath, [TOOL, 'check'], { cwd: path.dirname(TOOL), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

// ---------- v5 ----------

const TS = [
  'import x from "y";',
  '// function checkPR is documented below',
  'export const LIMIT = 3;',
  'export async function checkPR(a: number, b = "}") {',
  '  const s = `${a} { not a brace`; // } nor this',
  '  /* { */',
  '  return a > b;',
  '}',
  '',
  'class Store {',
  '  private items: string[] = [];',
  '  add(item: string): void {',
  '    this.items.push(item);',
  '  }',
  '  get size() {',
  '    return this.items.length;',
  '  }',
  '}',
  'export const handler = (a) =>',
  '  a + 1;',
  'export type Mode =',
  '  | "on"',
  '  | "off";',
].join('\n');

test('anchors: extents for a TS function, a const one-liner, a class method, a Python def, JSON, Markdown, a line range', () => {
  const ext = (text, file, a) => { const x = anchorExtent(text, file, a); return x && [x.start, x.end]; };
  assert.deepEqual(ext(TS, 'a.ts', 'checkPR'), [4, 8], 'braces in strings, templates and comments are skipped; the comment line 2 is not a declaration');
  assert.deepEqual(ext(TS, 'a.ts', 'LIMIT'), [2, 3], 'v5.1: the comment line right above belongs to it');
  assert.deepEqual(ext(TS, 'a.ts', 'Store'), [10, 18]);
  assert.deepEqual(ext(TS, 'a.ts', 'add'), [12, 14], 'a class member when no top-level declaration exists');
  assert.deepEqual(ext(TS, 'a.ts', 'size'), [15, 17]);
  assert.deepEqual(ext(TS, 'a.ts', 'items'), [11, 11]);
  assert.deepEqual(ext(TS, 'a.ts', 'handler'), [19, 20], 'a line ending in => continues');
  assert.deepEqual(ext(TS, 'a.ts', 'Mode'), [21, 23], 'a line starting with | continues');
  assert.equal(ext(TS, 'a.ts', 'nothing'), null);
  assert.equal(anchorExtent(TS, 'a.ts', 'LIMIT').text, '// function checkPR is documented below\nexport const LIMIT = 3;');
  const py = ['import os', '', 'def load(path,', '         mode="r"):', '    if path:', '        return 1', '', '    return 2', '', 'def other():', '    pass', ''].join('\n');
  assert.deepEqual(ext(py, 'm.py', 'load'), [3, 8]);
  assert.deepEqual(ext(py, 'm.py', 'other'), [10, 11]);
  const json = '{\n  "a": { "b": [1, 2] },\n  "list": [\n    { "id": "x", "n": 1 },\n    { "id": "dips", "n": 2 }\n  ]\n}\n';
  assert.deepEqual(anchorExtent(json, 'd.json', 'a.b'), { start: 2, end: 2, text: '[1, 2]' });
  assert.deepEqual(anchorExtent(json, 'd.json', 'list[id=dips]'), { start: 5, end: 5, text: '{ "id": "dips", "n": 2 }' });
  assert.deepEqual(ext(json, 'd.json', 'list'), [3, 6]);
  assert.equal(anchorExtent(json, 'd.json', 'a.c'), null);
  const md = ['# Title', 'intro', '## Setup', 'one', '```', '# not a heading', '```', '### Detail', 'two', '', '## Next', 'three'].join('\n');
  assert.deepEqual(ext(md, 'R.md', 'setup'), [3, 9], 'case-insensitive; deeper headings and fences stay inside');
  assert.deepEqual(ext(md, 'R.md', 'Next'), [11, 12]);
  assert.deepEqual(ext(md, 'R.md', 'title'), [1, 12]);
  assert.deepEqual(ext(TS, 'a.ts', 'L2-L3'), [2, 3]);
  assert.deepEqual(ext(TS, 'a.ts', 'L5'), [5, 5]);
  assert.equal(ext(TS, 'a.ts', 'L90-L99'), null);
});

test('anchor stamps: an edit elsewhere leaves the stamp, an edit inside changes it; coverage counts anchor claims', () => {
  const p = cleanProject((q) => {
    put(q, 'src/a.ts', TS);
    put(q, 'src/b.ts', 'x');
    put(q, 'src/c.ts', 'y');
    q.write('specdoc.json', JSON.stringify({ coverage: { src: ['src'] } }));
    q.page('pr', { code: '[src/a.ts#checkPR, src/b.ts]' });
  });
  assert.equal(p.run('stamp', 'pr').code, 0);
  assert.match(p.read('pr.md'), /^code: \[src\/a\.ts#checkPR@[0-9a-f]{8}, src\/b\.ts@[0-9a-f]{8}\]$/m);
  assert.match(p.run('check').out, /0 errors, 0 warnings/);
  put(p, 'src/a.ts', TS.replace('LIMIT = 3', 'LIMIT = 4').replace('this.items.push', 'this.items.unshift'));
  assert.match(p.run('check').out, /0 errors, 0 warnings/, 'an edit outside the anchor');
  put(p, 'src/a.ts', TS.replace('return a > b;', 'return a >= b;'));
  assert.match(p.run('check').out, /^WARN pr\.md: src\/a\.ts#checkPR changed since stamped$/m);
  const cov = p.run('coverage');
  assert.match(cov.out, /^Claimed only through anchors \(1\):\n {2}src\/ \(1\)\n {4}src\/a\.ts {2}\[#checkPR\]$/m);
  assert.match(cov.out, /3 files, 2 claimed, 1 unclaimed, 0 claimed only by retired pages, 1 only through anchors$/m);
  assert.deepEqual(JSON.parse(p.run('coverage', '--json').out).anchorsOnly, [{ file: 'src/a.ts', anchors: ['checkPR'] }]);
  p.cleanup();
});

test('facts v5: scoped, absent/present, folders, code-has, NAME absent, JSON length/select/absent, escapes, typed constants', () => {
  const p = project();
  put(p, 'src/a.ts', TS);
  put(p, 'src/types.ts', [
    "export const BANDS: Record<Exclude<Level, 'off'>, number> = { low: 1 };",
    'const MAP: Map<string, number> = new Map();',
    'let FN: (a: number) => number = double;',
    'const URL_NOTE: string = "a=b";',
    '// LOW_TRUST_RPE was removed',
    'const say = "she said \\"hi\\" \\\\ ok";',
  ].join('\n'));
  put(p, 'src/deep/x.ts', 'const a = 1;\n// acwr was here\nconst ratio = acwrRatio();\n');
  put(p, 'src/deep/y.ts', 'export const b = 2;\n');
  put(p, 'src/deep/node_modules/m.js', 'acwr\n');
  put(p, 'src/deep/.cache/z.ts', 'acwr\n');
  fs.writeFileSync(path.join(p.dir, 'src', 'deep', 'bin.dat'), Buffer.from([0, 97, 99, 119, 114, 0]));
  put(p, 'cfg.yml', '# mode: old\nmode: new # was old\n');
  put(p, 'data.json', JSON.stringify({ exercises: [{ id: 'squat', kg: 100 }, { id: 'dips', holdLimitKg: 30 }, { id: 3, kg: 5 }], meta: { a: 1, b: 2 }, length: 9 }));
  const fact = (line) => { const f = parseFact(line); assert.ok(f, line); return evalFact(f, p.dir); };
  const ok = (line) => assert.equal(fact(line).ok, true, `${line}: ${JSON.stringify(fact(line))}`);
  const bad = (line, note) => { const r = fact(line); assert.equal(r.ok, false, line); if (note) assert.equal(r.note, note); };
  // scoped to an anchor
  ok('src/a.ts#checkPR: has "return a > b"');
  bad('src/a.ts#checkPR: has "LIMIT"', 'not found');
  bad('src/a.ts#Store: lacks "this.items.push"', 'found on line 13');
  ok('src/a.ts#Store: items = []');
  ok('data.json#exercises.1: holdLimitKg = 30');
  bad('src/a.ts#ghost: has "x"', 'anchor not found: src/a.ts#ghost');
  // absent / present (files, folders, anchors)
  ok('src/ai.ts: absent');
  bad('src/a.ts: absent', 'it exists');
  ok('src/deep/: present');
  ok('src/a.ts#checkPR: present');
  ok('src/a.ts#removedFn: absent');
  // folders
  ok('src/deep/: has "acwrRatio"');
  bad('src/deep/: lacks "acwr"', 'found in src/deep/x.ts line 2');
  bad('src/deep/: code-lacks "acwr"', 'found in src/deep/x.ts line 3');
  ok('src/deep: lacks "nothing like this"');
  bad('src/deep/: has "zzz"', 'not found in 2 files');
  bad('src/deep/: X = 1', 'a folder fact takes has, lacks, code-has, code-lacks, matches, no-match, present or absent');
  // code-has / code-lacks ignore comments
  ok('src/types.ts: has "LOW_TRUST_RPE"');
  ok('src/types.ts: code-lacks "LOW_TRUST_RPE"');
  ok('src/a.ts: code-lacks "is documented below"');
  ok('src/a.ts: code-lacks "nor this"');
  ok('src/a.ts: code-has "return a > b"');
  ok('cfg.yml: code-lacks "old"');
  // NAME absent
  ok('src/types.ts: LOW_TRUST_RPE absent');
  bad('src/a.ts: LIMIT absent', 'assigned on line 3: 3');
  ok('data.json: exercises.9 absent');
  bad('data.json: meta.a absent', 'meta.a is 1');
  // JSON length and select
  ok('data.json: exercises.length = 3');
  ok('data.json: meta.length = 2');
  ok('data.json: length = 9');
  ok('data.json: exercises[id=dips].holdLimitKg = 30');
  ok('data.json: exercises[id=3].kg = 5');
  ok('data.json: exercises[id="3"].kg = 5');
  bad('data.json: exercises[id=nope].kg = 5', 'exercises[id=nope].kg not found');
  assert.deepEqual(jsonAt({ a: [{ k: 'x', v: [1] }] }, 'a[k=x].v.length'), 1);
  // escapes
  assert.equal(parseFact('f: has "say \\"hi\\" \\\\ ok"').text, 'say "hi" \\ ok');
  ok('src/types.ts: has "she said \\\\\\"hi\\\\\\""');
  // typed constants with generics, quotes and arrows
  ok('src/types.ts: BANDS = { low: 1 }');
  ok('src/types.ts: MAP = new Map()');
  ok('src/types.ts: FN = double');
  ok('src/types.ts: URL_NOTE = a=b');
  assert.equal(assignedValue('url: http://x?a=b\n', 'url'), 'http://x?a=b');
  assert.equal(codeOnly('a // c\n/* x\n * y */ b\n"//" d\n', 'f.ts'), 'a \n\n b\n"//" d\n');
  p.cleanup();
});

test('check: every unresolved link reported, facts still evaluated; anchor errors by status; --planned info; quoted titles', () => {
  const p = cleanProject(({ page, dir }) => {
    fs.writeFileSync(path.join(dir, 'k.ts'), 'export const N = 1;\n');
    page('a', { title: '"Quoted: title"', summary: "'Quoted summary.'", links: '[ghost1, ghost2, k.ts#N, k.ts#gone]', code: '[k.ts#nope]' }, 'See [[ghost3]].\n```facts\nk.ts: N = 2\n```');
    page('plan', { status: 'planned', code: '[k.ts#later]' }, '```facts\nk.ts: N = 5\nk.ts: N = 1\ngarbage\n```');
  });
  const r = p.run('check');
  assert.equal(r.code, 1);
  assert.deepEqual(lines(r.out), [
    'ERROR a.md: links entry "ghost1" names no page',
    'ERROR a.md: links entry "ghost2" names no page',
    'ERROR a.md: anchor not found: k.ts#gone',
    'ERROR a.md: [[ghost3]] in the body names no page',
    'ERROR a.md: anchor not found: k.ts#nope',
    'ERROR a.md: fact fails: k.ts: N = 2 (file says 1)',
    'WARN a.md: no stamps (run: specdoc stamp a)',
    'WARN plan.md: anchor not found: k.ts#later',
  ]);
  assert.ok(!r.out.includes('INFO'));
  const pl = p.run('check', '--planned');
  assert.match(pl.out, /^INFO plan\.md: planned fact fails: k\.ts: N = 5 \(file says 1\)$/m);
  assert.match(pl.out, /^INFO plan\.md: planned fact fails: garbage \(malformed\)$/m);
  assert.match(pl.out, /^2 pages, 6 errors, 2 warnings, 2 info$/m);
  assert.equal(JSON.parse(p.run('check', '--planned', '--json').out).info.length, 2);
  assert.match(p.read('INDEX.md'), /\| \[a\]\(a\.md\) \| Quoted: title \| Quoted summary\. \|/);
  p.cleanup();
});

test('duplicates: same title or same code set within a status class warns once; across classes does not', () => {
  const p = cleanProject(({ page, dir }) => {
    for (const f of ['x.ts', 'y.ts']) fs.writeFileSync(path.join(dir, f), '');
    page('acwr', { title: 'ACWR bands', status: 'dropped' });
    page('acwr2', { title: 'acwr  bands!', status: 'superseded', superseded_by: 'b' });
    page('b', { title: 'ACWR bands' });
    page('c', { code: '[x.ts, y.ts]' });
    page('d', { code: '[./y.ts@00000000, x.ts]', status: 'planned' });
    page('e', { code: '[x.ts]' });
    page('f', { code: '[x.ts]' });
    page('g', { code: '[x.ts, y.ts]', type: 'decision' }); // a decision about c: same files, other type
    page('r1', { code: '[x.ts, y.ts]', type: 'decision', status: 'dropped' });
    page('r2', { code: '[x.ts, y.ts]', type: 'mechanic', status: 'dropped' }); // retired: any type
  });
  assert.deepEqual(lines(p.run('check').out).filter((l) => l.includes('duplicate')), [
    'WARN acwr2.md: possible duplicate of acwr',
    'WARN d.md: possible duplicate of c',
    'WARN r2.md: possible duplicate of r1',
  ]);
  p.cleanup();
});

test('link stamps: v4 whole-page stamps still accepted; stamp --upgrade rewrites only fresh ones; body edits no longer cascade', () => {
  const p = cleanProject(({ page }) => {
    page('b', {}, 'B body.');
    page('a', { links: `[b@${pageStamp({ status: 'built', summary: 'Summary of b.', body: 'B body.\n' })}]` });
    page('c', { links: '[b@00000000]' });
  });
  assert.deepEqual(lines(p.run('check').out), ['WARN c.md: b changed since stamped'], 'a fresh v4 stamp is accepted');
  const up = p.run('stamp', '--upgrade');
  assert.equal(up.code, 0);
  assert.equal(up.out, 'upgraded 1 link stamps in 1 pages\n');
  const sB = linkStamp({ title: 'Title b', status: 'built', summary: 'Summary of b.', superseded_by: '' });
  assert.match(p.read('a.md'), new RegExp(`^links: \\[b@${sB}\\]$`, 'm'));
  assert.match(p.read('c.md'), /^links: \[b@00000000\]$/m, 'a stale v4 stamp is left for a human to re-read');
  assert.equal(p.run('stamp', '--upgrade').out, 'upgraded 0 link stamps in 0 pages\n');
  p.write('b.md', p.read('b.md').replace('B body.', 'B body, rewritten.'));
  assert.deepEqual(lines(p.run('check').out), ['WARN c.md: b changed since stamped'], 'a body edit no longer makes a stale');
  p.cleanup();
});

test('stale: lists changed entries by page; --since --diff shows only the hunks inside an anchor', { skip: !HAS_GIT && 'git not found' }, () => {
  const p = cleanProject((q) => {
    put(q, 'src/a.ts', TS);
    put(q, 'src/b.ts', 'one\n');
    q.page('pr', { code: '[src/a.ts#checkPR, src/b.ts]' });
    q.page('store', { code: '[src/a.ts#Store]', status: 'planned' });
  });
  fs.rmSync(path.join(p.dir, '.git'), { recursive: true, force: true });
  const git = (...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'core.autocrlf=false', ...args], { cwd: p.dir, encoding: 'utf8' });
  git('init', '-q');
  assert.equal(p.run('stamp', '--all').code, 0);
  git('add', '-A');
  assert.equal(git('commit', '-q', '-m', 'v1').status, 0);
  git('tag', 'v1');
  assert.equal(p.run('stale').out, '0 pages, 0 entries changed since stamped\n');
  put(p, 'src/a.ts', TS.replace('return a > b;', 'return a >= b;').replace('return this.items.length;', 'return this.items.length + 0;'));
  put(p, 'src/b.ts', 'two\n');
  const plain = p.run('stale');
  // (in git each entry gets a verdict: these pages state nothing, so nothing they state changed)
  assert.equal(plain.out, 'pr.md (built)\n  src/a.ts#checkPR (unlikely)\n  src/b.ts (unlikely)\nstore.md (planned)\n  src/a.ts#Store (unlikely)\n2 pages, 3 entries changed since stamped\n');
  const r = p.run('stale', '--since', 'v1', '--diff');
  assert.equal(r.code, 0, r.err);
  const pr = r.out.split('store.md')[0];
  assert.match(pr, /^ {2}src\/a\.ts#checkPR \(unlikely\)\n {4}@@ -\d+,\d+ \+\d+,\d+ @@[^\n]*\n/m);
  assert.match(pr, /^ {4}- {2}return a > b;$/m);
  assert.match(pr, /^ {4}\+ {2}return a >= b;$/m);
  assert.ok(!pr.includes('items.length + 0'), 'the hunk outside the anchor is left out');
  assert.match(pr, /^ {2}src\/b\.ts \(unlikely\)\n {4}@@ -1 \+1 @@\n {4}-one\n {4}\+two$/m);
  assert.match(r.out.split('store.md')[1], /items\.length \+ 0/, 'the Store anchor gets its own hunk');
  const j = JSON.parse(p.run('stale', '--since', 'v1', '--json').out);
  assert.deepEqual(j.map((x) => [x.id, x.entries.map((e) => e.target)]), [['pr', ['src/a.ts#checkPR', 'src/b.ts']], ['store', ['src/a.ts#Store']]]);
  assert.ok(j[0].entries[0].diff.some((l) => l === '+  return a >= b;'));
  assert.equal(p.run('stale', '--since', 'no-such-ref').code, 2);
  p.cleanup();
});

test('stale --diff without git is a usage error', () => {
  const p = packProject();
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoc-nogit-'));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== 'path'));
  env.PATH = empty;
  assert.equal(p.run({ env }, 'stale').code, 0);
  const r = p.run({ env }, 'stale', '--diff');
  assert.equal(r.code, 2);
  assert.match(r.err, /needs git/);
  fs.rmSync(empty, { recursive: true, force: true });
  p.cleanup();
});

test('init: .gitattributes line for the tool folder (created, appended keeping CRLF, left alone); --rules refuses a likely wrong path', () => {
  const p = project();
  const tool = path.join(p.dir, 'gymlog', 'tools', 'specdoc', 'specdoc.mjs');
  fs.mkdirSync(path.dirname(tool), { recursive: true });
  fs.copyFileSync(TOOL, tool);
  fs.cpSync(path.join(path.dirname(TOOL), 'lib'), path.join(path.dirname(tool), 'lib'), { recursive: true });
  const run = (...args) => { const r = spawnSync(process.execPath, [tool, ...args], { cwd: p.dir, encoding: 'utf8' }); return { code: r.status, out: r.stdout, err: r.stderr }; };
  const attrs = () => fs.readFileSync(path.join(p.dir, '.gitattributes'), 'utf8');
  assert.match(run('init').out, /^created \.gitattributes: gymlog\/tools\/specdoc\/\*\*\/\*\.mjs text eol=lf$/m);
  assert.equal(attrs(), 'gymlog/tools/specdoc/**/*.mjs text eol=lf\n');
  assert.match(run('init').out, /^left alone \.gitattributes \(already keeps the tool LF\)$/m);
  put(p, '.gitattributes', '* text=auto\r\n*.png binary');
  assert.match(run('init').out, /^appended to \.gitattributes: /m);
  assert.equal(attrs(), '* text=auto\r\n*.png binary\r\ngymlog/tools/specdoc/**/*.mjs text eol=lf\r\n');
  put(p, '.gitattributes', '*.mjs text eol=lf\n');
  assert.match(run('init').out, /^left alone \.gitattributes/m);
  // --rules: CLAUDE.md missing at the root, but gymlog/CLAUDE.md exists
  put(p, 'gymlog/CLAUDE.md', '# App\n');
  const r = run('init', '--rules', 'CLAUDE.md');
  assert.equal(r.code, 2);
  assert.match(r.err, /did you mean gymlog\/CLAUDE\.md\?/);
  assert.ok(!fs.existsSync(path.join(p.dir, 'CLAUDE.md')));
  assert.equal(run('init', '--rules', 'gymlog/CLAUDE.md').code, 0);
  assert.match(fs.readFileSync(path.join(p.dir, 'gymlog', 'CLAUDE.md'), 'utf8'), /^Tool: `node gymlog\/tools\/specdoc\/specdoc\.mjs` \(below: `specdoc`\)\.$/m);
  const forced = run('init', '--rules', 'CLAUDE.md', '--force');
  assert.equal(forced.code, 0, forced.err);
  assert.ok(fs.existsSync(path.join(p.dir, 'CLAUDE.md')));
  p.cleanup();
});

// ---------- v5.1: after the first real use (gymlog) ----------

const CTX = [
  'interface Ctx {', //                                       1
  '  settings: Settings;', //                                 2
  '  rank?: number;', //                                      3
  '  save(s: Settings): void;', //                            4
  '}', //                                                     5
  '/** The provider. */', //                                  6
  '@memo', //                                                 7
  'export function Provider() {', //                          8
  '  const [settings, setSettings] = useState<Settings>({', // 9
  '    a: 1,', //                                             10
  '  });', //                                                 11
  '  const save = useCallback(() => {', //                    12
  '    setSettings(updated);', //                             13
  '    const ordered = [1];', //                              14
  '  }, []);', //                                             15
  '  const value = { settings, apply: save, holdMax: 3 };', // 16
  '  return value;', //                                       17
  '}', //                                                     18
  'function other() {', //                                    19
  '  const ordered = [2];', //                                20
  '  total = 3;', //                                          21
  '  apply(total);', //                                       22
  '}', //                                                     23
  'export function f(a: string): string;', //                 24
  'export function f(a: number): number;', //                 25
  'export function f(a) { return a; }', //                    26
  'const byId = new Map();', //                               27
  '// fill it', //                                            28
  'for (const x of xs) {', //                                 29
  '  byId.set(x.id, x);', //                                  30
  '}', //                                                     31
  'byId.extra = 1;', //                                       32
  'export function after() { byId.set(1, 2); }', //           33
  'class Box {', //                                           34
  '  count = 0;', //                                          35
  '  label?: string;', //                                     36
  '}', //                                                     37
  'const mid = 1;', //                                        38
  'function g() { const mid = 2; }', //                       39
].join('\n');

test('anchors v5.1: optional members, ambiguity, Parent.name, name@line, declarations only, destructuring, fill, doc comments', () => {
  const ext = (a) => { const x = anchorExtent(CTX, 'c.tsx', a); return x && (x.ambiguous ? { ambiguous: x.ambiguous } : [x.start, x.end]); };
  assert.deepEqual(ext('rank'), [3, 3], 'name?: resolves');
  assert.deepEqual(ext('label'), [36, 36], 'an optional class field');
  assert.deepEqual(ext('count'), [35, 35], 'a class field `name =`');
  assert.deepEqual(ext('settings'), { ambiguous: [2, 9] }, 'an interface member and a destructured state: never a silent pick');
  assert.deepEqual(ext('Ctx.settings'), [2, 2]);
  assert.deepEqual(ext('Provider.settings'), [9, 11]);
  assert.deepEqual(ext('setSettings'), [9, 11], 'the destructured declaration, never the call on line 13');
  assert.deepEqual(ext('ordered'), { ambiguous: [14, 20] });
  assert.deepEqual(ext('other.ordered'), [20, 20]);
  assert.deepEqual(ext('ordered@19'), [20, 20], 'the declaration nearest the line hint');
  assert.deepEqual(ext('save'), { ambiguous: [4, 12] }, 'an interface method signature is a declaration too');
  assert.deepEqual(ext('Provider.save'), [12, 15]);
  assert.equal(ext('total'), null, 'an assignment inside a function body is not a declaration');
  assert.equal(ext('apply'), null, 'nor a call, nor a property of an object built inside a function');
  assert.equal(ext('holdMax'), null);
  assert.deepEqual(ext('f'), [26, 26], 'overload signatures are skipped');
  assert.deepEqual(ext('byId'), [27, 32], 'declare-then-fill: the statements right after that fill it, up to the next declaration');
  assert.deepEqual(ext('mid'), [38, 38], 'one top-level declaration wins over nested ones');
  assert.deepEqual(ext('Provider'), [6, 18], 'a doc comment and decorators right above belong to it');
  assert.deepEqual(ext('Ctx'), [1, 5]);
  const md = ['# Guide', 'intro', '## Part', 'x'].join('\n');
  assert.deepEqual(anchorExtent(md, 'G.md', 'Guide').end, 4, 'an H1 runs to the end of the file (documented)');
});

test('check and stamp: ambiguous anchors are errors on active pages, warnings on planned ones; Parent.name stamps', () => {
  const p = cleanProject(({ page, dir }) => {
    fs.writeFileSync(path.join(dir, 'c.tsx'), CTX);
    page('a', { code: '[c.tsx#settings, c.tsx#Provider.settings]' }, '```facts\nc.tsx#ordered: has "1"\n```');
    page('plan', { status: 'planned', code: '[c.tsx#ordered]' });
  });
  const r = p.run('check');
  assert.equal(r.code, 1);
  const amb = (t, n, ls) => `ambiguous anchor c.tsx#${t} (${n} matches: lines ${ls}): use #Parent.${t.split('.').at(-1)} or #${t.split('.').at(-1)}@<line>`;
  assert.deepEqual(lines(r.out), [
    `ERROR a.md: ${amb('settings', 2, '2, 9')}`,
    'ERROR a.md: fact fails: c.tsx#ordered: has "1" (' + amb('ordered', 2, '14, 20') + ')',
    'WARN a.md: no stamps (run: specdoc stamp a)',
    `WARN plan.md: ${amb('ordered', 2, '14, 20')}`,
  ]);
  const s = p.run('stamp', 'a');
  assert.equal(s.code, 0);
  assert.match(s.out, new RegExp(`^WARN a\\.md: ${escape(amb('settings', 2, '2, 9'))} \\(left as is\\)$`, 'm'));
  assert.match(p.read('a.md'), /^code: \[c\.tsx#settings, c\.tsx#Provider\.settings@[0-9a-f]{8}\]$/m);
  p.cleanup();
});
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('claim / unclaim: edit code: in place (CRLF kept), stamp new entries, report what did not resolve', () => {
  const p = cleanProject(({ write, dir }) => {
    fs.writeFileSync(path.join(dir, 'c.tsx'), CTX);
    write('a.md', '---\r\nid: a\r\ntitle: A\r\nstatus: built\r\nsummary: S.\r\ncode: [c.tsx#Ctx]\r\n---\r\nBody.\r\n');
    write('b.md', '---\r\nid: b\r\ntitle: B\r\nstatus: planned\r\nsummary: S.\r\n---\r\nBody.\r\n');
  });
  const c = p.run('claim', 'a', 'c.tsx#Provider', 'c.tsx#Ctx');
  assert.equal(c.code, 0, c.out + c.err);
  assert.match(c.out, /^a\.md: claimed c\.tsx#Provider@[0-9a-f]{8}$/m);
  assert.match(c.out, /^a\.md: c\.tsx#Ctx already claimed$/m);
  assert.match(p.read('a.md'), /^---\r\nid: a\r\ntitle: A\r\nstatus: built\r\nsummary: S\.\r\ncode: \[c\.tsx#Ctx, c\.tsx#Provider@[0-9a-f]{8}\]\r\n---\r\nBody\.\r\n$/);
  const u = p.run('unclaim', 'a', 'c.tsx#Ctx', 'c.tsx#nope');
  assert.equal(u.code, 1);
  assert.match(u.out, /^a\.md: unclaimed c\.tsx#Ctx$/m);
  assert.match(u.out, /^WARN a\.md: c\.tsx#nope is not claimed$/m);
  assert.match(p.read('a.md'), /\r\ncode: \[c\.tsx#Provider@[0-9a-f]{8}\]\r\n---\r\n/);
  const b = p.run('claim', 'b', 'c.tsx#ordered', 'c.tsx');
  assert.equal(b.code, 1, 'an entry that does not resolve is added unstamped, exit 1');
  assert.match(b.out, /^WARN b\.md: claimed c\.tsx#ordered unstamped: ambiguous anchor c\.tsx#ordered \(2 matches/m);
  assert.match(p.read('b.md'), /\r\nsummary: S\.\r\ncode: \[c\.tsx#ordered, c\.tsx@[0-9a-f]{8}\]\r\n---\r\n/, 'a code: line is added before the closing ---');
  assert.equal(p.run('claim', 'ghost', 'c.tsx').code, 2);
  assert.equal(p.run('claim', 'a').code, 2);
  p.cleanup();
});

test('init without --root refuses when a pages root lives elsewhere; rules name --root for a non-default root', () => {
  const p = project();
  fs.rmSync(p.pages, { recursive: true });
  put(p, 'app/docs/pages/specdoc.json', '{}');
  const r = p.run('init');
  assert.equal(r.code, 2);
  assert.match(r.err, /no pages root at docs\/pages, but specdoc\.json is in app\/docs\/pages; did you mean --root app\/docs\/pages\? \(--force creates it\)/);
  assert.ok(!fs.existsSync(p.pages));
  assert.equal(p.run('init', '--root', 'app/docs/pages').code, 0);
  assert.equal(p.run('init', '--force').code, 0);
  assert.ok(fs.existsSync(path.join(p.pages, 'specdoc.json')));
  const rules = p.run('rules', '--root', 'app/docs/pages').out;
  assert.match(rules, /^Tool: `node \S+specdoc\.mjs --root app\/docs\/pages` \(below: `specdoc`\)\.$/m);
  assert.match(p.run('rules').out, /^Tool: `node \S+specdoc\.mjs` \(below: `specdoc`\)\.$/m, 'the default root needs no --root');
  p.cleanup();
});

test('anchors v5.1: regex literals do not open strings or brackets; the doc comment above is one block, not a stack', () => {
  const src = [
    "const WORD = /[a-z']+/g;", //                     1
    'function joints(t) {', //                         2
    "  const m = t.match(/it's|[({]/g);", //           3
    '  return m ? m.length / 2 : 0;', //               4
    '}', //                                            5
    '// ---------- section ----------', //            6
    '// about the next constant', //                  7
    'const NEXT = 1;', //                              8
    '// a stray note about something else', //        9
    '/**', //                                          10
    ' * The real doc.', //                             11
    ' */', //                                          12
    'export function real() {}', //                    13
    'const AFTER = 2;', //                             14
  ].join('\n');
  const ext = (a) => { const x = anchorExtent(src, 'r.ts', a); return x && [x.start, x.end]; };
  assert.deepEqual(ext('WORD'), [1, 1]);
  assert.deepEqual(ext('joints'), [2, 5], 'a quote or bracket inside a regex literal is not a string or a bracket; a division is not a regex');
  assert.deepEqual(ext('NEXT'), [7, 8], 'a rule line ends the comment above');
  assert.deepEqual(ext('real'), [10, 13], 'only the /** */ block directly above, not the stray note');
});

test('anchors: a regex literal right after an arrow (=> /[^/.]+$/) is a regex, so the function still ends at its brace', () => {
  const src = [
    'function pick(files) {', //                            1
    '  return files.filter((f) => /(^|[._-])test\\.[^/.]+$/.test(f));', // 2
    '}', //                                                 3
    'const AFTER = 2;', //                                  4
  ].join('\n');
  const x = anchorExtent(src, 'r.js', 'pick');
  assert.deepEqual([x.start, x.end], [1, 3]);
});

// ---------- init --agents and which ----------

const HAND_FOR = (p) => RULES_FOR(p) + '\n' + NO_HOOK_RULES.replaceAll('<tool>', `node ${path.relative(p.dir, TOOL).split(path.sep).join('/')}`);
const AGENT_BLOCK = (p) => ['<!-- specdoc:rules -->', HAND_FOR(p), '<!-- /specdoc:rules -->'].join('\n');
const CURSOR_FILE = '.cursor/rules/specdoctor.mdc';
const readAt = (p, rel) => fs.readFileSync(path.join(p.dir, rel), 'utf8');

test('init --agents agents-md: fresh write, merge into existing AGENTS.md, re-run idempotent, check clean', () => {
  const p = project();
  const fresh = p.run('init', '--agents', 'agents-md');
  assert.equal(fresh.code, 0, fresh.err);
  assert.match(fresh.out, /^created \(rules block\) AGENTS\.md$/m);
  assert.equal(readAt(p, 'AGENTS.md'), AGENT_BLOCK(p) + '\n');
  assert.match(readAt(p, 'AGENTS.md'), /`node \S*specdoc\.mjs which <file>`/);
  assert.deepEqual(JSON.parse(p.read('specdoc.json')).rules, ['AGENTS.md']);
  assert.match(p.run('check').out, /0 errors, 0 warnings/);
  const once = readAt(p, 'AGENTS.md');
  assert.match(p.run('init', '--agents', 'codex').out, /^rules block up to date in AGENTS\.md$/m); // alias
  assert.equal(readAt(p, 'AGENTS.md'), once);
  // other content is kept; our block is replaced in place
  put(p, 'AGENTS.md', '# Agents\nBuild with make.\n');
  assert.match(p.run('init', '--agents', 'agents-md').out, /^appended rules block to AGENTS\.md$/m);
  assert.equal(readAt(p, 'AGENTS.md'), `# Agents\nBuild with make.\n\n${AGENT_BLOCK(p)}\n`);
  put(p, 'AGENTS.md', readAt(p, 'AGENTS.md').replace('Keep pages small', 'Keep pages tiny') + 'Tail.\n');
  assert.deepEqual(lines(p.run('check').out), ['WARN specdoc.json: rules block in AGENTS.md is out of date (run: specdoc init --rules AGENTS.md)']);
  assert.match(p.run('init', '--agents', 'agents-md').out, /^updated rules block in AGENTS\.md$/m);
  assert.equal(readAt(p, 'AGENTS.md'), `# Agents\nBuild with make.\n\n${AGENT_BLOCK(p)}\nTail.\n`);
  p.cleanup();
});

test('init --agents cursor: .mdc with frontmatter, merge keeps existing content and frontmatter, re-run idempotent', () => {
  const p = project();
  assert.equal(p.run('init', '--agents', 'cursor').code, 0);
  const text = readAt(p, CURSOR_FILE);
  assert.match(text, /^---\ndescription: .+\nalwaysApply: true\n---\n\n<!-- specdoc:rules -->\n/);
  assert.ok(text.endsWith(AGENT_BLOCK(p) + '\n'));
  assert.match(p.run('check').out, /0 errors, 0 warnings/);
  assert.match(p.run('init', '--agents', 'cursor').out, /^rules block up to date in \.cursor\/rules\/specdoctor\.mdc$/m);
  assert.equal(readAt(p, CURSOR_FILE), text);
  put(p, CURSOR_FILE, '---\ndescription: mine\nalwaysApply: false\n---\nUse tabs.\n');
  assert.match(p.run('init', '--agents', 'cursor').out, /^appended rules block to /m);
  assert.equal(readAt(p, CURSOR_FILE), `---\ndescription: mine\nalwaysApply: false\n---\nUse tabs.\n\n${AGENT_BLOCK(p)}\n`);
  p.cleanup();
});

test('init --agents all writes CLAUDE.md (plain rules), AGENTS.md and the Cursor file; an unknown agent is a usage error', () => {
  const p = project();
  const r = p.run('init', '--agents', 'all');
  assert.equal(r.code, 0, r.err);
  assert.equal(readAt(p, 'CLAUDE.md'), BLOCK_FOR(p) + '\n');
  assert.equal(readAt(p, 'AGENTS.md'), AGENT_BLOCK(p) + '\n');
  assert.ok(fs.existsSync(path.join(p.dir, CURSOR_FILE)));
  assert.deepEqual(JSON.parse(p.read('specdoc.json')).rules, ['CLAUDE.md', 'AGENTS.md', CURSOR_FILE]);
  assert.match(p.run('check').out, /0 errors, 0 warnings/);
  const bad = p.run('init', '--agents', 'emacs');
  assert.equal(bad.code, 2);
  assert.match(bad.err, /unknown agent "emacs"/);
  p.cleanup();
});

test('init without --agents hints at an existing AGENTS.md or .cursor/ and writes nothing for them', () => {
  const p = project();
  put(p, 'AGENTS.md', 'mine\n');
  put(p, '.cursor/rules/other.mdc', 'x\n');
  const r = p.run('init');
  assert.match(r.out, /^hint: AGENTS\.md exists; .* init --agents agents-md$/m);
  assert.match(r.out, /^hint: \.cursor exists; .* init --agents cursor$/m);
  assert.equal(readAt(p, 'AGENTS.md'), 'mine\n');
  assert.ok(!fs.existsSync(path.join(p.dir, CURSOR_FILE)));
  assert.doesNotMatch(p.run('init', '--agents', 'all').out, /^hint:/m);
  p.cleanup();
});

test('which <file>: the pages claiming it, none says so, --json, a folder claim covers files under it', () => {
  const p = project();
  put(p, 'src/a.js', 'export const A = 1;\n');
  put(p, 'src/b/c.js', 'export const C = 1;\n');
  put(p, 'src/other.js', 'export const O = 1;\n');
  p.page('alpha', { code: '[src/a.js]' });
  p.page('beta', { code: '[src/b]' });
  const one = p.run('which', 'src/a.js');
  assert.equal(one.code, 0, one.err);
  assert.match(one.out, /^src\/a\.js is described by:\n- alpha \(built\): Title alpha\. Summary of alpha\./);
  assert.match(p.run('which', 'src/b/c.js').out, /- beta \(built\)/);
  assert.match(p.run('which', 'src/other.js').out, /^src\/other\.js: no page claims it/);
  const j = JSON.parse(p.run('which', 'src/a.js', 'src/other.js', '--json').out);
  assert.deepEqual(j.map((r) => [r.file, r.pages.map((x) => x.id)]), [['src/a.js', ['alpha']], ['src/other.js', []]]);
  assert.equal(p.run('which').code, 2);
  p.cleanup();
});

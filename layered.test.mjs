// Tests for the layered overview (docs/pages/layered-overview.md): layer 1 holds its budget at any size and surfaces the areas
// that matter now; layer 2 (`overview <area>`, the MCP overview tool with `area`) opens one area within its own budget.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadConfig, loadPages } from './specdoc.mjs';
import { projectModel } from './lib/project.mjs';
import { overview, areaCard, areaData, findArea, estimateTokens, OVERVIEW_BUDGET, AREA_BUDGET, AREA_SHORT_BUDGET } from './lib/overview.mjs';

const TOOL = path.join(path.dirname(fileURLToPath(import.meta.url)), 'specdoc.mjs');

// A big synthetic project: `areas` areas under src/ (a container folder, so one area each), each with `files` small files in
// three sub-folders; every area imports the next. One file in ten is JavaScript; the rest are of a type the map counts but does
// not read (.strato), which keeps the test fast (a fresh file's first read is slow on Windows). Pages: one built page per area, a
// planned one in a03, an area page for a00, and the two smallest areas owed work (one has a failing fact, one was never proved).
function bigProject({ areas = 40, files = 60, git = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoc-layered-'));
  if (!git) fs.mkdirSync(path.join(dir, '.git'));
  const put = (rel, text) => { const abs = path.join(dir, rel); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, text); };
  const name = (i) => `a${String(i).padStart(2, '0')}`;
  for (let i = 0; i < areas; i++) {
    const n = i >= areas - 3 ? 2 : files; // the last three areas are the smallest
    for (let j = 0; j < n; j++) {
      const sub = ['core', 'ui', 'data'][j % 3];
      const next = name((i + 1) % areas);
      const ext = j % 10 === 0 ? 'js' : 'strato';
      put(`src/${name(i)}/${sub}/f${j}.${ext}`, j === 0 ? `import { X } from '../../${next}/core/f0.js';\nexport const LIMIT_${j} = ${j};\n` : `export const LIMIT_${j} = ${j};\n`);
    }
  }
  const page = (id, fields, body = '') => put(`docs/pages/${id}.md`, `---\n${Object.entries({ id, title: `Title ${id}`, status: 'built', summary: `What ${id} does, in one line for the reader.`, ...fields }).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n${body}\n`);
  put('docs/pages/specdoc.json', JSON.stringify({ project: { about: 'A big synthetic project for the layered overview tests.' } }));
  for (let i = 0; i < areas - 3; i++) page(`p-${name(i)}`, { code: `[src/${name(i)}/core/f0.js]` }, `Facts.\n\n\`\`\`facts\nsrc/${name(i)}/core/f0.js: has "LIMIT_0"\n\`\`\``);
  page(`p-${name(areas - 3)}`, { code: `[src/${name(areas - 3)}/core/f0.js]` }, 'Broken.\n\n```facts\nsrc/' + name(areas - 3) + '/core/f0.js: LIMIT_0 = 7\n```');
  page(`p-${name(areas - 2)}`, { code: `[src/${name(areas - 2)}/core/f0.js]` }, 'Never proved.');
  page('next-thing', { status: 'planned', area: 'a03', summary: 'The next thing for a03, not built yet.' });
  page('area-a00', { type: 'area', area: 'a00', summary: 'Area a00 holds the core of everything.' }, 'The a00 area is where requests start: it parses input and hands it on.\n\n- a list item');
  if (git) {
    const g = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8' });
    g('init', '-q'); g('add', '-A'); g('commit', '-q', '-m', 'one', '--date', '2020-01-01T00:00:00'); // old: outside the 14 days
    spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--amend', '--no-edit', '--date', '2020-01-01T00:00:00'], { cwd: dir, env: { ...process.env, GIT_COMMITTER_DATE: '2020-01-01T00:00:00' } });
    put(`src/${name(areas - 1)}/core/f0.js`, 'export const LIMIT_0 = 1; // changed\n');
    g('commit', '-q', '-am', 'recent change in the smallest area');
  }
  const run = (...args) => { const r = spawnSync(process.execPath, [TOOL, ...args], { cwd: dir, encoding: 'utf8' }); return { code: r.status, out: r.stdout, err: r.stderr }; };
  const model = () => {
    const root = path.join(dir, 'docs', 'pages');
    const config = loadConfig(root);
    const { pages, byId } = loadPages(root);
    return { model: projectModel(root, dir, config, pages), byId };
  };
  return { dir, run, model, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('layer 1: a 40-area, 2000-file project stays under the budget, owed areas first, the rest named on one line', () => {
  const p = bigProject();
  try {
    const { model, byId } = p.model();
    assert.ok(model.files.length > 2000, `${model.files.length} files`);
    const r = overview(model, byId, { tool: 'specdoc' });
    assert.ok(model.areas.length >= 40);
    assert.ok(estimateTokens(r.text) <= OVERVIEW_BUDGET, `~${estimateTokens(r.text)} tokens`);
    assert.equal(r.tokens, estimateTokens(r.text));
    const detail = r.text.split('\n').filter((l) => l.startsWith('- **'));
    assert.ok(detail.length >= 3 && detail.length <= 8, `${detail.length} areas in detail`);
    assert.match(detail[0], /^- \*\*a3[78]\*\* .*1 owed/, 'an owed area comes first, though it is one of the smallest');
    assert.match(detail[1], /^- \*\*a3[78]\*\* .*1 owed/);
    assert.match(r.text, /The \d that matter now/);
    const other = r.text.split('\n').find((l) => l.startsWith('- Other '));
    assert.ok(other, 'the rest are named on one line');
    assert.match(other, /a\d\d \d+/);
    assert.match(r.text, /Open an area: `specdoc overview <area>`/);
    assert.match(r.text, /## Owed\n- fix p-a37/);
  } finally { p.done(); }
});

test('layer 1: a small project keeps every area, one line each, biggest first', () => {
  const p = bigProject({ areas: 6, files: 12 });
  try {
    const { model, byId } = p.model();
    const r = overview(model, byId);
    const detail = r.text.split('\n').filter((l) => l.startsWith('- **'));
    assert.equal(detail.length, 6);
    assert.match(detail[0], /^- \*\*a00\*\* .*12 files.*: Area a00 holds the core of everything\./, 'the area page gives the purpose');
    assert.doesNotMatch(r.text, /matter now|- Other /);
    assert.ok(r.tokens <= OVERVIEW_BUDGET);
  } finally { p.done(); }
});

test('layer 1: recent change (git, last 14 days) brings a small area forward', () => {
  const p = bigProject({ areas: 14, files: 6, git: true });
  try {
    const { model, byId } = p.model();
    const r = overview(model, byId);
    const detail = r.text.split('\n').filter((l) => l.startsWith('- **'));
    const i = detail.findIndex((l) => l.startsWith('- **a13**'));
    assert.ok(i >= 0, 'the area with the only recent commit is shown in detail');
    assert.match(detail[i], /1 changed in 14 days/);
    assert.ok(detail.slice(0, i).every((l) => /owed/.test(l)), `after the owed areas only:\n${detail.join("\n")}`);
    const d = areaData(model, 'a13', { byId });
    assert.deepEqual(d.recent.map((x) => [x.file, x.commits]), [['src/a13/core/f0.js', 1]]);
    assert.match(areaCard(model, 'a13', { byId }), /Changed in the last 14 days: 1 file; most: src\/a13\/core\/f0\.js \(1 commit, today\)/);
  } finally { p.done(); }
});

test('layer 2: overview <area> gives purpose, folders, pages, owed, planned, wiring and recent changes within its budget', () => {
  const p = bigProject({ areas: 10 });
  try {
    let r = p.run('overview', 'a00');
    assert.equal(r.code, 0, r.err);
    const t = r.out;
    assert.match(t, /^# Area a00 \(60 files; 1 page: 1 built\)/);
    assert.match(t, /Area a00 holds the core of everything\. The a00 area is where requests start/);
    assert.match(t, /Folders \(files\): src\/a00\/ 60 \(core\/ 20, data\/ 20, ui\/ 20\)/);
    assert.match(t, /## Pages \(1\)\n- p-a00 \(built\): What p-a00 does/);
    assert.match(t, /## Owed here\n- 5 code files no page claims/);
    assert.match(t, /Uses a01 \(1\)\. Used by a09 \(1\)\./);
    assert.match(t, /No commits here in the last 14 days\./);
    assert.ok(estimateTokens(t) <= AREA_BUDGET);
    assert.match(r.err, /~\d+ tokens/);
    const { model, byId } = p.model(); // the rest in process: one model, many cards
    const cache = {};
    const card = (name) => areaCard(model, name, { byId, cache });
    assert.match(card('a03'), /## Planned here \(1\)\n- next-thing \(planned\): The next thing for a03/);
    assert.match(card('a07'), /## Owed here\n- fix p-a07: src\/a07\/core\/f0\.js: LIMIT_0 = 7/);
    assert.match(card('a08'), /- prove p-a08: add facts or stamp it/);
    assert.match(card('src/a05/ui/f1.js'), /^# Area a05 /, 'a path inside the area opens it');
    assert.match(card('src/a05/'), /^# Area a05 /, 'so does its folder');
    assert.match(card('A05'), /^# Area a05 /, 'and its name in any case');
    r = p.run('overview', 'a00', '--json');
    const j = JSON.parse(r.out);
    assert.equal(j.name, 'a00');
    assert.equal(j.files, 60);
    assert.equal(j.page, 'area-a00');
    assert.deepEqual(j.folders[0].subs.map((s) => s.folder), ['src/a00/core/', 'src/a00/data/', 'src/a00/ui/']);
    assert.deepEqual(j.uses, [{ area: 'a01', imports: 1 }]);
    assert.match(j.text, /^# Area a00/);
  } finally { p.done(); }
});

test('layer 2: a big area stays in budget (pages capped with "N more"); the short card stays under its own', () => {
  const p = bigProject({ areas: 4, files: 30 });
  try {
    for (let i = 0; i < 60; i++) {
      fs.writeFileSync(path.join(p.dir, 'docs', 'pages', `x${i}.md`), `---\nid: x${i}\ntitle: X ${i}\nstatus: ${i % 5 ? 'built' : 'planned'}\nsummary: Page ${i} of many in a01, with a summary long enough to need clipping when the card runs out of room.\narea: a01\n---\nBody.\n`);
    }
    const { model, byId } = p.model();
    const t = areaCard(model, 'a01', { byId, tool: 'specdoc' });
    assert.ok(estimateTokens(t) <= AREA_BUDGET, `~${estimateTokens(t)} tokens`);
    assert.match(t, /and \d+ more/);
    const s = areaCard(model, 'a01', { byId, short: true, tool: 'specdoc' });
    assert.ok(estimateTokens(s) <= AREA_SHORT_BUDGET, `short ~${estimateTokens(s)} tokens`);
    assert.match(s, /More: `specdoc overview a01`/);
  } finally { p.done(); }
});

test('layer 2: an unknown area is a usage error naming the close ones', () => {
  const p = bigProject({ areas: 6, files: 4 });
  try {
    const r = p.run('overview', 'a0');
    assert.equal(r.code, 2);
    assert.match(r.err, /no area "a0"; did you mean a00, a01, a02, a03, a04\?/);
    assert.match(r.err, /Areas \(6\): a00, a01/);
    assert.doesNotMatch(r.err, /^usage:/m, 'the message is the help, without the whole usage text');
    const { model } = p.model();
    assert.throws(() => findArea(model, 'zzzzzz'), /no area "zzzzzz"\. Areas \(6\)/);
  } finally { p.done(); }
});

test('MCP overview tool takes an optional area', async () => {
  const p = bigProject({ areas: 6, files: 6 });
  try {
    const lines = [
      { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'overview', arguments: { area: 'a00' } } },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'overview', arguments: { area: 'nope' } } },
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'overview', arguments: {} } },
    ];
    const out = await new Promise((resolve) => {
      const c = spawn(process.execPath, [TOOL, 'mcp'], { cwd: p.dir });
      let s = '';
      c.stdout.on('data', (d) => { s += d; });
      c.on('close', () => resolve(s));
      c.stdin.end(lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
    });
    const by = Object.fromEntries(out.split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((m) => [m.id, m]));
    const tool = by[1].result.tools.find((t) => t.name === 'overview');
    assert.deepEqual(Object.keys(tool.inputSchema.properties), ['area']);
    assert.deepEqual(tool.inputSchema.required, []);
    assert.equal(by[2].result.isError, false);
    assert.match(by[2].result.content[0].text, /^# Area a00/);
    assert.equal(by[2].result.structuredContent.name, 'a00');
    assert.equal(by[3].result.isError, true);
    assert.match(by[3].result.content[0].text, /no area "nope"/);
    assert.match(by[4].result.content[0].text, /: overview \(specdoctor/);
  } finally { p.done(); }
});

test('a survey draft is not owed work: a drafted small area does not jump the queue, and its card says it is a draft', () => {
  const p = bigProject({ areas: 20, files: 30 });
  try {
    // a19 is one of the three smallest areas and has no other pages; give it the area page `setup` writes
    fs.writeFileSync(path.join(p.dir, 'docs/pages/area-a19.md'), '---\nid: area-a19\ntitle: A19 (area)\nstatus: built\nsummary: (survey draft: what the a19 area is for)\ntype: area\narea: a19\n---\nFolders: src/a19/ (2 code files). The boundary fact below is how the area is wired today.\n');
    const { out } = p.run('overview');
    const detail = out.split('\n').filter((l) => l.startsWith('- **'));
    assert.ok(!detail.some((l) => l.startsWith('- **a19**')), 'a draft alone does not make an area matter now');
    assert.match(out, /1 survey draft \(area-a19\): when your work reaches one, write its purpose/);
    const card = p.run('overview', 'a19').out;
    assert.match(card, /No purpose written yet: area-a19 is a survey draft\./);
    assert.doesNotMatch(card, /boundary fact below/, "the draft's survey boilerplate is not shown as its purpose");
  } finally { p.done(); }
});

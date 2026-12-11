// Tests for what the import graph could not read: resolved / external / unresolved per import, unparsed files, dynamic imports,
// and where that shows (areas, overview, check --verbose, the map data, the MCP areas tool). Run: node --test "*.test.mjs".

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { importGraph, importStats, deriveAreas, jsDynamicImports } from './lib/project.mjs';

const TOOL = path.join(path.dirname(fileURLToPath(import.meta.url)), 'specdoc.mjs');

function proj(files, config = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoctor-unres-'));
  fs.mkdirSync(path.join(dir, '.git'));
  const put = (rel, text) => { const abs = path.join(dir, rel); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, text); };
  for (const [k, v] of Object.entries(files)) put(k, v);
  const names = Object.keys(files).sort();
  const g = importGraph(dir, names, config);
  // spec -> kind for one file
  const kinds = (f) => Object.fromEntries(g.edges.get(f).map((e) => [e.spec, e.kind]));
  const run = (args) => { const r = spawnSync(process.execPath, [TOOL, ...args], { cwd: dir, encoding: 'utf8' }); return { code: r.status, out: r.stdout, err: r.stderr }; };
  return { dir, g, kinds, put, run, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('JS/TS: relative misses and alias misses are unresolved; packages, node: and paths out of the project are external', () => {
  const p = proj({
    'src/a.ts': [
      "import { b } from './b';", "import { gone } from './gone';", "import { x } from '../../outside';", "import fs from 'node:fs';",
      "import React from 'react';", "import { y } from '@shared/y';", "import { z } from '@shared/missing';", "import q from '@/nope';",
      "import w from '#internal/w';", "import data from './data.json';",
    ].join('\n'),
    'src/b.ts': 'export const b = 1;\n',
    'src/shared/y.ts': 'export const y = 1;\n',
    'src/data.json': '{}',
    'tsconfig.json': '{ "compilerOptions": { "baseUrl": ".", "paths": { "@shared/*": ["src/shared/*"] } } }',
  });
  assert.deepEqual(p.kinds('src/a.ts'), {
    './b': 'resolved', './gone': 'unresolved', '../../outside': 'external', 'node:fs': 'external', react: 'external', '@shared/y': 'resolved',
    '@shared/missing': 'unresolved', '@/nope': 'unresolved', '#internal/w': 'unresolved', './data.json': 'resolved',
  });
  p.done();
});

test('HTML and CSS: a missing relative file is unresolved; URLs, anchors, mailto and site-absolute paths are external', () => {
  const p = proj({
    'index.html': '<link rel="stylesheet" href="./site.css"><script src="./app.js"></script><script src="./nope.js"></script><a href="#top"><link href="/assets/x.css"><script src="https://cdn.x/y.js"></script>',
    'site.css': '@import "./other.css";\n@import "./missing.css";\n@import url("https://fonts.x/f.css");\n',
    'other.css': 'a{}',
    'app.js': 'export {};',
  });
  assert.deepEqual(p.kinds('index.html'), { './site.css': 'resolved', './app.js': 'resolved', './nope.js': 'unresolved', '/assets/x.css': 'external' });
  assert.deepEqual(p.kinds('site.css'), { './other.css': 'resolved', './missing.css': 'unresolved' });
  p.done();
});

test('dynamic imports: import(x) and require(x) with a variable are counted, string literals are not', () => {
  const t = [
    "const a = await import('./a.js');", "const b = require('b');", 'const c = await import(name);', 'const d = require(path.join(dir, x));',
    'const e = import(`./x/${y}.js`);', "const f = require('./' + z);", '// import(commented)', 'function require(id) {}', 'obj.import(thing);',
  ].join('\n');
  assert.deepEqual(jsDynamicImports(t).map((d) => d.line), [3, 4, 5, 6]);
  const p = proj({ 'src/a.js': t });
  assert.equal(p.g.dynamic.get('src/a.js').length, 4);
  p.done();
});

test('Python: stdlib and installed packages are external; a missing project module and a relative miss are unresolved', () => {
  const p = proj({
    'app/main.py': ['import os', 'import json', 'import requests', 'from . import helper', 'from . import named_in_init', 'from .gone import thing', 'import app.util', 'import app.missing', 'from app.util import fn', 'from __future__ import annotations'].join('\n'),
    'app/__init__.py': 'named_in_init = 1\n',
    'app/helper.py': 'x = 1\n',
    'app/util.py': 'def fn(): pass\n',
  });
  assert.deepEqual(p.kinds('app/main.py'), {
    os: 'external', json: 'external', requests: 'external', '.helper': 'resolved', '.named_in_init': 'resolved', '.gone': 'unresolved',
    'app.util': 'resolved', 'app.missing': 'unresolved', __future__: 'external',
  });
  p.done();
});

test('Rust: `mod x;` with no file is unresolved; std, other crates and project modules are not', () => {
  const p = proj({
    'Cargo.toml': '[package]\nname = "app"\n',
    'src/main.rs': 'mod present;\nmod absent;\nuse std::fmt;\nuse serde::Serialize;\nuse crate::present::T;\nfn main() {}\n',
    'src/present.rs': 'pub struct T;\n',
  });
  assert.deepEqual(p.kinds('src/main.rs'), { 'mod present': 'resolved', 'mod absent': 'unresolved', std: 'external', serde: 'external', 'crate::present::T': 'resolved' });
  p.done();
});

test('JVM: a miss under a package of the project is unresolved (generated code); java.*, org.* and friends are external', () => {
  const p = proj({
    'src/main/java/com/acme/Main.java': 'package com.acme;\nimport com.acme.util.Helper;\nimport com.acme.gen.Generated;\nimport com.acme.util.*;\nimport java.util.List;\nimport org.apache.Thing;\n',
    'src/main/java/com/acme/util/Helper.java': 'package com.acme.util;\npublic class Helper {}\n',
  });
  assert.deepEqual(p.kinds('src/main/java/com/acme/Main.java'), {
    'com.acme.util.Helper': 'resolved', 'com.acme.gen.Generated': 'unresolved', 'com.acme.util._': 'resolved', 'java.util.List': 'external', 'org.apache.Thing': 'external',
  });
  const s = proj({
    'a/src/main/scala/x/y/A.scala': 'package x.y\nimport x.y.gen._\nimport x.y.B\nimport scala.collection.mutable\n',
    'a/src/main/scala/x/y/B.scala': 'package x.y\nclass B\n',
  });
  assert.deepEqual(s.kinds('a/src/main/scala/x/y/A.scala'), { 'x.y.gen._': 'unresolved', 'x.y.B': 'resolved', 'scala.collection.mutable': 'external' });
  p.done(); s.done();
});

test('Go: a package under the module path that is not in the tree is unresolved; the standard library and other modules are external', () => {
  const p = proj({
    'go.mod': 'module example.com/app\n\ngo 1.22\n',
    'main.go': 'package main\n\nimport (\n\t"fmt"\n\t"example.com/app/internal/store"\n\t"example.com/app/internal/missing"\n\t"github.com/x/y"\n\t"example.com/app"\n)\n',
    'internal/store/store.go': 'package store\n',
  });
  assert.deepEqual(p.kinds('main.go'), { fmt: 'external', 'example.com/app/internal/store': 'resolved', 'example.com/app/internal/missing': 'unresolved', 'github.com/x/y': 'external', 'example.com/app': 'resolved' });
  p.done();
});

test('C/C++: `#include <x>` is external; a quoted include with no file is unresolved, a library path is external', () => {
  const p = proj({
    'src/main.c': '#include <stdio.h>\n#include "util.h"\n#include "config.h"\n#include "src/gone.h"\n#include "absl/base.h"\n#include "../x/y.h"\n',
    'src/util.h': '#pragma once\n',
  });
  assert.deepEqual(p.kinds('src/main.c'), { 'stdio.h': 'external', 'util.h': 'resolved', 'config.h': 'unresolved', 'src/gone.h': 'unresolved', 'absl/base.h': 'external', '../x/y.h': 'unresolved' });
  p.done();
});

test('importStats: per area counts, the unresolved list, unparsed languages and unreadable files; tests are left out', () => {
  const files = {
    'web/a.ts': "import './b';\nimport './gone';\nimport 'react';\nconst m = import(name);\n",
    'web/b.ts': 'export {};\n',
    'web/page.rb': 'puts 1\n', 'web/run.sh': 'echo 1\n',
    'web/big.js': 'x'.repeat(2 << 20) + '\n',
    'api/c.py': 'import os\nfrom . import missing_sibling\n',
    'api/c.test.py': 'import nowhere_in_project\nfrom . import nope\n',
  };
  const p = proj(files);
  const names = Object.keys(files).sort();
  const areas = deriveAreas(names);
  const s = importStats(p.g, names, areas, (f) => /\.test\./.test(f));
  const web = s.get('web'), api = s.get('api');
  assert.deepEqual([web.resolved, web.external, web.unresolved, web.dynamic], [1, 1, 1, 1]);
  assert.deepEqual(web.unresolvedList, [{ file: 'web/a.ts', line: 2, spec: './gone' }]);
  assert.deepEqual(web.unparsed.map((u) => [u.file, u.reason]).sort(), [['web/big.js', 'unreadable'], ['web/page.rb', 'rb'], ['web/run.sh', 'sh']]);
  assert.deepEqual([api.resolved, api.external, api.unresolved], [0, 1, 1]);
  assert.equal(s.total.unresolved, 2);
  assert.equal(s.total.unparsed.length, 3);
  p.done();
});

// ---------- the surfaces ----------

const SHAPE = {
  'ui/view.ts': "import { q } from '../db/q';\nimport './gone1';\nimport './gone2';\nexport const v = q;\n",
  'db/q.ts': "import 'pg';\nexport const q = 1;\n",
  'tools/a.rb': 'puts 1\n', 'tools/b.rb': 'puts 2\n', 'tools/c.php': '<?php\n',
};
const shaped = () => {
  const p = proj(SHAPE);
  p.put('docs/pages/specdoc.json', JSON.stringify({ areas: { ui: 'ui', db: 'db', tools: 'tools' } }));
  return p;
};

test('areas: counts per area, a total line, --unresolved lists file:line spec, --json carries the lists', () => {
  const p = shaped();
  const r = p.run(['areas']);
  assert.equal(r.code, 0);
  assert.match(r.out, /ui {2}ui\/ {2}1 files[^\n]*\n {2}uses db \(1\)\n {2}imports: 1 resolved, 0 external, 2 unresolved/);
  assert.match(r.out, /db {2}db\/[^\n]*\n[^\n]*\n? *imports: 0 resolved, 1 external, 0 unresolved/);
  assert.match(r.out, /tools {2}tools\/[^\n]*\n {2}imports: 0 resolved, 0 external, 0 unresolved; 3 files not parsed \(rb 2, php 1\)/);
  assert.match(r.out, /2 imports could not be resolved, 3 files not parsed/);
  const u = p.run(['areas', '--unresolved']);
  assert.match(u.out, /^2 unresolved imports, 3 files not parsed, 0 dynamic imports not followed/);
  assert.match(u.out, /ui: 2 unresolved[^\n]*\n {2}ui\/view\.ts:2 "\.\/gone1"\n {2}ui\/view\.ts:3 "\.\/gone2"/);
  assert.match(u.out, /tools: 0 unresolved, 3 not parsed[^\n]*\n {2}not parsed: tools\/a\.rb, tools\/b\.rb, tools\/c\.php/);
  const j = JSON.parse(p.run(['areas', '--json']).out);
  const ui = j.find((a) => a.name === 'ui');
  assert.deepEqual(ui.imports, { resolved: 1, external: 0, unresolved: 2, dynamic: 0 });
  assert.deepEqual(ui.unresolved, [{ file: 'ui/view.ts', line: 2, spec: './gone1' }, { file: 'ui/view.ts', line: 3, spec: './gone2' }]);
  const tools = j.find((a) => a.name === 'tools');
  assert.deepEqual(tools.unparsed, { count: 3, byExt: { rb: 2, php: 1 } });
  assert.deepEqual(JSON.parse(p.run(['areas', '--json', '--unresolved']).out).find((a) => a.name === 'tools').unparsed.files.map((f) => f.file), ['tools/a.rb', 'tools/b.rb', 'tools/c.php']);
  p.done();
});

test('overview: one Imports line only when it matters, and the overview stays short', () => {
  const p = shaped();
  const r = p.run(['overview']);
  assert.match(r.out, /\nImports: 33% of project imports resolved; 2 unresolved, 3 files not parsed \(see `[^`]*areas --unresolved`\)\. Boundaries are checked over what was read\.\n/);
  assert.ok(r.out.split('\n').filter((l) => l.startsWith('Imports:')).length === 1);
  // a clean project, and one with a single stray miss among many imports, say nothing
  const clean = proj({ 'src/a.ts': "import './b';\n", 'src/b.ts': 'export {};\n' });
  assert.doesNotMatch(clean.run(['overview']).out, /Imports:/);
  const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`src/m${i}.ts`, `import './m${(i + 1) % 60}';\n${i === 0 ? "import './gone';\n" : ''}`]));
  assert.doesNotMatch(proj(many).run(['overview']).out, /Imports:/);
  assert.equal(JSON.parse(p.run(['overview', '--json']).out).text.includes('Imports:'), true);
  p.done(); clean.done();
});

test('check: a holding boundary says what its area could not read only with --verbose, and never fails', () => {
  const p = shaped();
  fs.mkdirSync(path.join(p.dir, 'docs/pages'), { recursive: true });
  p.put('docs/pages/shape.md', '---\nid: shape\ntitle: Shape\nstatus: built\nsummary: The shape.\ncode: [ui/view.ts]\n---\nUi uses only db.\n\n```facts\narea ui uses only db\narea db uses nothing\n```\n');
  p.run(['stamp', 'shape']); p.run(['index']);
  const quiet = p.run(['check']);
  assert.equal(quiet.code, 0, quiet.out + quiet.err);
  assert.doesNotMatch(quiet.out, /could not|not parsed|INFO/);
  const v = p.run(['check', '--verbose']);
  assert.equal(v.code, 0, v.out);
  assert.match(v.out, /INFO shape\.md: holds over the imports that were read: 2 unresolved imports in area ui \(specdoc areas --unresolved\): area ui uses only db/);
  assert.doesNotMatch(v.out, /area db uses nothing/);
  assert.match(v.out, /1 info/);
  p.done();
});

test('map data: an area carries its unresolved and unparsed counts, and the client says so in plain text', () => {
  const p = shaped();
  const r = p.run(['map', '--json']);
  assert.equal(r.code, 0, r.err);
  const data = JSON.parse(r.out);
  const by = Object.fromEntries(data.areas.map((a) => [a.name, a]));
  assert.deepEqual([by.ui.unresolved, by.ui.unparsed, by.tools.unparsed, by.db.unresolved], [2, 0, 3, 0]);
  const client = fs.readFileSync(new URL('./lib/map.js', import.meta.url), 'utf8');
  assert.match(client, /could not be resolved/);
  assert.match(client, /not parsed/);
  p.done();
});

test('MCP areas tool passes the counts through', async () => {
  const p = shaped();
  const msgs = await new Promise((resolve) => {
    const c = spawn(process.execPath, [TOOL, 'mcp', '--project', p.dir, '--root', path.join(p.dir, 'docs', 'pages')], { cwd: p.dir });
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    c.on('close', () => resolve(out.split('\n').filter(Boolean).map((l) => JSON.parse(l))));
    c.stdin.end([{ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'areas', arguments: {} } }].map((m) => JSON.stringify(m)).join('\n') + '\n');
  });
  const areas = msgs[0].result.structuredContent.areas;
  assert.equal(areas.find((a) => a.name === 'ui').imports.unresolved, 2);
  assert.equal(areas.find((a) => a.name === 'tools').unparsed.count, 3);
  assert.equal(areas.find((a) => a.name === 'ui').unresolved.length, 2);
  assert.match(msgs[0].result.content[0].text, /imports: 1 resolved, 0 external, 2 unresolved/);
  p.done();
});

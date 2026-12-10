// Tests for the import graph of Rust, Java, Scala, Kotlin, Go and C/C++ (lib/langs.mjs). Run: node --test "*.test.mjs".
// Every fixture is a fresh temp dir.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { importGraph, importedBy, areaEdges, deriveAreas, regexSymbols, evalBoundary, parseBoundary } from './lib/project.mjs';
import { expandUse, jvmImportList } from './lib/langs.mjs';
import { assignedValue } from './specdoc.mjs';

function proj(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoctor-langs-'));
  for (const [k, v] of Object.entries(files)) { const abs = path.join(dir, k); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, v); }
  const g = importGraph(dir, Object.keys(files).sort());
  const to = (f) => g.edges.get(f).map((e) => [e.spec, e.to]);
  return { dir, g, to, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('rust: use trees expand (groups, nesting, renames, self, globs)', () => {
  assert.deepEqual(expandUse('crate::a::{b, c::{D as E, *}, self}'), [['crate', 'a', 'b'], ['crate', 'a', 'c', 'D'], ['crate', 'a', 'c', '*'], ['crate', 'a']]);
  assert.deepEqual(expandUse('{x::Y, z}'), [['x', 'Y'], ['z']]);
  assert.deepEqual(expandUse('super::super::m::T'), [['super', 'super', 'm', 'T']]);
});

const RUST = {
  'Cargo.toml': '[workspace]\nmembers = ["crates/core", "crates/app"]\n',
  'crates/core/Cargo.toml': '[package]\nname = "my-core"\nversion = "0.1.0"\n',
  'crates/core/src/lib.rs': 'pub mod model;\npub mod util;\n#[path = "odd/place.rs"]\nmod placed;\npub const MAX_ITEMS: u32 = 5;\npub fn version() -> u32 { 1 }\n',
  'crates/core/src/model.rs': 'pub mod item;\nuse crate::util::{fmt::Pretty, clamp};\nuse super::util as u;\npub struct Model;\n',
  'crates/core/src/model/item.rs': 'use super::Model;\nuse super::super::util::clamp;\nuse self::inner::X;\nmod inner { pub struct X; }\npub enum Item { A }\n',
  'crates/core/src/util/mod.rs': 'pub mod fmt;\npub fn clamp() {}\n',
  'crates/core/src/util/fmt.rs': '// use crate::model::Model;  (a comment: no edge)\npub trait Pretty {}\n',
  'crates/core/src/odd/place.rs': 'pub(crate) static NAME: &str = "core";\n',
  'crates/app/Cargo.toml': '[package]\nname = "app"\n[dependencies]\nmy-core = { path = "../core" }\n',
  'crates/app/src/main.rs': 'mod cli;\nuse my_core::model::item::{Item, self};\nuse my_core::{util::clamp, version};\nuse serde::Deserialize;\nuse std::collections::HashMap;\nextern crate libc;\nfn main() {}\n',
  'crates/app/src/cli.rs': 'pub use crate::cli2::*;\n',
  // a Bazel-style crate with no Cargo.toml, imported as `xai_feed_pipeline` from another tree
  'feed-pipeline/lib.rs': 'pub mod source;\n',
  'feed-pipeline/source.rs': 'pub struct Source;\n',
  'mixer/main.rs': 'use xai_feed_pipeline::source::Source;\nuse xai_feed_pipeline_proto::Thing;\n',
};

test('rust: mod, use crate::/self::/super::, workspace crates, a crate without Cargo.toml, externals stay null', () => {
  const p = proj(RUST);
  assert.deepEqual(p.to('crates/core/src/lib.rs'), [['mod model', 'crates/core/src/model.rs'], ['mod util', 'crates/core/src/util/mod.rs'], ['mod placed', 'crates/core/src/odd/place.rs']]);
  assert.deepEqual(p.to('crates/core/src/model.rs'), [['mod item', 'crates/core/src/model/item.rs'], ['crate::util::fmt::Pretty', 'crates/core/src/util/fmt.rs'], ['crate::util::clamp', 'crates/core/src/util/mod.rs'], ['super::util', 'crates/core/src/util/mod.rs']]);
  // super:: from model/item.rs is the model module; self::inner is an inline module (stays in the file: no edge)
  assert.deepEqual(p.to('crates/core/src/model/item.rs'), [['super::Model', 'crates/core/src/model.rs'], ['super::super::util::clamp', 'crates/core/src/util/mod.rs']]);
  assert.deepEqual(p.to('crates/core/src/util/fmt.rs'), []);
  assert.deepEqual(p.to('crates/app/src/main.rs'), [
    ['mod cli', 'crates/app/src/cli.rs'],
    ['my_core::model::item::Item', 'crates/core/src/model/item.rs'],
    ['my_core::util::clamp', 'crates/core/src/util/mod.rs'], ['my_core::version', 'crates/core/src/lib.rs'],
    ['serde', null], ['std', null], ['libc', null],
  ]);
  assert.deepEqual(p.to('mixer/main.rs'), [['xai_feed_pipeline::source::Source', 'feed-pipeline/source.rs'], ['xai_feed_pipeline_proto', null]]);
  // boundary facts read Rust paths: `only via "my_core::util"` allows my_core::util::clamp, not my_core::model::...
  const areas = deriveAreas(Object.keys(RUST));
  const r = evalBoundary(parseBoundary('area app uses core only via "my_core::util"'), { areas, uses: areaEdges(p.g, areas) });
  assert.deepEqual(r.breaks.map((b) => b.spec), ['my_core::model::item::Item', 'my_core::version']);
  const syms = p.g.symbols.get('crates/core/src/lib.rs').map((s) => [s.name, s.kind, s.value ?? null, s.exported]);
  assert.deepEqual(syms, [['MAX_ITEMS', 'const', '5', true], ['version', 'function', null, true]]);
  assert.equal(assignedValue(RUST['crates/core/src/lib.rs'], 'MAX_ITEMS'), '5'); // so a suggested fact checks
  assert.deepEqual(regexSymbols(RUST['crates/core/src/odd/place.rs'], 'x.rs').map((s) => [s.name, s.value, s.exported]), [['NAME', '"core"', true]]);
  p.done();
});

test('jvm: import lists (Java static and wildcard, Scala groups, renames, given, Kotlin as)', () => {
  const j = jvmImportList('import a.b.C;\nimport static a.b.C.max;\nimport a.b.*;\n');
  assert.deepEqual(j.map((x) => [x.path.join('.'), x.wild]), [['a.b.C', false], ['a.b.C.max', false], ['a.b', true]]);
  const s = jvmImportList('import a.b.{C, D => E, _}\nimport a.b._, x.Y\n  import a.{\n  B,\n  C\n}\nimport a.b.given\n');
  assert.deepEqual(s.map((x) => [x.path.join('.'), x.wild]), [['a.b.C', false], ['a.b.D', false], ['a.b', true], ['a.b', true], ['x.Y', false], ['a.B', false], ['a.C', false], ['a.b', true]]);
  assert.deepEqual(jvmImportList('import a.b.C as X\n').map((x) => x.path.join('.')), ['a.b.C']);
});

const JVM = {
  'core/src/main/java/com/acme/core/Store.java': 'package com.acme.core;\n\npublic class Store {\n  public static final int MAX_SIZE = 64;\n  public static class Entry {}\n}\n',
  'core/src/main/java/com/acme/core/Codes.java': 'package com.acme.core;\nimport static com.acme.core.Store.MAX_SIZE;\nimport java.util.List;\npublic enum Codes { A }\n',
  'feed/src/main/scala/com/acme/feed/Ranker.scala': 'package com.acme\npackage feed\n\nimport com.acme.core.{Store, Codes => C, _}\nimport com.acme.core.Store.Entry\nimport com.acme.core.thriftscala.Event\nimport util.Helpers._\nimport scala.collection.mutable\n\nobject Ranker {\n  val TopK = 10\n}\n\npackage scoring {\n  class Scorer\n}\n\ntrait Late\n',
  'feed/src/main/scala/com/acme/feed/util/Helpers.scala': 'package com.acme.feed.util\n\nobject Helpers { def go() = 1 }\n',
  'feed/src/main/scala/com/acme/feed/Uses.scala': 'package com.acme.feed\nimport com.acme.feed.scoring.Scorer\nimport com.acme.feed.Late\nimport com.acme.feed.Ranker.TopK\n',
  'app/src/main/kotlin/com/acme/app/Main.kt': 'package com.acme.app\n\nimport com.acme.core.Store as S\nimport com.acme.app.util.helper\nimport kotlinx.coroutines.launch\n\nconst val PORT = 8080\nfun main() {}\n',
  'app/src/main/kotlin/com/acme/app/util/Util.kt': 'package com.acme.app.util\n\nfun helper() = 1\n',
};

test('jvm: exact types, member imports fall back to the type, wildcards give the package folder, Scala package blocks and relative imports, externals stay null', () => {
  const p = proj(JVM);
  assert.deepEqual(p.to('core/src/main/java/com/acme/core/Codes.java'), [['com.acme.core.Store.MAX_SIZE', 'core/src/main/java/com/acme/core/Store.java'], ['java.util.List', null]]);
  assert.deepEqual(p.to('feed/src/main/scala/com/acme/feed/Ranker.scala'), [
    ['com.acme.core.Store', 'core/src/main/java/com/acme/core/Store.java'],
    ['com.acme.core.Codes', 'core/src/main/java/com/acme/core/Codes.java'],
    ['com.acme.core._', 'core/src/main/java/com/acme/core/'],
    ['com.acme.core.Store.Entry', 'core/src/main/java/com/acme/core/Store.java'],
    ['com.acme.core.thriftscala.Event', null], // a generated subpackage: never the parent's files
    ['util.Helpers._', 'feed/src/main/scala/com/acme/feed/util/Helpers.scala'], // relative to package com.acme.feed
    ['scala.collection.mutable', null],
  ]);
  // `package scoring { ... }` holds Scorer; `trait Late` after the block is back in com.acme.feed
  assert.deepEqual(p.to('feed/src/main/scala/com/acme/feed/Uses.scala').map((x) => x[1]), Array(3).fill('feed/src/main/scala/com/acme/feed/Ranker.scala'));
  assert.deepEqual(p.to('app/src/main/kotlin/com/acme/app/Main.kt'), [['com.acme.core.Store', 'core/src/main/java/com/acme/core/Store.java'], ['com.acme.app.util.helper', 'app/src/main/kotlin/com/acme/app/util/'], ['kotlinx.coroutines.launch', null]]);
  // a folder target counts as importing each file in that folder
  const by = importedBy(p.g);
  assert.ok(by.get('core/src/main/java/com/acme/core/Codes.java').includes('feed/src/main/scala/com/acme/feed/Ranker.scala'));
  assert.deepEqual(by.get('app/src/main/kotlin/com/acme/app/util/Util.kt'), ['app/src/main/kotlin/com/acme/app/Main.kt']);
  const sym = (f) => p.g.symbols.get(f).map((s) => [s.name, s.kind, s.value ?? null]);
  assert.deepEqual(sym('core/src/main/java/com/acme/core/Store.java'), [['Store', 'class', null], ['MAX_SIZE', 'const', '64']]);
  assert.deepEqual(sym('app/src/main/kotlin/com/acme/app/Main.kt'), [['PORT', 'const', '8080'], ['main', 'function', null]]);
  assert.deepEqual(sym('feed/src/main/scala/com/acme/feed/Ranker.scala').slice(0, 2), [['Ranker', 'class', null], ['TopK', 'const', '10']]);
  p.done();
});

test('go: module imports give the package folder; area edges and boundary specs with "/"; consts', () => {
  const p = proj({
    'go.mod': 'module example.com/shop\n\ngo 1.22\n',
    'cmd/server/main.go': 'package main\n\nimport (\n\t"fmt"\n\tdb "example.com/shop/internal/store"\n)\n\nfunc main() { fmt.Println(db.Open()) }\n',
    'internal/store/store.go': 'package store\n\nimport "example.com/shop/internal/missing"\n\nconst MaxConns = 16\n\nconst (\n\tTimeout = 30\n\tname    string = "db"\n)\n\nfunc Open() int { return MaxConns }\n',
  });
  assert.deepEqual(p.to('cmd/server/main.go'), [['fmt', null], ['example.com/shop/internal/store', 'internal/store/']]);
  assert.deepEqual(p.to('internal/store/store.go'), [['example.com/shop/internal/missing', null]]);
  assert.deepEqual(importedBy(p.g).get('internal/store/store.go'), ['cmd/server/main.go']);
  const areas = deriveAreas([...p.g.edges.keys()]);
  assert.deepEqual([...areaEdges(p.g, areas).get('cmd').keys()], ['internal']);
  const arch = { areas, uses: areaEdges(p.g, areas) };
  assert.equal(evalBoundary(parseBoundary('area cmd uses internal only via "example.com/shop/internal"'), arch).ok, true);
  assert.deepEqual(p.g.symbols.get('internal/store/store.go').map((s) => [s.name, s.value ?? null, s.exported]), [['MaxConns', '16', true], ['Timeout', '30', true], ['name', '"db"', false], ['Open', null, true]]);
  p.done();
});

test('c/c++: quoted includes resolve next to the file, in include/ folders, then by a unique path suffix; <...> is external', () => {
  const p = proj({
    'include/acme/api.h': '#pragma once\nconstexpr int kMaxBatch = 32;\n',
    'src/engine/engine.cc': '#include "engine.h"\n#include "acme/api.h"\n#include "engine/util/ring.hpp"\n#include <vector>\n#include "absl/log/log.h"\n',
    'src/engine/engine.h': '#include <string>\n',
    'src/engine/util/ring.hpp': '  #  include "../engine.h"\n',
  });
  assert.deepEqual(p.to('src/engine/engine.cc'), [['engine.h', 'src/engine/engine.h'], ['acme/api.h', 'include/acme/api.h'], ['engine/util/ring.hpp', 'src/engine/util/ring.hpp'], ['vector', null], ['absl/log/log.h', null]]);
  assert.deepEqual(p.to('src/engine/util/ring.hpp'), [['../engine.h', 'src/engine/engine.h']]);
  assert.deepEqual(p.g.symbols.get('include/acme/api.h').map((s) => [s.name, s.value]), [['kMaxBatch', '32']]);
  p.done();
});

---
id: import-graph
title: The import graph
status: built
summary: Which file imports which, read with regexes (JS/TS, Python, HTML, CSS, Rust, Java, Scala, Kotlin, Go, C/C++), or with the project's own TypeScript and Python ast under parsers "auto".
area: model
code: [lib/project.mjs#importGraph@05c88d68, lib/project.mjs#jsImports@1817e2aa, lib/project.mjs#pyImports@c9fe8003, lib/project.mjs#resolveJs@bdcf39d5, lib/project.mjs#resolvePy@25806fe0, lib/project.mjs#importedBy@6a65c761, lib/langs.mjs@67ecf4c2]
---
Read from JS/TS (`import`, `export ... from`, `require`, `import()`), Python, HTML (`<script src>`, `<link href>`) and CSS
(`@import`). Specifiers resolve relative paths, `.js` written for `.ts`, `index` files, tsconfig `paths`, configured `aliases` and
workspace package names. `"parsers": "auto"` uses `node_modules/typescript` and Python's `ast` when they are there, still with no
install (see [[decision-optional-switches]]).

`lib/langs.mjs` reads the other languages with regexes against one index built per graph:
- **Rust**: crates from `Cargo.toml` (`[package]`/`[lib]` name, hyphens as underscores) and any other `lib.rs`/`main.rs` (no
  Cargo.toml, as in Bazel trees: the name is matched by its folder's words, so `xai_feed_pipeline` finds `feed-pipeline/lib.rs`).
  `mod x;` (and `#[path]`) and `use` trees, expanded, resolve module by module to the deepest module file named.
- **Java, Scala, Kotlin**: packages (Scala chained clauses and `package x { }` blocks) and top-level types give fully qualified
  names; a member import falls back to its type; a wildcard or Kotlin function import gives the package's folder. Scala imports
  may be relative to the enclosing package.
- **Go**: an import under a `go.mod` module path gives the package folder. **C/C++**: `#include "x"` next to the file, in
  `include/` folders, at the root, or by a unique path suffix.

From a `.ts`, `.tsx` or `.d.ts` file `../fastify` finds `fastify.d.ts` before `fastify.js` (TypeScript's order); a `.js` file gets
`fastify.js`. A Python module found by file name alone (a script folder put on `sys.path`) is never a standard-library name
(`import types` is not `grox/core/schedules/types.py`) and must be in the importer's own top folder unless that file mentions
`sys.path`.

**Parse cache**: what each JS/TS, HTML, CSS and (regex) Python file says, its imports before resolution and its symbols, is kept in
`.specdoctor/parse-cache.json` keyed by size and mtime, so a run reads only files that changed (VRD, 1,500 code files: session
start 3 s to 0.9 s). Resolution is always fresh. Written only where `.specdoctor/` exists; the `langs.mjs` languages are always read.

Imports that resolve nowhere keep `to: null` and a `kind`: external (std, packages) or unresolved (a miss that looks like it should be
in the project, generated code): see [[unresolved-imports]]. A folder target counts as importing each file in it.

Limits: what is loaded by reading a file rather than importing it is invisible (here `lib/map.mjs` reads `lib/map.js` with `fs`,
so it is in `entries`). Same-package JVM and Go references need no import, so they are not edges; "nothing imports this" is
only judged for JS/TS, Python and Rust. Inline Rust modules and macros are not followed.

```facts
lib/project.mjs#importGraph: has "parser: used.length ? `auto: ${used.join(', ')}` : 'regex'"
lib/project.mjs#parseCacheFile: has "'parse-cache.json'"
lib/project.mjs#parseCache: has "if (!fs.existsSync(path.dirname(file))) return;"
docs/pages/specdoc.json: entries.0 = "lib/map.js"
lib/langs.mjs#rustImports: has "use\s+"
lib/project.mjs: has "const TS_TRY = ['', '.ts', '.tsx', '.d.ts'"
lib/project.mjs#resolvePy: has "PY_STDLIB.has(top)"
lib/langs.mjs#jvmResolve: has "a package object"
lib/map.mjs: has "const GRAPH = /\.(m?[jt]sx?|c[jt]s|mts|py|vue|svelte|astro|rs)$/i;"
```

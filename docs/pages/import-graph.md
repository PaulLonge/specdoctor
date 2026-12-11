---
id: import-graph
title: The import graph
status: built
summary: Which file imports which, read with regexes (JS/TS, Python, HTML, CSS, Rust, Java, Scala, Kotlin, Go, C/C++), or with the project's own TypeScript and Python ast under parsers "auto".
area: model
code: [lib/project.mjs#importGraph@cd7fea0d, lib/project.mjs#jsImports@7bac18bb, lib/project.mjs#pyImports@2e95b312, lib/project.mjs#resolveJs@ee603e98, lib/project.mjs#resolvePy@e252f9fb, lib/project.mjs#importedBy@5373e9a2, lib/langs.mjs@928b68ad]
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

Imports that resolve nowhere keep `to: null` and a `kind`: external (std, packages) or unresolved (a miss that looks like it should be
in the project, generated code): see [[unresolved-imports]]. A folder target counts as importing each file in it.

Limits: what is loaded by reading a file rather than importing it is invisible (here `lib/map.mjs` reads `lib/map.js` with `fs`,
so it is in `entries`). Same-package JVM and Go references need no import, so they are not edges; "nothing imports this" is
only judged for JS/TS, Python and Rust. Inline Rust modules and macros are not followed.

```facts
lib/project.mjs#importGraph: has "parser: used.length ? `auto: ${used.join(', ')}` : 'regex'"
docs/pages/specdoc.json: entries.0 = "lib/map.js"
lib/langs.mjs#rustImports: has "use\s+"
lib/project.mjs: has "const TS_TRY = ['', '.ts', '.tsx', '.d.ts'"
lib/project.mjs#resolvePy: has "PY_STDLIB.has(top)"
lib/langs.mjs#jvmResolve: has "a package object"
lib/map.mjs: has "const GRAPH = /\.(m?[jt]sx?|c[jt]s|mts|py|vue|svelte|astro|rs)$/i;"
```

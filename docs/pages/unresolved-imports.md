---
id: unresolved-imports
title: What the graph could not read
status: built
summary: Every import is resolved, external or unresolved, and code files in unparsed languages are counted, so a clean boundary is not read as a complete one.
area: model
links: [import-graph@cbe92af0, boundaries@2585efd6, areas@94cc4715]
code: [lib/project.mjs#importStats@9c359ed8, lib/project.mjs#jsMiss@60799ec1, lib/project.mjs#pyMiss@36e4ddb4, lib/overview.mjs#importsLine@6b47dcca, lib/overview.mjs#importCounts@b60df821]
---
"A boundary holds" means no import we could read breaks it. This page is about what we could not read. Each edge of the
[[import-graph]] has a `kind`:
- **resolved**: to a project file or folder.
- **external**: a package, `node:`, the standard library (Python, Rust `std`, Go), another crate, a URL, a path out of the project.
- **unresolved**: it looks like it should be in the project and resolves nowhere: a relative path with no file, an alias or tsconfig
  path that misses, `@/x` and `#x`, a relative or project-package Python import, a Rust `mod x;` with no file, a JVM import under a
  package of the project with no type (generated code), a Go import under the module path with no folder, a quoted C include with
  no file.

Also counted: code files in listed but unparsed languages (Ruby, PHP, C#, Swift, Lua, shell, SQL...), code files too big or binary
to read, and dynamic `import(x)` / `require(x)` (counted, not followed). Tests and a vendored specdoctor are left out.

Where it shows: `areas` prints per area `imports: N resolved, N external, N unresolved; N files not parsed` and `areas --unresolved`
lists `file:line "spec"` by area (`--json` carries the lists). `overview` adds one `Imports:` line only when it matters (2% or more of
the project's own imports unresolved, or 5% of code files not parsed). The map's area panel says it in plain text. The MCP `areas` tool
passes the counts through. `check` stays silent: a clean boundary never turns into a warning, but `check --verbose` adds an INFO line
for each holding boundary whose area has unresolved imports or unparsed files, so CI is never made to fail by what was not seen.

Known false leads: a local folder named like an installed Python package (`import cuda.x` beside a `cuda/` folder), a Rust `use`
of an item is never unresolved (it resolves to the deepest module file), and HTML `src="app.js"` with no `./` is read as external.

```facts
lib/project.mjs#importGraph: has "e.kind = e.to ? 'resolved' : e.kind || 'external'"
lib/project.mjs#importStats: has "reason: 'unreadable'"
lib/project.mjs#jsMiss: has "return aliases.some(([k]) => clean === k || clean.startsWith(k + '/')) ? 'unresolved' : 'external'"
lib/project.mjs#pyMiss: has "PY_STDLIB.has(top)"
lib/langs.mjs#rustImports: has "kind: 'unresolved'"
lib/langs.mjs#jvmImports: has "ji.pkgDirs.has(imp.path.slice(0, k + 1).join('.'))"
lib/overview.mjs#importsLine: has "t.imports.unresolved / own >= 0.02"
lib/overview.mjs#importsLine: has "t.unparsed.count / codeFiles >= 0.05"
specdoc.mjs#check: has "if (opts.verbose && ACTIVE.includes(p.status)"
lib/map.js: has "could not be resolved"
```

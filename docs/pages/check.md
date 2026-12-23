---
id: check
title: check: validate every page
status: built
summary: check reads every page and brief, prints every finding, never writes, and exits 0 (clean or warnings), 1 (errors) or 2 (usage).
area: core
links: [baseline@418f45b0, sarif@aede308a]
code: [specdoc.mjs#check@549c99a2]
---
`check` is the gate the tests run. It reports every finding, not the first: a page with three broken links shows three and its
facts are still checked. It covers the header, links, [[stamps]] (with a likely/unlikely verdict per changed entry, [[owed-relevance]]), [[anchors]], [[facts]], [[ontology]] rules, duplicates
(same title, or the same code set and type), leftover `TODO`/`TBD` on active pages, an out-of-date `INDEX.md`, and to-do lists that are
finished, undated or empty ([[todo-lists]]), and the rules block in the files listed under `rules` (see [[init-and-rules]]). `--json` for tools; `--sarif [file]` writes [[sarif]]; known findings are reported apart ([[baseline]]: `--baseline-write`, `--no-baseline`). `--verbose` adds INFO lines (never errors) saying what a holding boundary's area could not read ([[unresolved-imports]]).

Length counts prose only: the facts block and history blocks do not count. A page warns from 90% of `maxWords` ("near the
limit"), so it is told before it goes over. "No stamps" needs a stamped `code:` entry; a stamped link does not hide it, and a
page with a link error still gets it.

This repo runs its own `check` as part of dogfooding; it must exit 0.

```facts
specdoc.mjs: has "exit 0 ok/warnings, 1 errors, 2 usage"
specdoc.mjs#check: has "changed since stamped"
specdoc.mjs#check: has "possible duplicate of"
specdoc.mjs#check: has "near the limit of"
specdoc.mjs#check: has "const stamped = p.entries.code.some((e) => e.stamp);"
specdoc.mjs: NEAR_LIMIT = 0.9
specdoc.mjs#main: has "opts.baselineWrite"
specdoc.mjs#check: has "if (opts.verbose &&"
specdoc.mjs#main: has "opts.sarif"
```

---
id: check
title: check: validate every page
status: built
summary: check reads every page and brief, prints every finding, never writes, and exits 0 (clean or warnings), 1 (errors) or 2 (usage).
area: core
code: [specdoc.mjs#check@366b51b0]
---
`check` is the gate the tests run. It reports every finding, not the first: a page with three broken links shows three and its
facts are still checked. It covers the header, links, [[stamps]], [[anchors]], [[facts]], [[ontology]] rules, duplicates
(same title, or the same code set and type), leftover `TODO`/`TBD` on active pages, an out-of-date `INDEX.md`, and the
rules block in the files listed under `rules` (see [[init-and-rules]]). `--json` for tools.

This repo runs its own `check` as part of dogfooding; it must exit 0.

```facts
specdoc.mjs: has "exit 0 ok/warnings, 1 errors, 2 usage"
specdoc.mjs#check: has "changed since stamped"
specdoc.mjs#check: has "possible duplicate of"
```

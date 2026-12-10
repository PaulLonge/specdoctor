---
id: plan-by-long-press
title: Plan by long-press
status: built
summary: Long-press an area to add a planned page there; long-press a page, then tap another, to say it needs that one first.
area: live
links: [serve@a4e0126d]
code: [lib/map.js#planForm@72bfd79e, lib/map.js#needsStart@a12b7830, lib/map.js#needsEnd@ce31d7fe, lib/serve.mjs#addToHeaderList@28ecfbc5]
---
A press of 550 ms without moving fires. In `serve`, `POST /api/plan` writes a planned page (id from the title, never colliding)
and `POST /api/needs` adds the target, stamped, to the page's `links:` line (only that line changes); both run `index`. In the
static file the same gestures copy a note for Claude instead.

Found dogfooding, fixed 10 Dec 2026: the static note for a "needs" link told you to run `specdoc link`, a command that does not
exist; it now says to edit `links:` then `stamp`, `index` and `check`, and a test checks every command the map names.

Differs from PLAN-v7 part 6: it said "drag page to page" (built as long-press then tap), "lasso a region" (not built), and writes
"through the CLI, so checks run" (the page is written directly and only `index` runs through the CLI; `check` does not run).

```facts
lib/map.js#initZoom: has "}, 550);"
lib/map.js#needsEnd: code-lacks " link`"
lib/serve.mjs#startServer: has "'status: planned'"
```

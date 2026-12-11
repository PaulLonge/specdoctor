---
id: coverage
title: coverage: code no page describes
status: built
summary: Lists the files under coverage.src that no non-retired page claims, and code left behind by retired pages; a report, never a gate.
area: core
code: [specdoc.mjs#coverage@ca9ec25f, specdoc.mjs#globRe@a3718106]
---
Needs `"coverage": { "src": [...], "ignore": [globs] }` in specdoc.json. A folder entry claims everything under it; an anchor
claim counts the file as claimed (listed as "only through anchors"). Always exits 0. The report starts with which unclaimed code
deserves a page first ([[coverage-ranking]]).

A `src` entry may be a single file. Found dogfooding: this repo's tool lives at the root (`specdoc.mjs`), and `src` only took
folders ("is not a folder"); listing the root folder would have dragged in the tests and docs. Fixed 10 Dec 2026, with a test.

```facts
specdoc.mjs#coverage: has "a folder: every file under it; a file"
specdoc.mjs#coverage: has "not found`"
```

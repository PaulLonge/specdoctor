---
id: coverage-ranking
title: Which code deserves a page first
status: built
summary: coverage and survey rank unclaimed files by how settled and depended-on they are: fan-in from the import graph, and with git, days since last change and commits in the last 30 days.
area: model
links: [coverage@50a148e3, survey-and-suggest@06e97ba5, import-graph@cbe92af0]
code: [lib/project.mjs#rankFiles@7eafc64c, specdoc.mjs#rankedText@415d6b9e]
---
Not every file needs a page. A file many others import and nobody has touched for months is where a page pays: it is read
often and stays true. A file changing every day makes its page owed every day.

For each unclaimed code file: **fan-in** (files that import it, from [[import-graph]]); with git, **days since last change** and
**commits in the last 30 days** (one `git log` over the last year; no commit in a year reads "a year or more"). A file with 3 or
more commits in 30 days, or never committed, is **still changing**.

- `coverage` starts with a short head: "Deserves a page first" (settled files that at least one file imports, most imported
  first, then longest unchanged, up to 10, each "settled N days, used by N files"), then "Still changing: a page can wait (or use
  status: sketch)" (up to 5). Neither applies: no head, the report reads as before. The folder listing follows. `--json` adds
  `ranked` (every unclaimed code file).
- `survey` takes settled files before changing ones within an area, and its dry run marks the changing ones.
- No git: fan-in only, and nothing is marked as changing.

`status: sketch` is being added in parallel (11 Dec 2026); this page only names it.

```facts
lib/project.mjs: CHURN_DAYS = 30
lib/project.mjs: CHURN_COMMITS = 3
lib/project.mjs#rankFiles: has "changing: fresh || recent >= CHURN_COMMITS"
specdoc.mjs#rankedText: has "a page can wait (or use status: sketch)"
specdoc.mjs#rankedText: has "max = 10"
specdoc.mjs#rankedText: has "!x.changing && x.importers"
specdoc.mjs#main: has "r.ranked = rankFiles("
```

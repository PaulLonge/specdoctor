---
id: coverage-ranking
title: Which code deserves a page first
status: planned
summary: coverage and survey rank unclaimed files by how settled and depended-on they are: fan-in from the import graph, and with git, days since last change and commits in the last 30 days.
area: model
links: [coverage, survey-and-suggest, import-graph]
---
Not every file needs a page. A file many others import and nobody has touched for months is where a page pays: it is read
often and stays true. A file changing every day makes its page owed every day.

For each unclaimed code file: **fan-in** (files that import it, from [[import-graph]]); with git, **days since last change** and
**commits in the last 30 days** (one `git log` over the last year). A file with 3 or more commits in 30 days is **still
changing**.

- `coverage` adds a short head: "deserves a page first" (settled files, most imported first, up to 10, each "settled N days,
  used by N files"), then "still changing: a page can wait (or use status: sketch)". The folder listing follows as before.
  `--json` adds `ranked`.
- `survey` takes settled files before churning ones within an area, and its dry run marks the churning ones.
- No git: fan-in only, and nothing is marked as changing.

---
id: usage-counters
title: Usage counters that outlive the trail
status: built
summary: .specdoctor/usage.json counts, per page, how often it reached the agent, was owed and was stamped (and whether the stamp changed the page), plus which pages arrive together.
area: model
links: [trail@a9cbfaa1]
code: [lib/usage-counts.mjs@be96d389]
---
The [[trail]] keeps only the last 1000 lines, so it cannot say which pages are used over weeks. Every event `trailAppend` writes
with `pages` also updates `.specdoctor/usage.json` (local, gitignored like the rest of `.specdoctor/`):

- per page: **delivered** (a `read`, `edit`, `create` or `start` event named it), last delivered, **owed**, last owed, **stamps**,
  stamps with `pageChanged: false` (**unchanged**) and `true` (**changed**), and **auto** stamps (`auto: true`). Each flag may be a
  boolean, an object by page id, or a list of the ids it is true for. Absent counts as unknown, never as either.
- per pair of pages delivered in the same session: a **co-read** count, keeping the top pairs only.
- `since`: when counting began, so readers know how much data there is.

Delivered and owed count once per page per session (a file read ten times in a session is one delivery). Events with no session
(a `stamp` from the command line) count every time. Only the last sessions are remembered for that.

The code is a leaf module (Node built-ins only): the trail (live) and the model both read it, so it imports neither.

Cost: one small JSON read and write (temp file, then rename) per event that names pages; other events cost nothing more. Measured
11 Dec 2026 on Windows with 140 pages, ~440 pairs and 40 sessions (a 32-40 KB file): about 1.8 ms extra per event (0.2 ms
without). It never throws: a hook must stay fast and silent. A corrupt file starts over.

What delivered means: the page claims a file the agent read or edited, with hooks on. Pages read any other way (the MCP server,
opening the page file, a pack) are not counted. At hooks level `observe` pages are not shown to the agent, but still counted.

```facts
lib/usage-counts.mjs: USAGE_SESSIONS = 40
lib/usage-counts.mjs: USAGE_PAIRS = 400
lib/usage-counts.mjs: has "const DELIVER_KINDS = ['read', 'edit', 'create', 'start'];"
lib/usage-counts.mjs#countUsage: has "fs.renameSync(tmp, file)"
lib/usage-counts.mjs: no-match /from '\.\.?\//
lib/trail.mjs#trailAppend: has "if (line.pages?.length) countUsage(projectRoot, line);"
.gitignore: has ".specdoctor/"
```

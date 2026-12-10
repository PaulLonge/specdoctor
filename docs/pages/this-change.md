---
id: this-change
title: This change
status: built
summary: What this branch touched: files changed against the default branch (or the last 10 commits on it), uncommitted work, their pages.
area: map
code: [lib/history.mjs#changesSince@60211c67, lib/changes.mjs@43a132c3, lib/map.js#showChanges@f496f6b2]
---
`changesSince` compares HEAD with its merge-base against `origin/HEAD`, `main` or `master`; on that branch's tip it takes the
last 10 commits. Uncommitted and untracked files are added. It returns the files, the pages claiming them, and the pages whose own
file changed. On the map, **This change** lights those pages and areas; Explore lists them.

Two functions do this today: `lib/history.mjs` `changesSince` (the map; renames followed, falls back to the last 10 commits) and
`lib/changes.mjs` `changesAgainst` (`GET /api/changes`; no rename following, an error instead of the fallback). Folding them into
one is in `.claude/STATE.md` Next.

```facts
lib/history.mjs#changesSince: has "['origin/HEAD', 'main', 'master']"
lib/history.mjs#changesSince: has "Math.min(10, n - 1)"
lib/changes.mjs#changesAgainst: has "no base branch found (origin/HEAD, main or master)"
```

---
id: project-model
title: The project model
status: built
summary: One lazily built object every v6/v7 feature reads: the project's files, its areas, the claims, the import graph, area uses, history.
area: model
code: [lib/project.mjs#projectModel@38555fb4, lib/project.mjs#projectFiles@814ed43e, lib/project.mjs#claimList@985dab42, lib/project.mjs#claimsOf@875c84bc]
---
`projectModel` builds each part once, on first use: files (git's list, tracked and untracked, ignores respected; a folder walk
without git; `node_modules`, `dist`, `vendor` and the like left out; tracked files deleted from the working tree are dropped with one
`git ls-files --deleted` rather than a check of every file), [[areas]], the claims (which page covers which file,
whole or by anchor), `exempt` (tests and a vendored specdoctor, which need no page), the [[import-graph]], area-to-area uses, importers, `importStats` (what the graph could not read: [[unresolved-imports]]), git history per file for the last 90 days, `recent` (the last 14 days, one short log: the [[layered-overview]]'s "recent change"), and for [[coverage-ranking]] a year of history plus the files git tracks.
The overview, hooks, survey, map and serve all read the same model, so they never disagree.

```facts
lib/project.mjs: has "const SKIP_DIRS = new Set(['node_modules', 'dist', 'out', 'coverage', '__pycache__', 'vendor', 'target', 'venv', 'env', 'site-packages']);"
lib/project.mjs#gitHistory: has "days = 90"
lib/project.mjs#projectFiles: has "'ls-files', '-z', '--deleted'"
lib/project.mjs#projectModel: has "gitHistory(projectRoot, 365)"
lib/project.mjs#projectModel: has "gitHistory(projectRoot, RECENT_DAYS)"
```

---
id: project-model
title: The project model
status: built
summary: One lazily built object every v6/v7 feature reads: the project's files, its areas, the claims, the import graph, area uses, history.
area: model
code: [lib/project.mjs#projectModel@a19076b1, lib/project.mjs#projectFiles@04ebe60d, lib/project.mjs#claimList@45aaca60, lib/project.mjs#claimsOf@56599c58]
---
`projectModel` builds each part once, on first use: files (git's list, tracked and untracked, ignores respected; a folder walk
without git; `node_modules`, `dist`, `vendor` and the like left out), [[areas]], the claims (which page covers which file,
whole or by anchor), `exempt` (tests and a vendored specdoctor, which need no page), the [[import-graph]], area-to-area uses, importers, `importStats` (what the graph could not read: [[unresolved-imports]]), git history per file for the last 90 days, and for [[coverage-ranking]] a year of history plus the files git tracks.
The overview, hooks, survey, map and serve all read the same model, so they never disagree.

```facts
lib/project.mjs: has "const SKIP_DIRS = new Set(['node_modules', 'dist', 'out', 'coverage', '__pycache__', 'vendor', 'target', 'venv', 'env', 'site-packages']);"
lib/project.mjs#gitHistory: has "days = 90"
lib/project.mjs#projectModel: has "gitHistory(projectRoot, 365)"
```

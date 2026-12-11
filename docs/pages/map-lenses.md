---
id: map-lenses
title: Explore, Investigate, Plan, Prune
status: built
summary: Four lenses on one map, Explore by default: what the project is, one feature in depth, what to build next, what to remove.
area: map
links: [decision-map-lenses@ad29db08]
code: [lib/map.js#explore@c8e91409, lib/map.js#investigate@e16cb451, lib/map.js#planView@f2083771, lib/map.js#pruneView@fc12e42e]
---
- **Explore**: this week, [[this-change]], the zoomable map ([[map-zoom]]), the areas with purposes.
- **Investigate**: every feature by area, filterable by status; a page shows its body, the decisions behind it (quoted), its facts
  with results, its files, and what its code uses and is used by.
- **Plan**: planned pages, what each needs first, what it would touch, plans untouched for three weeks, **Copy brief**.
- **Prune**: code nothing imports (JS/TS, Python, Rust: where the graph knows importers file by file), retired pages whose code remains, areas with 8+ files and fewer than one page per 15 files,
  files changed 3+ times in 90 days, files 2+ others import; then from the usage counters ([[prune]]): pages that never reach the
  agent ("not judged yet" until the counters are old enough) and small pages that could be one page.

```facts
lib/map.js: has "var LENSES = [['explore', 'Explore'], ['investigate', 'Investigate'], ['plan', 'Plan'], ['prune', 'Prune']];"
lib/map.mjs#mapData: has "a.files >= 8 && a.pages.length * 15 < a.files"
lib/map.mjs#mapData: has "f.churn >= 3"
lib/map.mjs#mapData: has "f.importedBy.length >= 2"
lib/map.mjs#mapData: has "pruneSuggestions(model, undefined, { now: now * 1000 })"
lib/map.js#pruneView: has "Never reaches the agent"
lib/map.js#pruneView: has "Could be one page"
```

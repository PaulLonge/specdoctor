---
id: map-file
title: The map: one self-contained HTML file
status: built
summary: map writes .specdoctor/map.html: the data and the client inlined, no network, opens anywhere, a phone included.
area: map
code: [lib/map.mjs#mapData@2f9b9c09, lib/map.mjs#renderMap@930e76ef]
---
`mapData` turns the [[project-model]] into plain JSON (areas, pages with their facts and trust, files with importers and churn,
boundaries, this week, plan, prune (with the idle pages and merge candidates of [[prune]], from the usage counters), history, changes); `renderMap` inlines `lib/map.css`, `lib/map-place.js` (the pure placement and trace functions, [[map-labels]]), `lib/map.js` and the data (with `<`
escaped) into one file. `map --json` prints the data. The same HTML is what [[serve]] sends, with `live` set.

Each area carries its unresolved-import and unparsed-file counts; the area panel says so in plain text ([[unresolved-imports]]). Status is always a symbol and a word, never colour alone. Trust is not shown except one quiet "being re-checked" mark
([[decision-trust-not-a-lens]]).

```facts
lib/map.mjs#renderMap: has "u003c"
lib/map.mjs#renderMap: has "<noscript>This map needs JavaScript.</noscript>"
lib/map.mjs#renderMap: code-lacks "<script src="
lib/map.mjs#renderMap: has "map-place.js"
```

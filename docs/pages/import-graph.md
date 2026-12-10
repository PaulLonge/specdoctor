---
id: import-graph
title: The import graph
status: built
summary: Which file imports which, read with regexes by default, or with the project's own TypeScript and Python ast under parsers "auto".
area: model
code: [lib/project.mjs#importGraph@dfd056f5, lib/project.mjs#jsImports@7bac18bb, lib/project.mjs#pyImports@2e95b312, lib/project.mjs#resolveJs@cabddd15]
---
Read from JS/TS (`import`, `export ... from`, `require`, `import()`), Python, HTML (`<script src>`, `<link href>`) and CSS
(`@import`). Specifiers resolve relative paths, `.js` written for `.ts`, `index` files, tsconfig `paths`, configured `aliases` and
workspace package names. Unresolved imports keep `to: null` (packages, or a miss). `"parsers": "auto"` uses
`node_modules/typescript` and Python's `ast` when they are there, still with no install (see [[decision-optional-switches]]).

Limit: what is loaded by reading a file rather than importing it is invisible. Here `lib/map.mjs` reads `lib/map.js` and
`lib/map.css` with `fs`, so `lib/map.js` is listed in `entries` to keep it off Prune's "nothing imports this".

```facts
lib/project.mjs#importGraph: has "parser: used.length ? `auto: ${used.join(', ')}` : 'regex'"
docs/pages/specdoc.json: entries.0 = "lib/map.js"
```

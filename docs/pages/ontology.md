---
id: ontology
title: Types and typed relations
status: built
summary: Optional header keys: type, replaces, about, teaches/uses terms, an order key and switch flags, each with its own check.
area: core
code: [specdoc.mjs#termFindings@cbd284e8, specdoc.mjs#switchState@35f19c82]
---
All free text, no fixed lists.

- `type:` filters `list`, `pack` and `index`; `type: decision` pages are shown as "the decisions behind" a page on the map.
- `replaces:` resolves and stamps like links; WARN when an active page replaces one that is not retired.
- `about:` references a page without depending on it: exempt from the "links to a planned/retired page" warnings.
- `teaches:` / `uses:` are terms: WARN when a term is used but never taught, or used before (lower `order`) every teacher.
- `switch: NAME` reads a flag file the project generates (`switches` in specdoc.json) and warns when the status disagrees.

```facts
specdoc.mjs: has "const LIST_KEYS = ['links', 'replaces', 'about', 'code'];"
specdoc.mjs: has "const TERM_KEYS = ['teaches', 'uses'];"
specdoc.mjs#loadConfig: has "orderKey: 'order'"
```

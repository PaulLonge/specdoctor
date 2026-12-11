---
id: index-and-list
title: INDEX.md, list and index --json
status: built
summary: index writes a deterministic INDEX.md (one table per status); list and index --json give the same records to tools.
area: core
code: [specdoc.mjs#renderIndex@d0876bff, specdoc.mjs#pageRecords@d5442577]
---
`INDEX.md` is generated: a notice, then one table per status in a fixed order (sketch between built and planned), rows sorted by id. Because it is deterministic,
`check` compares it byte for byte and warns when it is out of date. `list` prints `id  status  title`, filtered by
`--status` / `--type`; `index --json` and `list --json` give records with the stale entries and fact results per page.

```facts
specdoc.mjs: has "const INDEX_ORDER = ['live', 'on-preview', 'built', 'sketch', 'planned', 'dropped', 'superseded'];"
```

---
id: pack
title: pack: hand a slice of the pages to someone
status: built
summary: pack joins named pages, and what they link to, into one standalone markdown file for another AI or a reviewer.
area: core
code: [specdoc.mjs#collectPack@71c413dc, specdoc.mjs#renderPack@95d6660b]
---
Named pages go in full; pages reached by links (to `--depth`, default 1) go in one "Also referenced" table. Headers are
stripped, `[[id]]` becomes the title in bold, history is left out. Retired pages pulled in only by a link are left out and
listed. Briefs (`briefs/<name>.md`) save a recipe with an Asking and a Questions section. `--since` adds what changed,
`--data` a data file, `--mermaid` a map, `--budget` refuses an over-size pack. Packs are regenerated, never committed.

```facts
specdoc.mjs: PACK_MARK = '<!-- specdoc pack'
specdoc.mjs#renderPack: has "1.35"
specdoc.mjs: BRIEFS_DIR = 'briefs'
```

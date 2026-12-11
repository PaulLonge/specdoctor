---
id: page-format
title: A page: header, statuses, body
status: built
summary: One markdown file per page under the pages root, a tiny key: value header, seven statuses, [[id]] links in the body.
area: core
code: [specdoc.mjs#parseHeader@72dc3640, specdoc.mjs#loadPages@a5ccece4, specdoc.mjs#proseOnly@1fcb2390, specdoc.mjs#bodyRefs@c2b2ccdd]
---
A page is `<id>.md` anywhere under the pages root (default `docs/pages`). The header sits between `---` lines: `key: value`, lists as
`[a, b]`, one pair of surrounding quotes stripped. It is not YAML on purpose: small enough to edit by hand and to diff.

Required: `id` (must equal the file name), `title`, `status`, `summary`. Statuses are a closed list (`sketch` for code still churning: [[sketch-status]]); anything else is an error.
Every `.md` under the root is a page except `INDEX.md`, `briefs/` and saved packs. History kept for humans but not for
reviewers goes between `<!-- history -->` markers and is left out of packs and the word count (`maxWords`, default 900).

Code is literal: `[[id]]`, history markers and `TODO`-style markers inside a fence or inline code are not read, so a page can
show the syntax (found writing these pages, fixed 10 Dec 2026).

Optional keys: see [[ontology]] (type, replaces, about, teaches/uses, switch), [[stamps]] (links, code) and `area`.

```facts
specdoc.mjs: has "export const STATUSES = ['planned', 'sketch', 'built', 'on-preview', 'live', 'dropped', 'superseded'];"
specdoc.mjs: has "const REQUIRED = ['id', 'title', 'status', 'summary'];"
specdoc.mjs: DEFAULT_ROOT = 'docs/pages'
specdoc.mjs#loadConfig: has "maxWords: 900"
specdoc.mjs: INDEX_FILE = 'INDEX.md'
specdoc.mjs#bodyRefs: has "proseOnly(body)"
```

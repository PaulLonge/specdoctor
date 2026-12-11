---
id: sketch-status
title: "status: sketch for code still churning"
status: built
summary: A sketch page may claim code but never owes a stamp; shown like planned; its facts are still checked.
area: core
links: [decision-owed-that-means-something@6ccd55df, page-format@7c83e8d4]
code: [specdoc.mjs#staleEntries@3ce3b4a4]
---
Experimental code changes every hour; a page that owes a re-read on each change teaches stamping without reading. `status: sketch`
says "this is still churning":

- It may claim code (`code:` entries, stamped or not), so the map, `which` and the hooks still bring it with its files.
- It never owes a stamp: no "changed since stamped", not in `stale`, never owed or blocking in the hooks, no "no stamps".
- Its facts are still checked; a failing one is a warning (an active page's is an error).
- In `INDEX.md` it sorts after built, before planned; the map shows it faint and dashed like planned, with its own mark.
- Progress in the overview counts it as not yet built.

When the code settles, set `built`, stamp and add facts. The rules block says when to use it, in one line under rule 1.

```facts
specdoc.mjs: has "export const STATUSES = ['planned', 'sketch', 'built', 'on-preview', 'live', 'dropped', 'superseded'];"
specdoc.mjs#staleEntries: has "if (p.status === 'sketch') return out;"
specdoc.mjs#check: has "else if (p.status === 'sketch' && !f.ok) add('warning', p, `fact fails:"
lib/map.js: has "var STATUS = ['live', 'on-preview', 'built', 'sketch', 'planned', 'dropped', 'superseded'];"
specdoc.mjs#RULES: has "`status: sketch`, which may claim code but is never owed a re-read."
```

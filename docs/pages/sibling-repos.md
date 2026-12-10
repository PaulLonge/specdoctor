---
id: sibling-repos
title: Sibling repos
status: built
summary: code:, link and fact paths may point outside the project root; a missing one is a warning, never an error.
area: core
code: [specdoc.mjs#isOutside@886a475b]
---
A path like `../other-repo/docs/DESIGN.md` is stamped and checked like any file. When it is missing (the sibling is not checked
out on this machine) it is a WARN `sibling not found`, `stamp` leaves the entry as it is, and the overview does not count its facts
as failing.

```facts
specdoc.mjs: has "sibling not found: "
specdoc.mjs#stampPages: has "(sibling not found, left as is)"
```

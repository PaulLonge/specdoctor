---
id: owed-relevance
title: "Is the change relevant? likely, unlikely, unknown"
status: built
summary: For an entry changed since stamped, the change since the stamp is diffed and its names and numbers matched against what the page states.
area: core
links: [decision-owed-that-means-something@6ccd55df, code-stamps@fe36897b]
code: [lib/relevance.mjs#pageVerdict@57338219, lib/relevance.mjs#entryVerdict@73e8668d, lib/relevance.mjs#baseFor@2fa228ce, lib/relevance.mjs#changedTerms@c9c3bbf4, lib/relevance.mjs#pageTerms@014c4c93]
---
A stale entry used to mean "go and re-read the whole page". Now each one gets a verdict, deterministic and with no model call:

- **The base**: the code as it was when stamped. Tried in turn: the page's last commit, the commit that wrote `target@stamp`
  into the page, `HEAD`; the first whose file (or anchor extent) hashes to the stamp wins and is cached by the
  hooks in `.specdoctor/stamp-bases.json` (check and stale only read it). None verifies: the first one found stands in. A folder entry uses `git diff` from the page's
  last commit.
- **What changed**: both sides as code lines ([[code-stamps]]: comments gone), common head and tail trimmed, lines on both sides
  dropped. Its terms: names (3+ characters, not keywords) and numbers (not 0 or 1) on one side more often than the other, plus the
  name each changed line declares or assigns; when only operators changed, every name on those lines.
- **What the page states**: backticked terms, code-looking names (`snake_case`, `camelCase`, `CONSTANT`, `a.b`, `name(`) and
  numbers in its summary and prose, and the terms of its facts.

Overlap: `likely` (naming the terms); none: `unlikely`; no git, no base, no changed lines, a linked page, or past the caps:
`unknown`. A page takes its strongest entry. `check` and `stale` add `(likely: ...)` or `(unlikely)`; unknown adds nothing.

```facts
lib/relevance.mjs: MAX_LINES = 400
lib/relevance.mjs: MAX_BYTES = 1024 * 1024
lib/relevance.mjs: MAX_ENTRIES = 40
lib/relevance.mjs: has "const RANK = { likely: 2, unknown: 1, unlikely: 0 };"
specdoc.mjs#check: has "changed since stamped${verdictNote(e) ? ` (${verdictNote(e)})` : ''}"
```

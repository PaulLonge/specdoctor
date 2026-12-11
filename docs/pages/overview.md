---
id: overview
title: The overview: one screen every session starts with
status: built
summary: overview prints 600 tokens at most: what the project is, progress and trust, its areas, what is owed and what is planned.
area: model
links: [decision-trust-not-a-lens@0bb30485, layered-overview@e33a8d57]
code: [lib/overview.mjs@3a6c3399]
---
The SessionStart hook loads it; other agents get it from the rules block (rule 11). **Progress** is how much of what is planned
exists (built, on-preview or live of all non-retired pages). **Trust** is how much of what exists is proved now: confirmed,
changed since stamped, wrong (a fact fails) or never proved. The project name comes from the origin remote (so a worktree is not
named after its branch), the line from `project.about`, `package.json` or the README. Code files owed a page leave out tests and a
vendored specdoctor (they are debt for nobody). One `Imports:` line follows the areas, only when unresolved imports or unparsed files
are a real share of the project ([[unresolved-imports]]); a clean project gets none. One `Usage:` line follows it, also only when it
matters: pages [[prune]] finds idle (once the counters are old enough), or most re-stamps changed nothing ([[usage]]). After
the Progress line, `Area pages: N of M written` while any area page is still a survey draft ([[cold-start]]).
How it stays one screen at any size (which areas get a line, the token budget) and `overview <area>`: [[layered-overview]].

```facts
lib/overview.mjs: has "OVERVIEW_MAX = { areas: 12, detail: 8, owed: 6, planned: 5,"
lib/overview.mjs#unclaimed: has "needsPage(model.config, model.exempt)"
lib/overview.mjs#importsLine: has "if (!unresolvedMatters && !unparsedMatters) return '';"
lib/overview.mjs#overviewAt: has "usageLine(model, tool, date.getTime())"
lib/overview.mjs#pageTrust: has "failing.length ? 'wrong' : stale.length ? 'changed'"
```

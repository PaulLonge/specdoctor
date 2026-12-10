---
id: overview
title: The overview: one screen every session starts with
status: built
summary: overview prints ~500 tokens: what the project is, progress and trust, each area, what is owed and what is planned.
area: model
links: [decision-trust-not-a-lens@0bb30485]
code: [lib/overview.mjs@dd0429ec]
---
The SessionStart hook loads it; other agents get it from the rules block (rule 11). **Progress** is how much of what is planned
exists (built, on-preview or live of all non-retired pages). **Trust** is how much of what exists is proved now: confirmed,
changed since stamped, wrong (a fact fails) or never proved. The project name comes from the origin remote (so a worktree is not
named after its branch), the line from `project.about`, `package.json` or the README.

```facts
lib/overview.mjs#overview: has "max = { areas: 12, owed: 6, planned: 5 }"
lib/overview.mjs#pageTrust: has "failing.length ? 'wrong' : stale.length ? 'changed'"
```

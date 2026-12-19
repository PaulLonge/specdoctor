---
id: index-merge-union
title: INDEX.md never conflicts on merge
status: planned
summary: setup marks the generated INDEX.md `merge=union` in .gitattributes, so branch merges never stop on it; check's stale-index warning says to regenerate.
area: core
links: [check]
---
Seen in stickfigure-lab, 19 Dec 2026: four parallel agent branches each regenerated `docs/pages/INDEX.md`, and every
merge into main stopped on a conflict in it, resolved by hand by taking one side and running `specdoc index`.
The file is generated, so its merge result never matters, only that the merge goes through.

Fix: `setup` (next to the LF line it already writes in `gitattributes()`) appends `<pages>/INDEX.md merge=union`.
`union` is built into git, so it needs no driver config and works in every clone and worktree. The merged file keeps
both sides' lines; `check` already warns "INDEX.md: out of date (run: specdoc index)", which the warning could extend
with "after a merge". Tested by hand in stickfigure-lab: a two-branch edit of the same INDEX line merged with exit 0.

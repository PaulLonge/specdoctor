---
id: stale-and-claim
title: stale, claim and unclaim
status: built
summary: stale is the re-reading list (with git diffs clipped to anchors); claim and unclaim edit a page's code: line for you.
area: core
links: [stamps@fcc715b8]
code: [specdoc.mjs#stalePages@9089f895, specdoc.mjs#entryDiff@d0079a2a, specdoc.mjs#editClaims@0fde7cd0]
---
`stale` lists every page with entries changed since stamped. With `--since <ref|date>` each changed file is followed by its
git diff, clipped to the anchor's current lines for `path#name` entries. In git each entry also shows its verdict,
`(likely: ...)` or `(unlikely)`, and `--json` carries `verdict` and `terms` per page and entry ([[owed-relevance]]). Always exit 0.

`claim <id> <entry>...` adds entries to the `code:` line (stamped when they resolve, line endings kept) so nobody scripts header
edits; `unclaim` removes them. Rule 3 of the rules block: claim the one or two symbols a page is about, not every function it
mentions.

```facts
specdoc.mjs: has "claim <id> <entry>... | unclaim <id> <entry>..."
```

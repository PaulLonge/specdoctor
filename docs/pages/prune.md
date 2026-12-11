---
id: prune
title: "specdoc prune: pages to drop or merge"
status: built
summary: Read-only suggestions from the usage counters: pages never delivered or owed for N days (default 42), and small pages in one area that arrive together or sit side by side.
area: model
links: [usage-counters@a888231e]
code: [lib/usage.mjs#pruneSuggestions@6c2bef65, lib/usage.mjs#pruneText@8a49562c]
---
`specdoc prune [--days N] [--json]` changes nothing; it lists leads.

**Idle pages**: built or live pages that claim code (not decisions), were neither delivered nor owed in the last N days, and whose
page file did not change in that time either (git; without git that check is skipped). Pages that claim no code are never
delivered by the hooks, so they are counted but not judged. If the counters are younger than N days it says so and suggests
nothing idle: a week of data says nothing.

**Merge candidates**: two small pages (under 150 words each, under 300 together) in the same area, not decisions or area pages,
for one of three reasons, strongest first: delivered together in at least 3 sessions and in most of the sessions the rarer one
arrived; the same claim (file and anchor); or whole files side by side in one folder. Anchors of one big file are separate things
on purpose, so they pair only by co-reads. At most 10 are listed, with the total.

The map's **Prune** lens shows the same two lists ([[map-lenses]]).

```facts
lib/usage.mjs: PRUNE_DAYS = 42
lib/usage.mjs: SMALL_WORDS = 150
lib/usage.mjs: MERGED_WORDS = 300
lib/usage.mjs#pruneSuggestions: has "both >= 3 && fewer && both / fewer >= 0.6"
lib/usage.mjs#pruneSuggestions: has "max = 10"
lib/usage.mjs#pruneText: has "Suggestions only: nothing was changed."
lib/cli.mjs#runV6: has "if (command === 'prune')"
```

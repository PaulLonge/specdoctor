---
id: prune
title: "specdoc prune: pages to drop or merge"
status: planned
summary: Read-only suggestions from the usage counters: pages never delivered or owed for N days (default 42), and small pages in one area that arrive together or claim the same folder.
area: commands
links: [usage-counters]
---
`specdoc prune [--days N] [--json]` changes nothing; it lists leads.

**Idle pages**: built or live pages that claim code, were never delivered and never owed in the last N days, and whose page file
did not change in that time either. Pages that claim no code (decisions, rules) are never delivered by the hooks, so they are
not judged. If the counters are younger than N days, it says so and suggests nothing idle: a week of data says nothing.

**Merge candidates**: two small pages (under 150 words each, under 300 together) in the same area, not decisions, that either
are usually delivered together (co-read in at least 3 sessions and in most of the sessions either arrives), claim the same file,
or claim files in the same folder. Strongest first, at most 10.

The map's **Prune** lens shows the same two lists ([[map-lenses]]).

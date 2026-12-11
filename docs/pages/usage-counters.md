---
id: usage-counters
title: Usage counters that outlive the trail
status: planned
summary: .specdoctor/usage.json counts, per page, how often it reached the agent, was owed and was stamped (and whether the stamp changed the page), plus which pages arrive together.
area: live
links: [trail]
---
The [[trail]] keeps only the last 1000 lines, so it cannot say which pages are used over weeks. Every event appended with
`pages` also updates `.specdoctor/usage.json` (local, gitignored like the rest of `.specdoctor/`):

- per page: **delivered** (a `read`, `edit`, `create` or `start` event named it), last delivered, **owed**, last owed, **stamps**,
  stamps with `pageChanged: false` (**unchanged**) and `true`, and **auto** stamps (`auto: true`). Events without those fields
  count as unknown, never as either.
- per pair of pages delivered in the same session: a **co-read** count, keeping the top pairs only.
- `since`: when counting began, so readers know how much data there is.

Delivered and owed count once per page per session (a file read ten times in a session is one delivery). Events with no session
(a `stamp` from the command line) count every time. Only the last sessions are remembered for that.

Cost: one small JSON read and write per event that names pages (other events cost nothing more). It never throws: a hook must
stay fast and silent. A corrupt file starts over.

What delivered means: the page claims a file the agent read or edited, with hooks on. Pages read any other way (opening the page
file by hand, a pack) are not counted. At hooks level `observe` pages are not shown to the agent, but still counted.

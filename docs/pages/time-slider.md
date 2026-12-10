---
id: time-slider
title: The time slider
status: built
summary: Under the map, a slider (and play) shows each page's status at up to 24 points in git history; pages not yet written are faded.
area: map
code: [lib/history.mjs#historySamples@27fe41f8, lib/map.js#atTime@0312c53b]
---
`historySamples` picks up to 24 commits spread evenly in time from the first commit touching the pages root to HEAD, reads each
tree with one `git ls-tree` and all page blobs with one `git cat-file --batch`, and records each page's status and each area's file
count. Sampling stops after about 2.5 s (at least two samples). Outside git, or with under 2 commits, there is no slider;
`"map": { "history": false }` turns it off. Play steps every 700 ms.

Differs from PLAN-v7 part 7, which said weekly samples and "the commit where a boundary broke": samples are even in time, and
boundaries are not replayed.

```facts
lib/history.mjs#historySamples: has "max = 24, budgetMs = 2500"
lib/history.mjs#historySamples: has "commits.length < 2"
lib/map.js#initZoom: has "}, 700);"
```

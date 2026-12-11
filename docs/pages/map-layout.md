---
id: map-layout
title: The layered layout
status: built
summary: Areas laid out as a layered (Sugiyama) graph: an area above what it uses, implied links hidden, crossings minimised, long links routed.
area: map
code: [lib/map.js#layout@5e04fee4]
---
Built after Paul called the earlier straight lines "a mess" (10 Dec 2026, as recorded in `.claude/STATE.md`). Steps: break
cycles (a link that closes one is drawn red), hide links implied by others (a uses c is implied by a uses b uses c; shown dotted
when either end is selected), give each area a layer, order each layer by sweeps to cut crossings, route long links through
dummy points in the gaps, spread link ends along each box. Each area box holds its pages as cards (240 x 230) in a near-square
grid; arrows thicken with the import count.

```facts
lib/map.js: has "var CW = 240, CH = 230, GAP = 16, PAD = 24, HEAD = 64;"
lib/map.js#layout: has "function crossings()"
lib/map.js#layout: has "function sweep(rk, ref)"
```

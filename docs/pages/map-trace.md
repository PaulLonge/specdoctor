---
id: map-trace
title: Trace and neighbours
status: built
summary: Tap or hover an area or page: what it uses in the accent colour, what uses it in a second colour, the rest faded; the panel lists both as chips that fly there.
area: map
links: [map-zoom@7d72db83, map-labels@884782b4]
code: [lib/map-place.js#traceSets@9d7d9c28, lib/map-place.js#traceEdge@4bcf5c63, lib/map.js#traceFor@4452be74, lib/map.js#applyTrace@8ffda800, lib/map.js#relChips@cf3c89f4, lib/map-place.js#liftTrace@a2b9d3d1]
---
Direction without a legend: links out (what it uses) in the accent colour, links in (what uses it) in teal (`--trace-in`, set in
every skin), and the neighbours' names get a bar in the same colour on the side facing the drawing. One hop is full strength, two
hops at half, the rest dimmed. A mouse pointing at a box previews the trace after a short pause when nothing is selected; a tap
selects. Zoomed out, a tap frames the thing and its one-hop neighbours in the room the panel leaves (above it on a phone, beside
it on a wide screen) and stays zoomed out so the trace reads whole.

The panel lists **Uses** and **Used by** as chips (eight shown, "+n more" opens the rest); a chip flies the camera to that
neighbour and selects it. Pages trace through `uses`/`usedBy` (their files' imports, from the model), areas through the area
graph, files through their imports; a page or file trace is lifted to areas for the links. `What breaks?` (the transitive
importers, [[map-zoom]]) is unchanged and fades its own way.

Idea and the 1-hop/2-hop tiers from SeeCode's viewer (SeeCode, MIT, Aryanutkarsh), read in `docs/research/RESEARCH-seecode.md`;
no code copied.

```facts
lib/map.js#traceFor: has "MapPlace.traceSets(sel.id, usesA, usedByA, 2)"
lib/map.js#draw: has "MapPlace.traceEdge(trace.areas, e.a, e.b)"
lib/map-place.js#traceEdge: has "t.out[b] === t.out[a] + 1"
lib/map.js#hover: has "motion ? 90 : 0"
lib/map.js#relChips: has "list.length > 9 ? list.length - 8 : 0"
lib/map.js#frameTrace: has "Math.min(.41, want)"
lib/map.css: has ".zoom.focus .zedges path.on.in { stroke: var(--trace-in); }"
lib/map.css: has ".zoom.tracing:not(.blasting) .zbox.tr-dim, .zoom.tracing:not(.blasting) .zc.tr-dim { opacity: .3; }"
```

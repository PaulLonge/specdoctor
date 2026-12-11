---
id: map-zoom
title: Continuous zoom, find and blast radius
status: built
summary: One canvas: pinch or scroll to zoom from areas to pages to files and facts; find flies to a result; What breaks? lights importers.
area: map
links: [map-layout@bd23e3b3]
code: [lib/map.js#initZoom@7ed93746, lib/map.js#blast@5b55498d]
---
Three levels of detail by scale: below 0.42 the areas as boxes with names (in the box, or in a gutter, [[map-labels]]), below 1
page titles, above that each page's summary, files and facts. Zoom runs from half the fit scale to 4x. Drag pans; double-tap
zooms in 2.5x, or back to fit once past 2.5x; keys `+ - 0` and arrows (arrows step the selection when there is one,
[[map-keys]]); full screen. **Find on the map** searches areas, pages and files and flies there. A tap traces what the thing uses
and what uses it ([[map-trace]]).

**What breaks?** on a page, area or file lights everything whose code imports it, directly (solid) or through others (dashed),
and fades the rest, with a count. An importer outside the map's files (a test, say) is skipped: it used to throw.
The panel of a selected area adds a plain line ("N imports could not be resolved, M files not parsed") when either is nonzero ([[unresolved-imports]]).

Differs from PLAN-v7 part 1: it said double-tap to fit, and a deepest level showing a file's symbols beside the page's sentence;
neither is built that way (double-tap fits only when already zoomed in; no symbols level).

```facts
lib/map.js#draw: has "cam.s < .42 ? 0 : cam.s < 1 ? 1 : 2"
lib/map.js#clampS: has "Math.max(fitCam.s * .5, Math.min(4, s))"
lib/map.js#initZoom.up: has "now - lastTap.t < 320"
lib/map.js#initZoom.up: has "zoomAt(2.5, p[0], p[1])"
```

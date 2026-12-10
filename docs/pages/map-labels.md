---
id: map-labels
title: Gutter labels: every area named when zoomed out
status: built
summary: Zoomed out, an area name that does not fit in its box goes to a left or right gutter, stacked by height with a leader line to its box.
area: map
links: [map-zoom@7d72db83, map-layout@bd23e3b3]
code: [lib/map-place.js#placeLabels@5bf11530, lib/map-place.js#stackLabels@bcf8c915, lib/map.js#gutterW@c4b3d55e, lib/map.js#measureGutter@89cef171]
---
The fix for the phone: at 412 px a 25-area map hid most area names (a name was dropped when its box was too narrow or it hit an
earlier name). Now, at the zoomed-out level, a name that fits inside its box stays there; every other name goes to the gutter on
its box's side, sorted by height and pushed apart the least distance that stops them overlapping (`stackLabels`, pooling
adjacent violators as the layout does for x), wrapped at hyphens and slashes rather than cut, with a thin leader line ending in a
dot on its box. A side that cannot hold its names hands the ones nearest the middle to the other side. The fitted view and the
map's height leave room for the gutters when they are needed; on a wide screen the gutters sit next to the drawing. In 3D the
same placement runs on the projected boxes (names always in the gutters there), and the floor key shares the left gutter
([[map-3d]]). Zoomed in past the first level, names are in the boxes as before.

Checked in headless Chrome on x-algorithm (25 areas), Victory Road Daily (34) and these pages (7), at 412 and 1200 wide:
every area named, no two names overlapping, none cut. The placement is pure (`lib/map-place.js`) and tested in `map.test.mjs`.

```facts
lib/map.js#initZoom: has "var GUT_MIN = 96, GUT_MAX = 210"
lib/map.js#gutterW: has "vp.clientWidth * .3"
lib/map.js#needGutter: has "s < .42"
lib/map-place.js#placeLabels: has "b.w >= b.fw + 12 && b.h >= 22"
lib/map.js#draw: has "top: 52, gl: gw, gr: gw"
lib/map.js#draw: code-lacks "taken.push"
lib/map.css: has ".zlabel.gut span { display: none; }"
```

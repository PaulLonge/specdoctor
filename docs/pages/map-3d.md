---
id: map-3d
title: 3D floors (dropped)
status: dropped
summary: Dropped 11 Dec 2026 (see decision-drop-3d-and-skins). It was: the 3D button tilts the layered map into floors, one per dependency layer: an arrow pointing up a floor is visible at a glance.
area: map
links: [map-layout@bd23e3b3]
---
CSS 3D transforms, no library. Each layer is a floor 150 px above the next (the top layer highest); the world turns in to a 52 degree
tilt and -28 degree turn, and drag turns and tilts it (tilt 0 to 75 degrees; shift-drag moves). Links and names are drawn flat on
top and projected with the same matrix and perspective so they stay on their boxes. Turning off returns to the flat fit.

**Floor key** (11 Dec 2026): in 3D the left gutter holds one label per floor ("Floor 1 top", ..., "Floor n base", with its area
count), level with the floor's leftmost projected corner and joined to it by a dashed guide, so a turned view still says which
layer is which. Area names go to the gutters too, stacked with the floor labels ([[map-labels]]); the 3D fit leaves room for both.

```facts
lib/map.js#layout: has "var FLOOR = 150"
lib/map.js#initZoom: has "var to = { ax: 52, az: -28 }"
lib/map.js#initZoom: has "Math.max(0, Math.min(75, d3.ax"
lib/map.js#initZoom: has "PERSP = 2200"
lib/map.js#initZoom: has "'<b>Floor ' + (r + 1)"
lib/map.js#draw: has "fixed.push({ side: 'left', id: f.id"
lib/map.js#fit3: has "(vp.clientWidth - 2 * gutterW()) / bw"
lib/map.css: has ".zleads path.guide { stroke-dasharray: 3 3;"
```

---
id: map-3d
title: 3D floors
status: built
summary: The 3D button tilts the layered map into floors, one per dependency layer: an arrow pointing up a floor is visible at a glance.
area: map
links: [map-layout@bd23e3b3]
code: [lib/map.js#setFloors@f66c94cb, lib/map.js#fit3@72f66439]
---
CSS 3D transforms, no library. Each layer is a floor 150 px above the next (the top layer highest); the world turns in to a 52 degree
tilt and -28 degree turn, and drag turns and tilts it (tilt 0 to 75 degrees; shift-drag moves). Links and names are drawn flat on
top and projected with the same matrix and perspective so they stay on their boxes. Turning off returns to the flat fit.

```facts
lib/map.js#layout: has "var FLOOR = 150"
lib/map.js#initZoom: has "var to = { ax: 52, az: -28 }"
lib/map.js#initZoom: has "Math.max(0, Math.min(75, d3.ax"
lib/map.js#initZoom: has "PERSP = 2200"
```

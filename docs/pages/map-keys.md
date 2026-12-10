---
id: map-keys
title: Keyboard, status line and deep links
status: built
summary: Esc unwinds one mode at a time; arrow keys step to a neighbouring area; a status line says what is selected; #focus= links open on it.
area: map
links: [map-trace@2691b4ab]
code: [lib/map-place.js#stepTo@87fd4094, lib/map.js#writeFocus@fbdeebb5, lib/map.js#parseFocus@ad63ad69, lib/map.js#say@381d2708]
---
Esc unwinds in order: the needs picker, then What breaks?, then the selection (and its panel); only when the map has nothing
left does Esc fall through to the page (menu, search). With an area or page selected and the map focused, the arrow keys move
the selection to a neighbour (`stepTo`: up to something that uses it, down to something it uses, nearest in x; left and right
to the next box on the same row) and fly there; with nothing selected they pan as before. An aria-live line under the map says
what is selected and what it uses and is used by (or "Nothing to the right."). The selection is written to the address as
`#focus=<area or page>` (prefixed `area:`, `page:` or `file:` when needed) with `history.replaceState`, so no history entries;
opening such a link selects it and flies there. Two-finger pinch is unchanged.

Esc order, the status line and deep links follow SeeCode's viewer (SeeCode, MIT, Aryanutkarsh); arrow keys to neighbours are
ours. Checked in headless Chrome: a `#focus=phoenix` link, down, up, right, What breaks?, then Esc three times.

```facts
lib/map.js#initZoom: has "if (state.sel && state.blasting) { select(state.sel, false); return true; }"
lib/map.js#writeFocus: has "history.replaceState"
lib/map.js#parseFocus: has "/^#focus=(.+)$/"
lib/map.js#initZoom: has "MapPlace.stepTo(s0.id, dir, pos"
lib/map.js#zoomMap: has "zstatus"
lib/map.js#zoomMap: has "aria-live"
```

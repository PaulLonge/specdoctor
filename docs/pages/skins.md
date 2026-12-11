---
id: skins
title: Skins
status: built
summary: Two CSS-only skins, paper (default) and night; motion follows reduce motion and has an off switch; a removed skin name falls back to paper with a warning.
area: map
code: [lib/map.css@6c4d417a, lib/map.mjs#SKINS@bfe197bf]
---
`--skin`, `"map": { "skin": ... }` or the Aa menu. Skins change colours and type only, never layout, and every status carries a symbol
and a word, never colour alone. Each skin also sets `--trace-in`, the second colour of the trace ([[map-trace]]).

Terminal, amber and blueprint were dropped on 11 Dec 2026 ([[decision-drop-3d-and-skins]]; before that see [[decision-map-look]]).
Asking for one, or for any unknown name, writes a warning to stderr and uses paper, so an old config or script keeps working. A saved
browser choice that no longer exists falls back to the page's own skin.

```facts
lib/map.mjs: has "paper: 'Paper: warm light, ink and pencil',"
lib/map.mjs: has "night: 'Night: dark slate, quiet colour',"
lib/map.mjs: lacks "blueprint:"
lib/map.mjs: lacks "amber:"
lib/map.mjs: lacks "terminal:"
lib/map.css: lacks "data-skin=\"blueprint\""
lib/map.css: lacks "flicker"
lib/map.css: has "@media (prefers-reduced-motion: reduce)"
lib/cli.mjs#runV6: has "using paper"
```

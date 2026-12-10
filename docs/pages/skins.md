---
id: skins
title: Skins
status: built
summary: Five CSS-only skins (paper, night, terminal, amber, blueprint); effects follow reduce motion and have an off switch.
area: map
code: [lib/map.css@0ce935c6, lib/map.mjs#SKINS@8822c17e]
---
`--skin`, `"map": { "skin": ... }` or the Aa menu. Skins change colours, type and effects only, never layout, and because a
one-colour skin cannot show green against red, every status carries a symbol and a word. The CRT flicker of terminal and amber runs
only with effects on and never under "reduce motion".

Since v7 the default look is the plain one (paper, system fonts); see [[decision-map-look]]. Each skin also sets `--trace-in`,
the second colour of the trace ([[map-trace]]), so "uses" and "used by" differ in every skin.

```facts
lib/map.mjs: has "paper: 'Paper: warm light, ink and pencil',"
lib/map.mjs: has "blueprint: 'Blueprint: white lines on drafting blue',"
lib/map.css: has "@media (prefers-reduced-motion: reduce)"
lib/map.css: has "[data-effects=\"on\"] #app"
```

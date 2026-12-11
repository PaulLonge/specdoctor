---
id: decision-drop-3d-and-skins
title: Decision: drop the 3D view and three skins
status: live
summary: The 3D map view and the terminal, amber and blueprint skins are gone (paper and night stay); decisions-from-chat, the inbox and the time slider stay but are no longer pitched.
type: decision
about: [map-3d@1d2dba07, skins@44c17b61, decision-map-look@8d54f2e0]
---
> "Agreed on drops" (Paul, 11 Dec 2026, in chat, answering "Should I drop the 3D view and the three extra skins ... ?")

The recommendation he agreed to: drop the 3D map view and the terminal, amber and blueprint skins (keep paper and night); and stop
advertising decisions-from-chat, the comments inbox and the time slider in the README's pitch (their code stays, and they stay
documented in the reference).

Why: upkeep cost, and they were look rather than help. The outside review in [[decision-adoption-first]] said to stop building
sideways, and his rule is plain, readable tool UIs over ornate themes ([[decision-map-look]]).

A removed skin name in `--skin` or `"map": { "skin": ... }` does not fail: it warns and falls back to paper, so existing configs
keep working. See [[skins]]; the old view is the dropped page [[map-3d]].

```facts
lib/map.mjs: lacks "terminal:"
lib/map.js: code-lacks "setFloors"
lib/cli.mjs#runV6: has "using paper"
```

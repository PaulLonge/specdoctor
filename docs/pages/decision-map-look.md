---
id: decision-map-look
title: Decision: the map's look
status: live
summary: Skins for style (10 Dec), then v7: plain and readable, the contour redesign dropped; effort on what the map does; since 11 Dec only paper and night remain.
type: decision
about: [skins@44c17b61]
---
> "I didn't mean use game ideas I just meant in colouring and style. We should design it in the way that works best"

> "Yeah several skins to choose from or built custom each time could be fun." (Paul, 10 Dec 2026, both in `docs/PLAN-v6.md`)

Later the same day `docs/PLAN-v7.md` records the v7 call: simple and readable, the plain v6 boxes and cards with system fonts;
the contour/survey redesign (837e2a1) dropped. Of the five skins, three (terminal, amber, blueprint) were dropped on 11 Dec 2026 ([[decision-drop-3d-and-skins]]); paper and night stay, paper by default, see [[skins]].

```facts
lib/cli.mjs#runV6: has "opts.skin || config.map.skin || 'paper'"
```

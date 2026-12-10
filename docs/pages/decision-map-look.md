---
id: decision-map-look
title: Decision: the map's look
status: live
summary: Skins for style (10 Dec), then v7: plain and readable, the contour redesign dropped; effort on what the map does.
type: decision
about: [skins@007438d8]
---
> "I didn't mean use game ideas I just meant in colouring and style. We should design it in the way that works best"

> "Yeah several skins to choose from or built custom each time could be fun." (Paul, 10 Dec 2026, both in `docs/PLAN-v6.md`)

Later the same day `docs/PLAN-v7.md` records the v7 call: simple and readable, the plain v6 boxes and cards with system fonts;
the contour/survey redesign (837e2a1) dropped. The five [[skins]] stay, paper by default.

```facts
lib/cli.mjs#runV6: has "opts.skin || config.map.skin || 'paper'"
```

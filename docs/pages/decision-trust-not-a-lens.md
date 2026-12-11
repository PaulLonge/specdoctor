---
id: decision-trust-not-a-lens
title: Decision: trust is specdoctor's business, not the reader's
status: live
summary: The map does not show trust states; one quiet "being re-checked" mark is all a reader sees.
type: decision
about: [map-file@8a5c3275, overview@53dc8e35]
---
> "Isn't that just for specdoctor like you shouldn't see it failing" (Paul, 10 Dec 2026, `docs/PLAN-v6.md`)

Trust (confirmed, changed, wrong, owed) stays in the [[overview]] and `check`, for the agent. On the map a page not confirmed
right now carries one "being re-checked" mark ([[map-file]]).

```facts
lib/map.mjs#mapData: has "recheck: !!t && t.state !== 'confirmed'"
```

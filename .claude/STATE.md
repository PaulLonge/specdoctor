# specdoctor: work state

**What this is:** the design-pages tool ("spec doctor"): small design pages with a status, checked against the code. Moved out of
victory-road-daily on 10 Dec 2026 (v5.1 from origin/road-slice 95dbbecb; history of v1-v5 is in that repo's git log, `tools/specdoc/`
and `packages/road/docs/specdoc/`). Name chosen by Paul 10 Dec: **specdoctor** (repo/package); the file is still `specdoc.mjs`.

## Now
- v6 built (10 Dec): all seven parts of docs/PLAN-v6.md: overview, areas + boundary facts, hooks (session start, pages on read,
  owed on edit, Stop), survey/suggest, decisions from chat, llm/parsers switches, the map (4 lenses, 5 skins). 110 tests pass.
- First trial runs (scratch copies, repos untouched): hoophex survey 34 pages, 0 errors, map 111 KB; axisless survey 42 pages,
  overview ~330 tokens, hook on read ~0.1s, map ~1s.

- Map redesigned 10 Dec (837e2a1): Explore opens on a contour map of the areas; paper skin is a survey sheet (design ref:
  The Gallery rooms isohel, kessler, betonbrut). Fonts embedded from lib/fonts (OFL).

## Next
1. Map: Paul (10 Dec) wants the simple readable look back (not contours), plus pinch-to-zoom, 3D view; discussing the
   "dream vision" (continuous zoom, live agent trail, time slider, blast radius, plan-by-touch) before building.
2. VRD: v6 done on wip/specdoc-v6-main (63a0b14) and wip/specdoc-v6-road (c65f63d), not landed: both branches already
   fail unrelated tests (main: tests/debut-variety.test.ts x2; road-slice: packages/road/tests/tokens.test.ts x1).
   Landing = merging with a red check: needs Paul's OK. Both copies also carry the typedEquals fix (now upstream, a616b23).
3. gymlog: v6 on main (60dc830). Re-copy the tool after the map rework (picks up a616b23's fixes too).
4. Publish: held: commit author lines carry Paul's personal Gmail; rewrite to noreply first needs his OK. No LICENSE yet.
5. Token trial.

## Copies in other repos (not yet pointed here)
- victory-road-daily: `tools/specdoc/` v4 on main (the show), v5.1 on road-slice (the Road).
- gymlog: v5.1 on main.

## Active branches / worktrees
- main only.

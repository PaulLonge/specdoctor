# specdoctor: work state

**What this is:** the design-pages tool ("spec doctor"): small design pages with a status, checked against the code. Moved out of
victory-road-daily on 10 Dec 2026 (v5.1 from origin/road-slice 95dbbecb; history of v1-v5 is in that repo's git log, `tools/specdoc/`
and `packages/road/docs/specdoc/`). Name chosen by Paul 10 Dec: **specdoctor** (repo/package); the file is still `specdoc.mjs`.

## Now
- v6 built (10 Dec): all seven parts of docs/PLAN-v6.md: overview, areas + boundary facts, hooks (session start, pages on read,
  owed on edit, Stop), survey/suggest, decisions from chat, llm/parsers switches, the map (4 lenses, 5 skins). 110 tests pass.
- First trial runs (scratch copies, repos untouched): hoophex survey 34 pages, 0 errors, map 111 KB; axisless survey 42 pages,
  overview ~330 tokens, hook on read ~0.1s, map ~1s.

## Next
1. Token trial: headless sessions on axisless/Hoop Hex with and without pages; report.
2. Ask Paul: point VRD and gymlog copies here (replace tools/specdoc with specdoc.mjs + lib/); publish (repo is private).
3. Map polish from Paul's look at it on his phone.

## Copies in other repos (not yet pointed here)
- victory-road-daily: `tools/specdoc/` v4 on main (the show), v5.1 on road-slice (the Road).
- gymlog: v5.1 on main.

## Active branches / worktrees
- main only.

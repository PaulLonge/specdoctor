# specdoctor: work state

**What this is:** the design-pages tool ("spec doctor"): small design pages with a status, checked against the code. Moved out of
victory-road-daily on 10 Dec 2026 (v5.1 from origin/road-slice 95dbbecb; history of v1-v5 is in that repo's git log). Name chosen by
Paul 10 Dec: **specdoctor** (repo/package); the file is still `specdoc.mjs`.

## Now
- v7 (docs/PLAN-v7.md) built end to end, 10 Dec, 134 tests pass (main 33671e3):
  - step 1: plain map back, zoomable (pinch/scroll, LOD, find, full screen), blast radius; layered graph layout (Sugiyama:
    transitive reduction, crossing minimisation, routed links, cycle links red) after Paul called the old lines "a mess".
  - step 2: `specdoc serve` (127.0.0.1:4317, SSE reload/trail/comments), trail in `.specdoctor/trail.jsonl` from the hooks.
  - step 3: comments inbox (`comment/comments/answer/close`, delivered by PostToolUse + UserPromptSubmit, owed at Stop), Ask now.
  - step 4: plan by long-press (area -> planned page, page -> needs link), 3D floors, time slider (git history), This change.
  - Verified in headless Chrome: VRD + gymlog maps at 412 and 1200 wide; live loop on a fixture (trail glow, send + answer thread,
    plan, needs written stamped, check clean).
- Copies on 33671e3: gymlog main (6aba73a), VRD main (2917d4c3), VRD road-slice (7b657cbc). Their specdoc hooks stay OFF
  (Paul's call, per their STATE); `init --hooks` would add the whole set.

## Next
0. v7.test.mjs "serve (CLI): starts on a free port" flaked once in gymlog's copy (empty stdout; passed on rerun). Harden it.
1. Tidy: two "changes since base" functions (lib/history.mjs `changesSince` for the map, lib/changes.mjs `changesAgainst` for
   /api/changes); fold into one.
2. Serve on the phone: binds 127.0.0.1 only; reaching it from the phone needs a tunnel or a LAN opt-in flag (not built; security call).
3. Publish: held: commit author lines carry Paul's personal Gmail; rewrite to noreply first needs his OK. No LICENSE yet.
4. Token trial.

## Active branches / worktrees
- main; session worktree `.claude/worktrees/v6` (branch worktree-v6, = main).

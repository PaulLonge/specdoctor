# specdoctor: work state

**What this is:** the design-pages tool ("spec doctor"): small design pages with a status, checked against the code. Moved out of
victory-road-daily on 10 Dec 2026 (v5.1 from origin/road-slice 95dbbecb; history of v1-v5 is in that repo's git log). Name chosen by
Paul 10 Dec: **specdoctor** (repo/package); the file is still `specdoc.mjs`.

## Now
- Import graph for Rust, Java/Scala/Kotlin, Go, C/C++ (10 Dec, `lib/langs.mjs`, regex + one index per graph; 145 tests). Tried on
  xai-org/x-algorithm (2,454 files): graph 1.7 s, map 4.8 s; Rust `crate::/self::/super::` 100% resolved, JVM imports into project
  packages 94.6% (excl. generated thrift; the misses are types absent from the published repo); area graph 25 areas / 11 edges (was
  20 / 1). Map at 412px: every area named since map v8 (gutter labels, map-labels page).
- specdoctor has its own pages (dogfooding, 10 Dec): `docs/pages/`, 44 pages (36 built, 8 live decisions), 7 areas in
  `docs/pages/specdoc.json`, coverage 16/16 files, `check` clean and run by the tests ("specdoctor's own pages check clean"),
  rules block in the new `CLAUDE.md`. Tool bugs found and fixed (139 tests): coverage `src` could not name a file; areas naming
  files printed as `file/`; `[[id]]`/history/TODO markers inside inline code or fences were read as syntax; the static map's
  "needs" note named a nonexistent `specdoc link` command; init did not gitignore `.specdoctor/` (the first `stamp` left it untracked).
- Doc vs code disagreements (pages say which is right; nothing changed in the docs):
  - PLAN-v7 part 6: "drag page to page" is long-press then tap; "lasso a region" not built; serve writes pages directly and runs
    only `index` through the CLI, not "through the CLI, so checks run".
  - PLAN-v7 part 7: time slider samples evenly in time (up to 24), not weekly; "the commit where a boundary broke" not built.
  - PLAN-v7 part 1: double-tap zooms in (fit only when already zoomed in), not "double-tap to fit"; no symbols zoom level.
  - PLAN-v7 part 5: artifact comments and "a comment can become a decision page" not built. Part 9: no side-by-side view.
  - PLAN-v6 part 3: no PreToolUse hook (PostToolUse only); "overview regenerated on every check" is not so (on demand);
    optional tree-sitter install not built.
  - README (not edited: someone else was editing it): "init --hooks merges three hooks" (four since v7); folder stamps also skip
    `__pycache__`; init now adds `.specdoctor/` to `.gitignore`; coverage `src` may name files; code in pages is literal.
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
3. Published 10 Dec: MIT licence, repo public. History rewritten to Paul's chosen address (main e85c027 onward). The main
   checkout (repo root, not this worktree) still has the pre-rewrite main: `git fetch; git reset --hard origin/main` there.
4. Token trial done 10 Dec (VRD, 3 questions x pages/code-only, Sonnet subagents): all correct; with pages 341k tokens/17 steps/62s vs
   380k/23/114s; pages also surfaced decisions and open questions. One run each: indicative only.
5. Roll-out done 10 Dec, hooks off in all three: hoophex master dc88cb8 (34 pages, 93%, rulebook/engine disagreements in its STATE),
   guest-star main 56df9bb (43 pages, risk areas only ~6%, deployed OK), axisless master d4f22e43 (55 pages, 98.9%).
   Their vendored copies predate the upstream fixes below (README test skip, no baked model id, __pycache__ skip).

6. Public trial IN PROGRESS (started 10 Dec): forks PaulLonge/fastify and PaulLonge/x-algorithm, pages on branch `specdoctor` of each.
   10 questions per repo written from code before pages exist (answer keys held outside the repos until the runs finish);
   each question x3 with pages and x3 code-only (Sonnet agents, 120 runs), graded against the key. Publish questions, keys, raw
   numbers under docs/trial/ and lead the README with the result.

7. OVERNIGHT 10-11 Dec (Paul authorized): (a) DONE: pages on branch `specdoctor` of both forks (fastify f234c28: 56 pages,
   311 facts, 100%; x-algorithm bba45ef: 140 pages, 876 facts, 92%; check clean on both, forks' main untouched).
   (b) fastify 60 runs + 3 null baselines DONE, blind Opus grading running; x-algorithm runs in progress (30/60 at 04:30).
   Then publish docs/trial/ + README. Method notes to carry: X6 hint given to the x-algorithm page writer; fastify pages carry a
   Fable trailer; answers citing pages can't be fully blinded. (c) DONE (docs/research/). Tool bugs found by both page writers
   (~20: anchors on prototype/module.exports forms, single-line facts, word count incl. facts, init guesses, EPIPE...) = next round.
   (d) DONE 11 Dec, map v8: gutter labels, directional trace
   (1/2 hops), 3D floor key, uses/used-by chips, Esc unwind, arrow keys, status line, #focus= links (pages map-labels,
   map-trace, map-keys; 156 tests). Later round, not started: route player, layout lint (RESEARCH-seecode.md). Morning report.

## Active branches / worktrees
- main; session worktree `.claude/worktrees/v6` (branch worktree-v6, = main).

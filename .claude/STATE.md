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

## Next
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

6. Public trial DONE 11 Dec (main 0fbe644, docs/trial/, README leads with it): 120 blind-graded runs. x-algorithm: 23/30 fully
   correct with pages vs 12/30, 0 false claims vs 11, same tokens, 15% faster. fastify: no real difference (25 vs 23, pages ~2.7k
   tokens dearer). Pages on branch `specdoctor` of PaulLonge/fastify (f234c28) and PaulLonge/x-algorithm (bba45ef).
   Open, Paul's call: hand-check the doc-vs-code findings and draft fastify doc PRs / an x-algorithm write-up (nothing posted).

7. Fix round (11 Dec, from the page writers; 174 tests, check clean) DONE: anchors on `X.prototype.y =` / `module.exports = function f` /
   `exports.NAME =` / `module.exports.NAME =`, top-level then non-alias then exported wins, ambiguous message; facts `NAME: T = v`,
   `"key": v`, `matches /re/flags [= capture]`, `no-match`; word limit ignores facts and warns from 90%; areas of unrecognised file types
   listed; tests and vendored tools exempt from areas/debt; `.d.ts` resolution; Python stdlib/`sys.path` false edge (phoenix -> grox);
   EPIPE; "no stamps" with a stamped link; init guesses coverage from where the code is and warns on a gitignored rules file.
   Item 9 (colon in title) was a misunderstanding: headers already take it unquoted (regression test added).
   Still open: computed-key anchors; map: route player, layout lint (docs/research/RESEARCH-seecode.md).
   The new anchor check finds a real ambiguity in the fastify fork's pages (serialization.md claims lib/reply.js#serialize,
   2 matches); fix that page to `#serialize@1100` when the fork next gets the updated tool.

8. Adoption round (11 Dec, after an outside ChatGPT review; page decision-adoption-first) DONE: README opens with the problem,
   demo, quick start, Action, other agents, trial (+ leak-adjusted numbers), "does not claim"; `examples/demo` (2 errors, 1 warning
   on purpose, demo.test); GitHub Action (`action.yml`, `lib/ci.mjs`, self-check workflow); `init --agents agents-md|cursor|all`,
   `which <file>`. History flake fixed (test passes no time budget). 188 tests.
   CI green on GitHub (checkout/setup-node v5). Dropped (Paul agreed): 3D map, terminal/amber/blueprint skins (old names fall back
   to paper). Competitors researched (docs/research/RESEARCH-competitors.md; DocGuard closest); README claims the combination.
   Built from them (page decision-borrow-from-competitors): MCP server (`specdoc mcp`, 7 read-only tools, `init --mcp`), baseline
   (`check --baseline-write`, per-import keys for boundaries), SARIF (`check --sarif`, Action `sarif: true`), hook levels
   (observe/warn/block, default block). serve test flake fixed. 208 tests.
   Polish round (page decision-publish-and-polish) DONE: repo description + topics set; demo GIF, badges, CONTRIBUTING, ROADMAP,
   CHANGELOG; `package.json` + `server.json` (npm `specdoctor` 1.0.0, mcpName io.github.PaulLonge/specdoctor; bin-symlink bug
   fixed); unresolved imports (`areas --unresolved`, overview line, `check --verbose`); release v1.0.0 + moving tag `v1`,
   README uses `@v1`. 228 tests.
   PUBLISHED 11 Dec: npm specdoctor 1.0.0 (account paulolonge2, 2FA on; new packages go through npm's staged review first),
   MCP registry io.github.PaulLonge/specdoctor 1.0.0. README: npm quick start + badges. 1.0.1 prepared (init wrote the npx
   cache path into rules/hooks; now `npx specdoc` / `npx -y specdoctor`): needs Paul's web 2FA for `npm publish`, then
   `mcp-publisher publish` (tool in the session scratchpad; re-download from modelcontextprotocol/registry releases if gone).
   Still Paul's: Glama, mcp.market submissions; regenerate npm recovery codes (pasted in chat).
   DECIDED 11 Dec (page decision-use-before-posting): no posting yet; Paul uses the hooks in his own repos first.
   MERGED 11 Dec (page decision-owed-that-means-something): code-aware stamps, likely/unlikely owed verdicts, targeted notes,
   auto-stamp of unlikely pages at stop, fact suggestions, status sketch; usage counters, `usage`, `prune`, coverage ranking.
   Regex-after-arrow anchor bug fixed; overview 1.9 s -> 0.8 s. Hooks ON for specdoctor itself (.claude/settings.json, level block).
   1.1.1 PUBLISHED 11 Dec (npm, MCP registry, GitHub release; 1.1.0 was tagged but never published).
   MERGED 11 Dec (pages cold-start, layered-overview; Paul's "Yeah" on decision-end-user-vision): `specdoc setup`, draft-area
   hook notes, overview held to 600 tokens with `overview <area>`; then fixes from a trial on a scratch clone of dead-draw (drafts
   not owed, BOM in hook input) and a folder-fact result cache (axisless cold first run 19 s). Main 536c2e4, 271 tests, CI green.
   Unreleased: next is 1.2.0 (needs Paul's npm approval), then the five repos' vendored copies. Not yet wired: a hook handing the
   short area card (`areaCard(..., { short: true })`) to an agent entering an area with no page.
   HOOKS ON 11 Dec in VRD, gymlog, hoophex, axisless, guest-star (1.1.1 vendored, rules blocks refreshed, check 0 errors in all;
   via subagents with `git -C` in PowerShell). Session-start hook was 5-27 s on 1.1.0 (axisless 26 s vs 30 s timeout); 1.1.1
   measured 0.6-2.7 s. Watch real sessions. Left in those repos: VRD/gymlog/guest-star keep stale vendored *.test.mjs (nothing
   runs them; refresh or delete); guest-star AGENTS.md lacks the rules block (`init --agents agents-md`); gymlog (5 sim tests)
   and guest-star (1 random) had test timeouts under load, not re-run on a quiet machine.
   Follow-ups: move tag `v1` on each 1.x release. CI findings have no line numbers (annotations point at line 1); stale INDEX.md is only a warning in CI; the
   word-limit baseline key doesn't tell "near" from "over"; MCP has no write tools (by design).

## Active branches / worktrees
- main; session worktree `.claude/worktrees/v6` (branch worktree-v6, = main).

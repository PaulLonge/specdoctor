# specdoc trial 2: gymlog (FORGE), 7 Dec 2026

The first adoption outside the project the tool was built in. Paul: "Let's try it on my gym app". specdoc v4 (3cd8badd) copied unchanged into
`gymlog/tools/specdoc/`; branch `specdoc-pages`, worktree ~/Projects/gymlog-pages. Five agents wrote the pages (decisions, engine, app, open
work, then bugs), the lead merged duplicates, ran index/check/coverage, and wired check into vitest (so into CI).

## Result
- About 235 pages: 54 decisions (incl. 14 removed features whose facts are the OLD code's text from git history), 66 engine, 58 app, 46 open
  work (11 owner questions, 17 backlog, 11 findings, 7 rejected), plus bug pages. Coverage: 155 of 155 source files claimed.
- check: 0 errors; 3 intended warnings (dead Programmes code still in SettingsTab.tsx). Mutation tests: flipping one add-on switch gave 3
  errors (three pages state it), bumping `OVERSHOOT_MARGIN_REPS` gave 3 errors.
- **What the facts found (the headline):** the docs and the in-app "Under the hood" text (what lifters read) disagree with the code in ~40
  places: retired ACWR bands and load cuts described as live, "+8 min" slack (code 15), overshoot "4+" (code 3), counts (exercises 235/239,
  education 47/49, stretches "60+"/52, guide chapters 7/8), tabs "Configure" (now Settings), "the few add-ons OFF" (none), and more.
  And real bugs: production builds with `build` not `build:standalone` (no service worker or manifest on the live site, CI tests a different
  build), a confirm tap that sets a field nothing reads, templates the owner chose to hold being re-progressed at workout start, assisted help
  counted as weight in PR checks, Clear All Data leaving two tables. STATE.md (120 KB, 2 Oct) had a dozen "open" items already shipped.
- The repo's own lesson ("stale backlogs twice pointed at shipped or rejected work") is exactly what the verified `planned` pages replace.

## Frictions (each a candidate for v5)
1. **`init --rules CLAUDE.md` in a nested app silently created a new CLAUDE.md at the git root** (paths are project-root relative; the app's
   CLAUDE.md is in `gymlog/`). Warn when the named file does not exist but one of that name exists under the project; or resolve from cwd.
2. **Stamp cascade.** Renaming one id in 7 pages flagged 97 pages "changed since stamped", because a link stamps the whole linked page. A link
   stamp should probably hash only the linked page's header essentials (title, status, summary), or `stamp` needs a "links only, I know the
   change was mechanical" mode.
3. **`stamp` refuses a whole page when one link is unresolved.** Parallel writers had to stamp in two passes. Stamp what resolves, warn on the rest.
4. **`check` shows only the first unresolved link per page and hides that page's fact results.** Show all.
5. **No "file must not exist" fact** (`path: absent`). Deleted modules (`ai.ts`, `calibration.ts`, `personas.ts`) could only be watched via
   their old import lines.
6. **No folder-wide fact** (`dir/: lacks "acwr"`): "nothing like X anywhere" can't be said.
7. **`has`/`lacks` match comments.** Retired names live on in comments here, so facts had to quote exact code lines (brittle). Option: a
   `code-has` form that skips comment lines.
8. **JSON facts lack count and select:** no `exercises.length = 239`, no `exercises[id=dips].holdLimitKg`, no "path absent". Agents fell back
   to `239.id = "last-id"`, which misses an entry added at the end.
9. **Typed constants with nested generics or quotes** (`Record<Exclude<T,'off'>,number>`) are misread by the assignment parser.
10. **No escape in `has "..."`**: `\"` is kept literally; inner raw quotes work but nothing says so. Document or support.
11. **Planned pages' facts are never checked**, so a "this gap is still there" fact can't be verified (an agent checked a scratch copy marked
    live). Option: `check --planned` reports planned facts as info.
12. **Status vocabulary.** Open findings and owner questions used `planned` (type carries the difference: fine). "On main but not deployed"
    and "live but known wrong" have no word; agents wrote it in the body. Probably fine; document the convention.
13. **Header is not YAML**: quoted titles keep their quotes. Strip one pair of matching quotes.
14. **A live page linking a dropped one warns until you know to use `about:`.** The warning should say "use about: for a reference".
15. **`stamp --all` prints hundreds of lines**: add `--quiet`.
16. **Rules text in a nested app repeats `node gymlog/tools/specdoc/specdoc.mjs` eight times.** Name the command once at the top.
17. **Process: parallel agents duplicated three retired-feature pages** (engine and decisions both wrote ACWR, the quarantine, the first-exposure
    confirmation). Give each agent disjoint TYPES, not just folders; or `check` could warn when two pages claim the same `code:` and one is retired.

18. **File-level stamps on big shared files.** The fix round touched 63 source files; because types.ts, calculations.ts, sessionBuilder.ts,
    GymContext.tsx and underTheHood.ts are each claimed by dozens of pages, 165 of 236 pages went "changed since stamped" (all facts still
    held). Re-reading them took three agents. Options: stamp a named symbol (`calculations.ts#checkPR`) or a line range, so a page claims
    the part of a big file it describes; and `check --since <ref>` printing the diff hunks per stale page so the re-read is quick.
19. **CRLF breaks the tool on Windows checkouts** when imported by vitest (the `#!` line ends in `\r`). `init` should write a
    `.gitattributes` line (`<tool dir>/*.mjs text eol=lf`), or the tool should ship without a shebang.
20. Friction 7 bit again during the fixes: `lacks "LOW_TRUST_RPE"` failed because the fix left a comment saying the constant was removed.
    `lacks "NAME ="` worked. A `NAME absent` fact form (no assignment of NAME) would say it directly.

## The fix round (same day)
Paul: "Yeah and do the fixes". Five fix agents on disjoint files in five worktrees, then one merge branch: all 10 bug pages plus the backlog
bugs (template hold at workout start, assisted PRs, null e1RM handling, stale comments) went planned -> live with facts on the new code.
Page conflicts at merge were all in shared pages two agents both edited (stamps in headers conflict even when the text agrees): give each
page one owner, and let the lead stamp after merging.

## What worked
Folder entries in `code:` made coverage easy; directory pages under subfolders; BOM in a JSON file handled; facts on old code pulled from
`git show <commit>^` turned "do not re-add X" from prose into a check. The under-the-hood section ids made a ready-made id spine.

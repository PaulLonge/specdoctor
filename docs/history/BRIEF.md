# Brief: a small, reusable "design pages" tool, started from the Road doc

Written 5 Dec 2026 by Claude, from one long chat, so a fresh session can pick it up. Paul's words are quoted verbatim and marked.
Everything else is Claude's reading and may be wrong. Nothing here is built. Nothing in the Road doc or the repo was changed for this idea.

## 1. What this is, in plain words

The Road design lives in one very long Claude Doc. Paul wants it turned into small pages with a fixed shape that Claude can read fast,
hand to another AI without junk, and trust. He also wants the method and a small tool to be reusable in his other vibe-coded projects.
The Road is the first real test, not the product.

## 2. Paul's words (verbatim, in order)

- "Also if the main doc at 255 words is too long to have a decent review doesn't that mean maybe it should be split to multiple docs or something? Discuss ideas and ways to organise the info before we do that split"
  (He means about 255,000 characters. That figure is from a truncated copy, so the real size is larger and was never measured.)
- "I was thinking more to organise it like a repo or an ontology and let it be the source of truth on the planned design. I guess tabs is closed or use system engineering principles"
- "Hmm worth researching other system engineering approaches with a subagent? Or is this ontology method right? And why don't we code up a solution for it?"
- "Is this something that people use for vibe coding? They should maybe it exist as skills already?"
- "Yeah definitely read and learn rather than blindly install"
- "I mean checking against code is a requirement that you added. And it is a good one, but not a hard one. Let's think of a few aims of something like this for me than judge against that. Or I can yes or no or maybe the aims list you produce so we optimise against the right thing"
- His marks on Claude's aims list (the numbers are in section 4):
  "1. Yep this is less for me and more for you so I can easily ask  2. Again this isn't about me reading it it's more your ability to read and answer from it or pass it over to another ai to review without having to pass a load of junk.  3. Not necessary this was a useful method whilst vibe coding loads and reasoning can help build a profile of me  4. Yeah  5. Yeah  6. Very smart  7. Yeah  8. Agreed  9. Agreed  10. Im not sure I was more looking to build a reusable tool set for this  11. Potentially  12. Agreed"
- "And also building this tool or skill might be too much for this chat? Is it best done in this chat then made reusable later or make it out the chat as reusable and then bring it in? Actually maybe best in the chat right. My extra goal is to use this learning across my other vibe code projects"
- "Hmm maybe you could write up all this chat from when I first mentioned the idea to now to a doc then I prompt a new session to start? Is that a good idea and we can go back to VRD meanwhile?"

Claude's reading of "Agreed" on 8, 9 and 12: it agrees with Claude's own marks (8 maybe, 9 maybe, 12 no). Re-ask if it matters.

## 3. The problem, found by reading the doc (5 Dec)

- Four kinds of content are mixed: the 100-floor design (about 110k characters over five floor-range sections), the slice build spec,
  the current mechanics (Trainer mode, drawing, tells, controls), and dated logs (Build status, Trainer mode notes).
- Old log paragraphs went stale and contradict newer decisions.
- The same fact has three homes, and they drifted. The floors 1-20 table in the doc, `packages/road/data/floors-kanto.json`, and
  `packages/road/docs/DESIGN.md` (a 77 KB snapshot of the doc from 2 Dec, never compared). Example: the doc's floor 1 row says "move, attack, dash";
  the code teaches only the dodge ring.
- A hand-written standalone brief for ChatGPT took Claude a long effort. That is the job `pack` below should do in one command.
  A copy of that brief is `example-pack.md` in this folder: the target output for a pack of "controls + floors 1-10".
- Claude Doc (read only, never edited for this): https://claude.ai/artifact/P4xdZUxWKe48RLhvTP9G5w

## 4. The aims (Claude's list, with Paul's marks)

Kept as aims:
1. Claude can answer "what's live, on preview, planned, dropped?" fast, so Paul can just ask.
2. Claude can read a slice, or hand one to another AI, without junk.
4. Any slice can go to a reviewer standalone (example: "controls + floors 1-10" in one read).
5. A reviewer can't be misled by stale text: old paragraphs are marked superseded or removed.
6. A new session loads only the page it needs (floor 7 means the floor 7 page and its linked mechanics, not everything).
7. One home per fact. Everything else links or is generated.
11. Maintenance is nearly free ("Potentially"). If updating after a build is more than one small step, it rots again. This is the strongest limit on how heavy anything gets.
New, from Paul: **reusable across his other vibe-coded projects.** (Replaces aim 10, which was protecting the 100-floor plan.)

"Maybe", so later, not in the first slice: 8 the design is consistent with itself (example: flares start on floor 4, the answer is the circle,
but only Squirtle has a Self move that early; Bulbasaur and Charmander get the generic brace), and 9 the design is checked against the code.

Dropped: 3 (keep the reasons for decisions verbatim; Paul: reasoning can build a profile of him) and 12 (the game reads the plan).

## 5. What existing tools showed (read, not installed)

All of this came through page-summarising fetches, not the raw source. Treat it as secondhand.
- OpenSpec (Fission-AI): `specs/<area>/spec.md` = what the system does now; `changes/<name>/` = proposal, design note, tasks and delta specs;
  archive merges a change into the specs and files it by date. Requirements are one testable behaviour each, with a concrete scenario.
  Its `validate` checks structure only. Its own docs say specs "go stale, because nothing forces them to track reality." Needs Node 22.20+; collects anonymous telemetry.
- SDD plugin (joestump/claude-plugin-sdd): `/sdd:check` and `/sdd:audit` find drift between code, specs and decisions by model judgement; uncertain findings are "info".
  It does not check whether the spec pages themselves are current.
- Doorstop: one YAML file per item in git, tree checks, and "suspect links" (a link is flagged when the linked item changes until someone reviews it). The suspect-link
  detail is from a search summary, not a page read.
- rsmdt drift-detection skill: not read (the page was cut off). One audit site showed an unexplained "Fail"; two showed "Pass". Do not install it.
- Gap: none of them checks a design table against a game's own data files, or says when a spec page has gone stale.
- Borrow, don't install: the specs-vs-proposals split; testable requirement + concrete scenario; a `--json` check with exit codes; severity levels where
  "uncertain" is "info"; suspect links.

## 6. Claude's proposed design (not agreed; section 8 has the questions)

- **Home: plain files in the repo**, not the Claude Doc. They work in any project with any AI and need no connector. The Road doc stays as old reference,
  and pages are carved out of it only for the part being worked on (controls, floors 1-10, kits first; the floors 11-100 text stays in the doc until needed).
  This changes an earlier rule ("update the Road doc's Build status as each piece lands"). Do not change that rule or its memory until Paul says yes.
- **A page** = one markdown file with a small header: id, title, status (planned / built / on-preview / live / dropped / superseded), links to other page ids,
  optionally the code files it describes and a verified-at commit. Short: the checker warns over a word limit so a page stays easy to hand over.
- **First slice (small):** (a) the page format; (b) a generated index table, so "what's live?" is one read; (c) a check: links resolve, statuses valid, no page over the size limit;
  (d) `pack <ids...>` that joins chosen pages, plus the pages they link to, into one standalone file.
- **Later, optional:** design-consistency checks (aim 8); code-drift checks and suspect links (aim 9) as a separate Road-specific plug-in; floors 11-100 as a data register.
- **Built to be portable from day one:** the checker is ONE file with no dependencies (adding it to another project is a copy); nothing Road-specific inside it;
  it starts in its own folder in this repo and is lifted into its own repo plus a user skill (like the existing `scaffold-checkpoint` skill that stamps the STATE.md
  convention) when a second project wants it. Do not generalise before the Road has used it.
- **Test:** carve out controls + floors 1-10 + kits in the new format and see what the checker finds. Stop and say so if it finds nothing real.

## 7. Facts a builder will need (verified 5 Dec unless noted)

- Checkout: `~/Projects/vrd-road`, branch `road-slice`. Road package: `packages/road`. Show repo (separate checkout, branch `roll-first`): `~/Projects/victory-road-daily`.
- Code to compare against later: `packages/road/data/floors-kanto.json`; `packages/road/src/game/campaign/onboarding.ts` (floor schedule constants, `KIT_STEPS`, `MART_STOPS`);
  `packages/road/src/game/campaign/scripted-kits.ts` (`SCRIPTED_KITS`, `KIT_MAX` 4, `kitSize`); `packages/road/src/game/command.ts` and `strokes.ts` (`roleOf`, `ROLE_SHAPE`).
- Controls as built: TAP a far foe = lunge (a tap within 90 px of the partner during a closing ring is a dodge); SHOT line; SPREAD V; SELF circle (a block during a flare: a guard move, else the
  generic brace); WEAKEN curl; SPOT hourglass; VANISH W; BEAM hold-then-line (not built). One stroke fires on lift; where you draw only aims.
- Docs connector, as far as Claude knows (not verified): doc writes only happen from a session, not from a script; whether blocks can move between tabs without retyping was never checked.
- Rules from the repo's CLAUDE.md that apply: discuss design first (options + questions); relevant test lanes only (`pnpm road:test`, not full suites); never import entry files from scripts;
  no secrets; at most 3 builder agents, usually one; Claude reviews what builders make; a render only if something new shows on screen (nothing here does).

## 8. Paul's answers (5 Dec, all yes)

1. Repo files as the source of truth, with the Road doc left as old reference and no longer updated: **yes**.
2. Build inside vrd-road first, then lift it out: **yes**.
3. The first slice in section 6, with the consistency and code checks later: **yes**.

The builder brief is `BUILDER.md`. Tool: `tools/specdoc/` at the repo root. Road pages: `packages/road/docs/pages/`.

## 9. For the new session

1. Read this file. Do not re-research the tools; section 5 is the result.
2. Put the three questions in section 8 to Paul as numbered options, and do not build before he answers.
3. When he says go: write the builder brief into this folder, run ONE builder, review its work, then carve controls + floors 1-10 + kits as the test.
4. Keep `.claude/STATE.md` (in the show repo) true: there is a pointer line to this file.

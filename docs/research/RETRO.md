# Retro: would specdoc have helped in Paul's past projects?

Written 5 Dec 2026 by a Claude research agent, read-only over the project repos, their git history, and the Claude Code memory and
transcripts for those projects. Nothing in any project was changed. Quotes from Paul are verbatim from transcripts or `docs/PAUL.md`;
everything else is Claude's reading. Guesses are marked **(guess)**.

"specdoc v2" below means the plan in `RESEARCH.md`: content stamps on `code:` and `links:` entries, leftover markers, status rules,
saved briefs, linked pages as one-line summaries, history blocks left out of packs, a source stamp, order by first mention, `--json`.

## 0. How the projects were picked and searched

| Project | Commits | First..last | Transcripts | Picked |
|---|---|---|---|---|
| victory-road-daily (VRD show + Road) | 1,506 | 16 Oct..5 Dec | 6.1 GB, 40 sessions, 39 context summaries | yes |
| gymlog (FORGE) | 658 | 7 Jun..14 Oct | none local (cloud sessions); 9 memory files | yes (git + docs only) |
| pull-of-the-dead | 517 | 17 Oct..24 Nov | 1.4 GB, 10 context summaries | yes |
| guest-star (+ buffer-commit planning repo) | 514 + 134 | 22 Oct..25 Nov | 747 MB, 9 context summaries | yes |
| axisless | 403 | 23 Sep..23 Nov | 11 MB (3 sessions; most work happened elsewhere) | yes (git + docs) |
| terra | 348 | 16 Apr..6 Oct | 1 session | glanced only |

Not examined: hoophex (354), dead-draw (192), aevorune (173), the rest (small). Method: commit-message greps (stale, sync, contradict,
drift, supersede, tidy, correct), reading CLAUDE.md / STATE.md / memory / docs folder listings, and a script that pulls only Paul's typed
messages from the JSONL transcripts that match "stale, contradict, out of date, source of truth, what's live, confused, ChatGPT, another AI,
already built, I thought we, didn't we", then reading generously around the important hits.

Mentions of "ChatGPT" in transcripts: VRD 251, buffer-commit/guest-star 320, pull-of-the-dead 6, axisless 4. Handing work to another AI
is a habit in the two biggest projects, not a one-off.

## 1. Victory Road Daily (show + Road)

### What design documents exist

- `docs/`: 107 markdown files, 13 MB. Several are huge: `TIMELINE_FORMAT.md` 223 KB, `ENGINE_PLAN.md` 201 KB, `MELEE.md` 143 KB,
  `REBUILD.md` 77 KB, `docs/guide/world.md` 70 KB, `PAUL.md` 63 KB, `DESIGN.md` 43 KB. Plus `docs/v2/` (design spec, story bible, season 1),
  `docs/review/` (dated reviews), `docs/news-qc/` (QC per story thread).
- `.claude/STATE.md` 40 KB; 176 commits whose subject starts "STATE".
- `CLAUDE.md` 17 KB, rebuilt twice (25 Oct, 26 Nov).
- Generated already: `docs/LIVE.md` from `cloud.yml` + code switches (`scripts/live-switches.ts`, `tests/live-doc.test.ts`).
- The Road: a Claude Doc over 255k characters, `packages/road/docs/DESIGN.md` (a 2 Dec snapshot of it), `data/floors-kanto.json`.

### Incidents

**V1. "What's live, waiting, planned" lost, repeatedly (Nov).** Paul, 22 Nov: "I am confused with what's live what's waiting what's
current plan and what goes next and I think you are too". 26 Nov: "Every new chat I start I need to correct or relearn intent or correct
assumptions." CLAUDE.md section 5 records three wrong claims from memory of a doc in one day (26 Nov: who sits in story seats, how specials
perform, what takes the third slot) and "Lost track of what was live, waiting and next" (22 Nov).
Concrete "I thought we..." moments, each read in context:
- 19 Nov: "Oh I thought we cancelled daily loops in place of just special moves". Claude: "I have no record of us deciding to drop the daily
  loop outright, and the code still runs it" (Sundays plus fallback).
- 20 Nov: "I thought we stopped we missed you in exchange for real replies". Claude: "they were never switched off in code ... The real
  replies were added alongside it, not in place of it." Notes kept going out until that night.
- 22 Nov: "I thought we already fixed ponyta or at least discussed it ... it needs a different engine from a battle one." Claude had put the
  chase under the battle choreographer (CLAUDE.md: "Staged a chase through the battle choreographer; it read as a brawl").
- 29 Nov: "I thought we figured out the gift was a gifted Pokémon?"
- 13 Nov "is it already built in?", 28 Nov "This is already built in our engine right?", 2 Dec "I thought logic for money and levels etc was
  already done".
- STATE.md "OWED BY CLAUDE (said, then dropped; found by the audit)", 29 Nov: nine items, e.g. "said 'I set four-at-once to three days' ...
  `FOUR_NEWCOMER_WEEKDAY` is still Wednesday only"; "Evolutions in field fights ... promised twice on 26 Nov"; "~60 paste-ready scenes ...
  written, never pasted in".

specdoc v2: **would have shortened most of these, not prevented them.** The generated index answers "is X live/built/planned/dropped" in
one read (aim 1), and a `replaces` / `superseded_by` link between "real replies" and "missed-you notes" plus the status rule "a page
replaced by a live page should not itself be live" would have put the missed-you contradiction on screen, *if* someone had set the old
page's status. That is the weak point: specdoc's statuses are hand claims. The daily-loop and missed-you cases were both "the decision was
never recorded and the code never changed"; a page only helps if the decision gets a page. "I set four-at-once to three days" is a false
claim of "built" that no stamp detects, because stamps detect change, not truth (see gap G3, fact checks).

**V2. STATE.md grows into a self-contradicting log, then gets rewritten.** `d678a0b3` (25 Oct) "STATE: clean snapshot after the 24-25 Oct
build" (-234 lines). 29 Nov header: "rewritten after a four-agent review; the old page had grown to 233 lines and contradicted itself". It
is 40 KB again on 5 Dec, and its branch list says "last checked 27 Nov: STALE below the first two lines". specdoc: **helps** if the
"built / agreed not built / live" lists move out of STATE.md into page statuses and the generated index; STATE.md then only holds what is
in flight. It does not stop STATE.md itself from bloating.

**V3. Guide files froze "live / not live" claims (26 Nov).** Commit `aa1efa59` after an adversarial review: "STATE said specials air every
day; guide files froze 'live / not live' claims that contradict LIVE.md; ... LIVE.md missed switches that are on by code default; stale
workflow comments; a target written as a fact; wrong branch notes; stale pointers; 19 source files and all of scripts/ and tests/ under no
brief." specdoc: **the right shape**: status lives in one header field and the index is generated, so prose does not repeat it (one home
per fact, aim 7). But for the show, "live" is decided by a switch in `cloud.yml`, not by a person. A page status that can disagree with
`LIVE.md` would just be a fourth copy (gap G1). The "19 source files under no brief" is code with no page, which specdoc v2 does not check
(gap G2).

**V4. Docs contradicting docs, fixed by hand.** `d58df20d` (25 Oct) "DESIGN.md contradictions fixed". The Road (BRIEF section 3): the
floors 1-20 table exists in three homes that drifted (Claude Doc, `floors-kanto.json`, 77 KB `DESIGN.md` snapshot never compared); floor
1 says "move, attack, dash" while the code teaches only the dodge ring. specdoc: **prevents the three-homes drift** with a stamp on
`floors-kanto.json` (the page is flagged when the data file changes) and by retiring the snapshot. It would not tell you *which* copy is
right.

**V5. A design doc that contradicted itself, found by ChatGPT (2 Dec).** After Paul sent the Road doc to ChatGPT, Claude checked each point:
"four were real mistakes": "Catch level contradicted itself. The catching list still said 'joins at the team's level', left over from
before we chose option 3"; Ditto's "swap three times in a row" impossible under the 3-second swap cooldown; "Ditto wasn't taught on the
floors before it"; Surge repeated its switch hunt. specdoc: **partly.** Leftover paragraphs (catch level) are what superseded status and
history blocks are for. The other three are semantic: no structural check finds a cooldown clash. One of them, though, is a typed-relation
check: "boss uses a mechanic that no earlier floor teaches" (see section 7).

**V6. Paul asking "are the docs stale?" (2 Dec).** "we didn't even consider ghost trainers for this write up? Berry sellers tips etc aren't
even wired up? So are we a bit off maybe the docs are stale?" Claude checked: the rooms exist in code; the write-up left them out ("That's my
gap, not stale docs"), and the branch itself was stale (last touched 14 Nov, before gens 2 and 3). specdoc: **helps** only with a coverage
view: built things that have no page (gap G2). A status index of pages cannot show what was never written down.

**V7. Handing context to another AI is costly and frequent.**
- 23 Oct: "I want to get to planning my saturday update plan with another ai. But its not connected to the folders for context. IS there a way
  to write up enough context". Result: `docs/PLANNING_BRIEF.md` (13 KB, "Everything here is live unless it says planned"), copied to a
  Google Doc. It is still in `docs/`, last touched 24 Oct, so its "everything here is live" claim has been false for six weeks and nothing
  marks it.
- 27 Oct: "I want to hand over the code to another Claude session without access to the full repo or rendering."
- 1 Nov: "Can you give a bit of context I want to pass it to ChatGPT" → a 5,300-character hand-written brief; then "Give that to me in chat
  and I'll send it to ChatGPT" → Claude had to fetch "the real N7 and discovery package text first, so ChatGPT reviews what's actually there"
  → a 7,400-character follow-up brief. ChatGPT's replies came back at 7,800 and 19,700 characters and Claude reconciled them.
- 19 Nov: pasted ChatGPT advice on sprite drawing; "weren't we going to derive rules from pmd sprites as ChatGPT suggested?"
- 2-3 Dec (the Road): "I'll send the doc to ChatGPT"; "write UK the artifact and send to chatgpt"; and 3 Dec: "the writeup is fairly good but
  would obviously miss a lot of context I'll send this to the same ChatGPT chat from the last time ... so I guess rather than the artifact
  give me the full what changed".
- `example-pack.md` in this folder is the hand-written Road brief that "took Claude a long effort".
specdoc: **this is pack's job, and v2 fits it well**: saved briefs with an "asking" section and questions last, linked pages as one-line
summaries, history left out, a source stamp. The 1 Nov "fetch the real text first" step disappears if the package text lives in pages. Two
things v2 lacks: a **delta pack** ("what changed since the last brief", the 3 Dec ask) and **not committing one-off briefs as docs**
(`PLANNING_BRIEF.md` rotted because it was saved as a doc; a pack is regenerated, never edited).

**V8. Existing home-grown versions of specdoc's ideas.** VRD already invented two of v2's features independently:
- `f6ed7c8b` (1 Nov): news packages get "part stamps so packages can't go stale"; `beeb21b7` (23 Nov) "news stamps refreshed (this also fixes
  the three stale LD-* stamps)". That is v2's content stamp, on story data.
- `906a365d` (26 Nov): "docs/LIVE.md is generated from cloud.yml", with a test that fails when the doc is behind. That is v2's generated
  index, with status derived from code.
This is good evidence the v2 ideas are the right ones: they were reinvented under pressure in the same repo.

## 2. gymlog (FORGE)

### What design documents exist

`gymlog/docs/`: about 35 files, several very large: `full-review-2026-07-16.md` 181 KB, `engine-subsystems.md` 87 KB,
`engine-reference.md` 66 KB, `readiness-architecture.md` 58 KB, `engine-review-2026-08-09.md` 55 KB. `CLAUDE.md` 39 KB (after being cut
from about 31k to 7k tokens on 6 Aug and then growing again). `.claude/STATE.md` 98 KB: it has become a dated log of shipped work, open
questions and "NEXT UP (designed, nothing built)" sections. The engine reference is the most ontology-like document in any project: each
rule entry is "what → numbers (file:line) → evidence → consumers", with Mermaid "systems diagrams", an evidence ledger, a tunables appendix,
and an in-app twin (`src/data/underTheHood.ts`) keyed by stable section ids. Its own instruction: "Keep the three altitudes (CLAUDE.md
guardrail → this reference → in-app read) in sync when the engine changes."

### Incidents

**G1. Stale backlog pointed at shipped and rejected work (twice).** CLAUDE.md: "THE canonical engine backlog ... Verify it against code
before planning: a stale copy once listed six shipped items as open and one already-rejected item as the way forward." STATE.md standing
lessons: "Stale backlogs have twice pointed at work already shipped or already rejected." "RLS `(select auth.uid())`: ALREADY DONE, entry
was stale" (6 Aug). specdoc: **prevents most of this.** Backlog items as pages with status (planned / built / dropped) and a `code:` stamp;
the index shows six items as built rather than a hand list claiming open.

**G2. The standing review went stale (18 Aug).** `engine-reference.md` §9.0b: "Six of eight entries checked below were already fixed,
including §9.1, the only one titled 'Real bug: fix'. A fresh session working through this list would have spent a day re-finding resolved
work." specdoc: **prevents** if each finding is a page with `code:` stamps: a changed file flags the finding for re-check; a fixed finding
gets status built/dropped.

**G3. CLAUDE.md described an old UI (3 Jul).** `d11c987` "correct stale CLAUDE.md": the Stats section "still described the pre-GL-34
5-sub-view layout"; a migration was asserted "not yet applied" as fact when its status was unknown. `8dbb3d8` (21 Jul): the in-app guide
chapter 7 still showed "Configure" after it became Settings, screenshots included. specdoc: **stamps would have flagged both** (a page
stamping `ProgressTab.tsx`, a guide page stamping the Settings tab). The "not yet applied" migration is a built-vs-live question
(on-preview / live) that needs a human or a live check.

**G4. Numbers in docs drift from code.** `engine-reference.md` §9.7: "CLAUDE.md drift: the '+35 compound base' (actual 45/18/30),
'education.json 25 entries' (actual 47), and exercise-count numbers are out of date." `7aabe07` (3 Aug): "re-measure push dominance: the
old finding is stale" (biceps "2 sets a week", actually 2.69x MEV). `8c0b45c` (4 Aug): "correct the stale numbers and the wrong mechanism in
this block's comments ... each was left where a future reader would act on it." specdoc: **stamps flag the page when the code moves, but
not the number.** A measured finding goes stale when *any* of several files changes; stamping all of them is noisy. This is where a small
**fact check** (gap G3) earns its place: a page line that names a constant and the value it claims.

**G5. Three-way twin text.** `d171f89` "resync in-app explanations", `5376408` "sync underTheHood + CLAUDE.md with the 2026-07-29 readiness
additions". specdoc: **helps** with a stamp from the in-app twin page to the reference page (links carry stamps in v2).

**G6. CLAUDE.md too big to be read (6 Aug).** Paul: "can't we make CLAUDE.md more efficient by indexing, at 30k tokens surely Claude doesn't
even keep it on mind?" The split into trigger-keyed index tables ("if you're touching X, read Y") is the same idea as aim 6 (load only the
page you need). It kept one important rule: "content you need without knowing you need it can't live behind an index" (invariants, "don't
re-add X"). specdoc should respect that: pages are for consulting; a handful of invariants stay ambient in CLAUDE.md.

Little found on handing context to another AI in gymlog (no local transcripts).

## 3. pull-of-the-dead

### What design documents exist

`docs/`: 28 design files written in four days (17-20 Oct): `MAP_V3.md` 72 KB, `AUDIT.md` 45 KB, `HINDSIGHT_V2.md` 36 KB, `SEXTON.md` 34 KB,
`ONE_NIGHT.md` 26 KB, `WORLD.md`, `WORLD1.md`, `PLAN.md`, `STORY.md`, `VOICE.md`, `ONBOARDING.md`, several dated QA files. `STATE.md` 55 KB.
109 STATE commits.

### Incidents

**P1. Design superseded within days, marked by hand.** `c215777` (19 Oct) "superseded banners (STORY 2, PLAN unlocks, WORLD/WORLD1,
VOICE_REWRITE, QA_18OCT)". The banners are partial: `WORLD1.md` "Superseded in part (19 Oct): the map is docs/MAP_V3.md ... Types and
creature notes here still apply"; `PLAN.md` "Progressive unlocks: superseded by docs/ONBOARDING.md". specdoc: **helps**, and the
"superseded in part" case is an argument for small pages: with one page per topic, supersession is whole-page and the status rule works.

**P2. Cut systems still in the game's text (20 Oct).** `docs/COHERENCE.md`, a pass over about 4,900 player-facing strings against the
design docs: 22 mentions of cut systems fixed (Bones, Training, Trader, Curses, combos, "World 2 is coming soon" after World 2 was
scrapped), 16 lore mismatches, 7 night-1-vs-later mismatches. `7bd67c0` "listing, Story Studio, voice docs match the built game" (the
listing said "4 AM / ~6" carvings, built was 6 AM / 3). specdoc: **mostly no.** This is game copy against design, not docs against docs.
What specdoc would have given is a clean list of dropped systems (status dropped) to grep the strings for: a cheap input to the pass, not the
pass itself.

**P3. Spec vs code drift noted in STATE.** "DIGS_PER_DAWN=2 pushes Boards/Duels to dawns 3-4 (spec said dawn 1)"; "text naming things
before they exist (Results 'Tile: X' night 1, ... Souls tip names the Trader)". "Art-polish: already merged to main (the STATE line saying
in-progress was stale)". specdoc: a fact check on `DIGS_PER_DAWN` would have caught the first; the index would have caught the third.
"Text naming things before they exist" is an ordering relation (introduced-on vs mentioned-on): the same shape as the Road's
taught-before-used.

**P4. Briefing another AI about VRD from this project (23 Oct)**: see V7.

The direction changed hard on 19 Oct ("docs/ONE_NIGHT.md. The first night is the whole game") and the doc set kept up only through manual
banners. Little else found: the jam deadline meant short-lived docs, which suits specdoc poorly anyway **(guess)**: the payoff of stamps
comes over weeks, not four days.

## 4. guest-star (with the buffer-commit planning repo)

### What design documents exist

Code repo `guest-star`: `docs/ARCHITECTURE.md` 22 KB, short CLAUDE.md, STATE.md 10 KB. Planning repo `buffer-commit/docs`: 32 files incl.
`GUEST-STAR-PRODUCT.md` ("every page", 28 Oct), `DESIGN.md` (3 Nov redesign), 13 builder briefs `BUILD-*.md` (3-6 Nov), `ROADMAP.md`,
`WALKTHROUGH.md` 36 KB, `UI-LEARNINGS.md` 39 KB, `DISTRIBUTION-RESEARCH.md` 39 KB.

### Incidents

**S1. The "product truth" pointer points at a pre-redesign doc.** `ARCHITECTURE.md` (updated 25 Nov): "Product truth is in the planning
repo (`GUEST-STAR-PRODUCT.md` and `GUEST-STAR.md`)", and guest-star's CLAUDE.md says the same. `GUEST-STAR-PRODUCT.md` was last changed 28
Oct; its owner app nav is "Today · Inbox · Calls · Studio · More", while STATE.md describes the live nav as "Today · Review · Requests ·
More", and the product noun moved from "request" to "link" on 5 Nov. specdoc: **would have flagged it** (a link stamp from the
architecture page to the product page, or the product page marked superseded by DESIGN.md). Complication: design and code are in **two
repos**, so stamps must reach a sibling repo (gap G5).

**S2. Builder briefs supersede each other by hand.** `BUILD-SETTINGS.md`: "SUPERSEDED by BUILD-LOOP.md (5 Nov)"; `BUILD-RECAP.md` sections
"0c · FINAL: Google Photos model (Paul, 3 Nov; supersedes 0b)" and "0b · (superseded) Posting is part of Review"; `BUILD-LOOP.md`
"Supersedes BUILD-SETTINGS.md ... Photos (replaces Review and Posts)". Yet STATE.md (live) still lists a Review app. Whether BUILD-LOOP's
"Photos" was built, partly built or dropped cannot be read from the docs **(not checked against code)**. specdoc: **this is exactly the
status index plus `superseded_by`**, and it would answer "was BUILD-LOOP built?" in one read.

**S3. A build reshaped four times; leftovers (3 Nov).** Memory `settle-shape-before-building`: the recap build "reshaped it four times
mid-build (recap → Make a post → part of Review → Google Photos Inbox/Posted)", "risked leftovers"; Paul: "I'm not sure why it went
differently this time". `5515856` and the 5 Nov "Housekeeping: remove what the redesign left unused". specdoc: **no** for the reshaping
(a process problem). A bit for the leftovers: dropped pages with `code:` entries give a list of files to check after a pivot.

**S4. Lost track of what exists.** 3 Nov: "what happened to Google reviews didn't we do something with that?"; "we've already built it so I
think it's ok"; 5 Nov: "we already have competitor research such as my Reddit thread". specdoc: **helps** (index lookup), if research and
built features have pages.

**S5. ChatGPT handover as routine.** 2 Nov "Can we write up a summary and all the options for ChatGPT to review just respond in chat"; 3 Nov
"When you do mock ups also write up for ChatGPT"; 4 Nov "write it out in chat too and I can try send to chatgpt" and "break it down shorter
for me to read and comment on and I'll send you my thoughts and ChatGPT's"; 6 Nov "I could build it with ChatGPT if you give me the prompt".
Each was a hand-written brief. specdoc: **pack with saved briefs**. Note the format Paul wants is "in chat", short, readable by him too, so
the one-line-summary mode matters.

## 5. axisless

### What design documents exist

`docs/`: 8 files (`IMPOSTER_PLAN.md` 32 KB, `IMPOSTER_REVIEW.md` 63 KB, `ARCHITECTURE.md` 5 KB, `VOICE.md`, `FILL.md`, `SATURDAY.md`,
`TUBE_IMPOSTER.md`, `LISTINGS.md`), `.claude/rules/` path-scoped rules, `.claude/STATE.md` 67 KB, a 140 KB glossary for the game-theory side
project. Most design truth is in data (`data/series/*.json`, `data/layouts/*.json`) and Python builders.

### Incidents

**A1. STATE.md drifted within a day of being written (24 Sep).** `ed9018b8`: "It had grown by appending and drifted: 12 layouts listed of
15, a settled question still open, built features marked unbuilt, an API-key route Paul had declined." Today STATE.md is 67 KB again, its
heading still says "NOW (checkpoint 2026-10-05)" above entries from 23 Nov, and its "Live" section still describes the September slider game
("three rounds one at a time") while the site now runs Shade, World Imposter, Tube Imposter, Keysweeper and dailydle **(the last point is
my reading; not checked against the live site)**. specdoc: **helps** the same way as V2: the "what's built / live" part moves to an index.

**A2. A plan whose status is unknowable from the repo.** `IMPOSTER_PLAN.md` (22 Oct): "Nothing is built", then "Paul's decisions (22 Oct):
these override anything below". No commit since mentions an any-layout Imposter engine; only World Imposter work. So it is probably planned
or quietly dropped **(guess from git log)**, and nothing in the doc says which. specdoc: **status header + index**, directly.

**A3. A stale-fact check already exists.** `ab6f6cd1` (31 Oct): "check_site: stale-fact check (a reveal or Shade fact quoting a number its
day no longer holds fails, with day + key)". Same idea as gap G3: prose that quotes a value is checked against the source of that value.
Axisless built it for content; specdoc could offer it for design pages.

Little found on cross-AI handover in axisless (3 local transcripts; the 22 Oct memory "light process" note is the strongest signal: Paul:
"I'm lazy and trust AI and you should too"; "stop treating it like a super serious production workflow").

## 6. terra (glanced)

A team project. `5f08115` (13 Jun, a teammate) "fix doc drift" across `api-reference.md`, `database-schema.md`, `report-submission-flow.md`.
`592d9ed` (6 Jun): "Remove the Priority Stack and Open PRs Awaiting Dan table: both went stale between sessions and required manual upkeep.
Replace with a session-start instruction to fetch open PRs ... from GitHub". Same lesson as VRD's LIVE.md: status that can be fetched or
generated should not be hand-written. Stamps on the API and schema docs would have flagged the first.

## 7. Patterns across the projects

1. **Hand-written status rots fastest.** Every project has it: STATE.md rewrites (axisless 24 Sep, VRD 25 Oct and 29 Nov), the gymlog
   backlog and §9, terra's PR table, guest-star's "product truth" pointer. Where status was generated (VRD LIVE.md, VRD news stamps,
   axisless stale-fact check) the problem stopped.
2. **Supersession is already done by hand, everywhere** (PotD banners, buffer-commit BUILD-* headers, VRD "supersedes the 5d7dd878 line").
   specdoc's `superseded_by` is not new ceremony; it replaces ceremony that already exists.
3. **The costliest single failure is "decided, but not recorded, and the code kept doing the old thing"** (missed-you notes, daily loop,
   ponyta's engine, four-at-once). Pages help only when the decision gets a page. Paul's own words show he expects the decision to be
   findable ("I thought we...").
4. **Handover to ChatGPT is weekly and hand-made** in the two biggest projects. Paul's ask has three forms: a whole doc for a first review,
   a short version he can read too, and "what changed since last time" for an ongoing ChatGPT thread.
5. **Docs that are themselves briefs rot.** `PLANNING_BRIEF.md`, the Road `DESIGN.md` snapshot, `GUEST-STAR-PRODUCT.md`: each was written
   once for a reader and then left in `docs/` as if current.
6. **Numbers in prose drift** (gymlog compound base, education.json count, push dominance; PotD carvings 4 AM / ~6; VRD "1,600-unit"
   YouTube quota "out of date", `419072a0`).

## 8. Where specdoc v2 would and would not have helped

| Incident | Helps? | Feature |
|---|---|---|
| V1 "what's live", "I thought we" | shortens | index; `superseded_by` + status rule; only if decisions get pages |
| V1 "I set four-at-once to three days" (false "built") | no | needs a fact check (G3) |
| V2 / A1 STATE.md bloat and contradiction | yes, partly | index takes over built/live/planned lists |
| V3 guide files froze live claims | yes, with G1 | one status field, generated index, status from switches |
| V3 / V6 code under no brief; built rooms left out of write-up | no | needs coverage (G2) |
| V4 three drifting copies of the floor table | yes | stamp on `floors-kanto.json` |
| V5 catch level leftover paragraph | yes | superseded status / history blocks |
| V5 Ditto cooldown, Surge repeat | no | semantic review (aim 8); pack makes the review cheaper |
| V5 Ditto not taught before its boss | with typed links | teaches/uses ordering check |
| V7 ChatGPT briefs | yes | pack, saved briefs, summaries, source stamp; delta pack missing (G4) |
| G1 / G2 stale backlog and review | yes | statuses + code stamps on findings |
| G3 CLAUDE.md old UI, guide ch.7 | yes | code stamps |
| G4 numbers drift | partly | stamps flag the page; a fact check names the number (G3) |
| G5 three-altitude twin text | yes | link stamps |
| P1 superseded-in-part | yes | small pages + superseded |
| P2 cut systems in game copy | no (input only) | dropped list to grep against |
| P3 DIGS_PER_DAWN vs spec | with G3 | fact check |
| S1 product pointer to stale doc | yes, with G5 | link stamp across repos |
| S2 which builder brief was built | yes | status index |
| S3 reshaped build, leftovers | barely | dropped pages' `code:` list |
| Claude stating from memory instead of checking | indirectly | a one-read index makes checking cheap; the habit is the fix |
| Losing Paul's intent across chats | no | `docs/PAUL.md` already does this |

## 9. Gaps in specdoc v2 the evidence points to

- **G1. Status from a source, not a person.** For the VRD show, "live" is a `cloud.yml` switch; for guest-star, a plan flag; for PotD, private
  vs public build. Allow a page header like `switch: VRD_SNAP` and a tiny per-project status provider (a JSON file the project generates,
  e.g. from `scripts/live-switches.ts`), so `check` warns when a page says live and the switch is off, or the reverse. Also seen statuses
  outside the six: "live but unlinked" (axisless Tube), "on a branch, not merged" (VRD, PotD), "private build" (PotD). Probably map these to
  the existing six plus a free-text `note`, rather than growing the list **(my recommendation)**.
- **G2. Coverage.** `check --coverage` lists code files no page claims ("19 source files and all of scripts/ and tests/ under no brief";
  the Road's rooms "left out of the write-up"). Warning or report only, with an ignore list.
- **G3. Fact lines.** An optional header `facts: [src/world/seats.ts: FOUR_NEWCOMER_WEEKDAY = 3]`-style entries (path + literal text or a
  regex that must occur). Catches false "built" claims and drifting numbers (VRD four-at-once, gymlog +35 / 25 entries, PotD DIGS_PER_DAWN)
  without hashing whole files. Axisless's stale-fact check is the precedent. Cheap; no model judgement.
- **G4. Delta pack.** `pack --since <stamp|commit|date>`: only pages whose stamp changed, plus a "what changed" header. Paul asked for exactly
  this on 3 Dec for an ongoing ChatGPT thread.
- **G5. Sibling repos.** guest-star's design lives in buffer-commit. Allow `code:` / `links:` paths outside the project root (e.g.
  `../buffer-commit/docs/DESIGN.md`) and stamp them like any file; warn, don't fail, when the sibling is missing.
- **G6. Packs are never committed as docs.** A one-line rule in the README, and perhaps a header the pack writes ("generated <date>, do not
  edit") that `check` recognises and warns on if it finds one inside the pages root. `PLANNING_BRIEF.md` is the cautionary example.
- **G7. Keep invariants ambient.** gymlog's lesson: rules you need without knowing you need them stay in CLAUDE.md, not behind a page.

## 10. The ontology idea

### Things that recur (types)

| Type | Seen as |
|---|---|
| Mechanic / rule | Road gestures and controls, VRD formats' rules, gymlog engine rules, PotD sigils and carvings, axisless game rules |
| Content item | Road floors, bosses, kits; VRD story seeds, news packages, specials; PotD creatures, nights; axisless measures, layouts, puzzles |
| Screen / surface | guest-star pages and apps (URL map), PotD Home, Dawn, Journal; VRD video kinds; gymlog tabs |
| Feature / format | VRD roll, Field Notes, Ranger Call, daily loop; guest-star recap / Photos; axisless Shade, Imposter |
| Switch / release state | VRD `cloud.yml` switches; PotD private / public build; guest-star plans |
| Decision | `PAUL.md` lines, gymlog "settled decisions, do not re-litigate", PotD "Paul's calls", guest-star DESIGN.md "agreed" |
| Finding / measurement | gymlog measured findings (go stale), VRD reviews and QC items (FIXED with commit), PotD COHERENCE rows |
| Evidence / source | gymlog evidence ledger and citations, axisless data series, VRD reference games |
| Term | PotD "one word per thing" glossary, guest-star "request" → "link", axisless 140 KB glossary |
| Brief / plan | VRD PLANNING_BRIEF, buffer-commit BUILD-*.md, IMPOSTER_PLAN |

### Relations that recur, and whether anything checks them

| Relation | Example | A check it would enable |
|---|---|---|
| replaces / supersedes | real replies replace missed-you notes; BUILD-LOOP supersedes BUILD-SETTINGS | a replaced page must not be live while its replacement is live (caught V1 missed-you, if statuses were true) |
| teaches → (before) uses | floor 64 teaches Ditto's swap before its boss; PotD text names the Trader before it exists | ordering: anything a content item uses must be taught/introduced on an earlier item (caught V5 Ditto, P3) |
| implemented-in | page → code file | v2 `code:` stamps already |
| switched-by | feature → `VRD_SNAP` | G1 |
| evidenced-by | gymlog rule → citation | warn when a rule marked "evidenced" has no evidence link (gymlog does this by hand) |
| measured-by / tested-by | finding → test or harness | stamp the test too; a finding goes stale when its harness changes |
| twin-of | gymlog reference section ↔ in-app text | link stamp both ways |
| decided-by | design page → PAUL.md line | none needed; a link is enough |

### Verdict

- **Plain `[[links]]` are enough for pack, the index and most staleness.** Nothing in the evidence needs a type system for those.
- **Typed links earn their keep for exactly two checks**, both backed by real misses: `replaces` (with the status rule) and an ordering
  relation (`teaches` / `introduces` before `uses` / `mentions`, ordered by a field the project names, e.g. floor number or night). Every
  other relation in the table is either already covered by stamps or is just navigation.
- **Page types** (`type: mechanic | floor | screen | decision | finding`) are cheap and useful for the index (group by type) and for pack
  recipes ("all mechanics floor 1-10 uses"), but should be free text per project, not a schema. Paul's "light process" note argues hard
  against a fixed ontology.
- **A generated diagram: not yet.** gymlog hand-drew three Mermaid systems diagrams; nothing I found shows anyone used them to decide
  anything, and Paul reads on his phone. If wanted, emit Mermaid for one pack slice on demand (`pack --mermaid`), never a whole-project
  graph. **(guess: the value is for an outside reviewer reading a slice, not for Paul.)**
- So: start with relation names allowed in the header (`replaces: [..]`, `teaches: [..]`, `uses: [..]`) that behave as ordinary links for
  pack and stamps, and add the two checks. That gets most of the ontology's payoff at near-zero upkeep.

## 11. The best second project

**The VRD show itself (`victory-road-daily` main: `docs/guide/` and the built / agreed / live lists in `.claude/STATE.md`).**

Why:
- It has by far the most evidence of the exact failures specdoc targets: the 22 Nov "confused with what's live", five "I thought we..."
  moments in two weeks (19 Nov to 2 Dec), the 26 Nov nine-fault guide review, STATE.md rewritten twice, weekly ChatGPT handovers, three wrong claims from memory of a
  doc in one day.
- It is active daily (last commit 5 Dec); gymlog (last 14 Oct), guest-star (25 Nov), PotD (24 Nov) and axisless (23 Nov) are quiet, and a
  tool adopted in a quiet project proves nothing.
- It tests something the Road does not: status that comes from switches (G1), via the `LIVE.md` generator that already exists. Its page
  kinds (formats, video kinds, story threads, decisions) differ from the Road's (floors, mechanics, kits), so it is a fair test of
  "nothing Road-specific inside".
- It already reinvented stamps (news packages) and a generated status page (LIVE.md); specdoc would unify them rather than add a third
  system.

Caveats: it is the same git repo as the Road (a different checkout and folder), so it tests "copy one file into another folder" less hard
than a new repo would. If Paul resumes FORGE, **gymlog** is the best *portability* test: its engine reference is already written as typed
entries with file:line anchors, and its two biggest failures (stale backlog, stale review) are stamps' home ground.

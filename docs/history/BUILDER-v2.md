# Builder brief v2: specdoc

Paul agreed these nine on 5 Dec 2026. Why each exists, and where the idea came from: `RESEARCH.md` in this folder. The v1 brief is `BUILDER.md`; everything in it
still holds unless changed here. Read `tools/specdoc/specdoc.mjs`, its tests and README first.

## Hard rules (unchanged)
One file, Node 22+ built-ins only (`child_process` allowed for git, and the tool must still work with no git). Nothing project-specific. Windows paths work.
Do not commit, install anything, run the repo's suites, or edit anything outside `tools/specdoc/`. Tests: `node --test "tools/specdoc/*.test.mjs"`.
Aim to stay under ~650 lines for the tool. If something needs much more, stop and report.

## 1. Stamps (replaces free-text `verified`)
- A `links:` or `code:` entry may carry a stamp: `links: [kits@3f2a1c9b]`, `code: [src/a.ts@a1b2c3d4]`. A stamp is the first 8 hex chars of SHA-256.
- File stamp: the file's bytes with CRLF turned into LF. Page stamp: the target page's `status` + `summary` + body (NOT its header stamps, links or title,
  so re-stamping one page never makes its dependants look changed).
- `check`: recompute every stamp on every run. A mismatch is a WARN `<file>: <target> changed since stamped`. A built, on-preview or live page with `code:`
  entries and no stamps at all is a WARN `no stamps` (once per page). Never write files during `check`.
- `specdoc stamp <id>...` and `specdoc stamp --all`: rewrite those pages' headers so every `links:` and `code:` entry carries its current stamp. Preserve everything
  else in the file byte-for-byte (key order, body, line endings). Print which entries changed. A missing target is an error and that page is not rewritten.
- `verified` stays accepted as a free-text key (old pages) but is no longer documented as the mechanism.
- Stamps are stripped wherever an id or path is used (link resolution, pack, index).

## 2. Leftover markers
WARN when a `built`, `on-preview` or `live` page body contains `TODO`, `TBD`, `???` or `NEEDS CLARIFICATION` outside code fences.

## 3. Status rules and derived reverse links
- WARN when a `live` page links to a `planned` page.
- WARN when `superseded_by` names a page that is itself `dropped` or `superseded`.
- Reverse links are derived, never written: `index` gains nothing visible, but `pack` shows under each page's status line `Replaces: <titles>` (pages whose
  `superseded_by` is this page) when any are in the pack or left out. Keep it to that; no "linked from" lists in output (noise).

## 4. Briefs
- `pack --brief <name>` reads `<root>/briefs/<name>.md`. A brief has a header (`title`, `ids: [..]`, optional `depth`, optional `full: [..]`) and a body with two
  sections marked by headings `## Asking` and `## Questions`. Output: `# title`, the Asking text, the pages, then the Questions text last.
- Files under `<root>/briefs/` are NOT pages: skip them in loading, check and index. `check` validates briefs: header present, ids resolve.
- Command-line ids/depth/title override the brief's. Plain `pack <ids>` keeps working without a brief.

## 5. Linked pages as summaries
Named pages (and any in `full:` or `--full <ids>`) appear in full. Pages pulled in only by links appear in ONE table at the end, `## Also referenced`, columns
title, status, summary. `--full-links` restores v1 behaviour. `[[id]]` to a summary-only page renders as the title in bold (it is in the pack).

## 6. History blocks
Text between `<!-- history -->` and `<!-- /history -->` is left out of packs unless `--history`. `check` errors on an unclosed history block.
Word counts for the size warning exclude history blocks.

## 7. Pack header and size
- Under the title: `Packed <YYYY-MM-DD> from <short sha>` with `+dirty` when the pages root has uncommitted changes (`git status --porcelain -- <root>`),
  or `Packed <date>` with no git. Date in UTC.
- On stderr: estimated tokens (words x 1.35, rounded) and per-page words. `--budget <tokens>`: exit 1 when over, after writing nothing.

## 8. Order
Named pages in the order given; linked pages in breadth-first order of first mention (header `links` first, then body `[[id]]`s in reading order), not alphabetical.
The contents list is dropped (the summary table and headings do its job); the status goes in each heading: `## Title (built)`.

## 9. JSON for agents
- `index --json`: deterministic array of `{ id, title, status, summary, file, links, code, stale: [...] }` where `stale` lists entries whose stamp mismatches.
- `list [--status s[,s]] [--json]`: one line per page `id  status  title`, filtered.

## Also
- Update README (stay under ~170 lines) with stamps first, as the headline feature.
- Tests for every item above, including: stamp round-trip leaves the body and line endings unchanged; editing a target page's body flags dependants; editing its
  links does not; CRLF vs LF file gives the same stamp; briefs ignored as pages; budget exit; dirty detection with a temp git repo (skip that test if git is absent).
- Report back: files, line counts, the test summary pasted, a smoke run (stamp, edit, check, pack --brief), and every deviation with its reason.

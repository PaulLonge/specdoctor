# Builder brief v3: specdoc

Paul said "build the whole thing" on 6 Dec 2026. Why each item exists: `RETRO.md` sections 9 and 10 (evidence from his projects). v1 and v2
briefs (`BUILDER.md`, `BUILDER-v2.md`) still hold unless changed here. Read `tools/specdoc/specdoc.mjs`, its tests and README first.

## Hard rules
One file, Node 22+ built-ins only (`child_process` for git; everything except `--since` must work with no git). Nothing project-specific. Windows paths work.
Do not commit, install anything, run the repo's suites, or edit anything outside `tools/specdoc/`. Tests: `node --test "tools/specdoc/*.test.mjs"`.
Aim to stay under ~1,000 lines for the tool. Every new header key below is optional; every v2 page and test must keep working unchanged.

## 1. Page types
- `type:` free text (e.g. `mechanic`, `floor`, `decision`). No fixed list; never validated beyond "one word or hyphenated words".
- `index`: when any page has a type, add a Type column. `index --json` and `list --json` gain `type`.
- `list --type t[,t]` filters (combines with `--status`). `pack --type t[,t]` adds every non-retired page of those types to the named pages.

## 2. Typed relations
- `replaces: [ids]`: a list key that behaves exactly like `links` (resolved, stamped, packed, followed by depth) and also:
  - WARN `<A> replaces <B>, but <B> is still <status>` when A is built/on-preview/live and B is not dropped/superseded.
  - WARN when B has a `superseded_by` naming a page other than A.
  - The derived "Replaces:" line in packs (v2 item 3) uses both directions: pages whose `superseded_by` is this page, and this page's `replaces`.
    The "Replaced by" line likewise uses `superseded_by` or any page whose `replaces` names it.
- `teaches: [terms]` and `uses: [terms]`: free-text terms, not page ids (a term may happen to equal a page id; that does not make it a link).
  Ordering comes from a number in the header: key `order` by default, or the key named by `orderKey` in `specdoc.json` (e.g. `floor`).
  For every non-retired page P that `uses` term t:
  - WARN `uses "t" but no page teaches it` when no non-retired page teaches t (this also catches spelling slips).
  - WARN `uses "t" (order n) before it is taught on <id> (order m)` when P has an order, and every teaching page with an order has order > n.
    A page may teach and use the same term (same order is fine). Pages without an order are skipped by the ordering rule only.
  - WARN on a non-number order value.
- Terms are matched case-insensitively after trimming.

## 3. Fact lines (the strongest new check)
- A fenced block in the body opened with ` ```facts ` holds one fact per line (blank lines and `#` comments skipped):
  - `path: NAME = value`: the named constant has this value.
  - `path: has "literal text"`: the text occurs in the file.  `path: lacks "literal text"`: it does not.
- Paths resolve from the project root, like `code:`. For `.json` files, NAME is a dotted path (`floors.9.label`, numeric parts index arrays) and value
  is parsed as JSON when it parses, else as a string; compare by `JSON.stringify` equality.
- For other files, NAME is an identifier. Find the FIRST line where it is assigned: `NAME = v`, `NAME: Type = v`, `NAME: v` (object literal or YAML),
  `"NAME": v`; not preceded by a word character, `$` or `.`. The actual value is the rest of the line with any trailing `//` or `#` comment, then a trailing
  `,` or `;`, removed and trimmed. Compare after stripping one pair of matching quotes (`'`, `"`, `` ` ``) from both sides. Numbers compare as text after that
  (`4` vs `4.0` differ; keep it literal and documented).
- By status:
  - built / on-preview / live: a failing fact is an ERROR `fact fails: <line> (file says <actual>)` or `(NAME not found)`; a missing file is an ERROR.
  - planned: not checked.
  - dropped / superseded: a fact that still HOLDS is a WARN `retired page's fact still holds: <line>`. This is the "we replaced X but the code still does X"
    check (VRD missed-you notes, 20 Nov). Failing facts on retired pages are expected and silent.
- `index --json` gains `facts: [{ line, ok, actual }]` for checked pages. Facts are not stamped and not part of `pack` output (they stay in the body
  text as a fenced block; render them as they are).
- Fact blocks inside history blocks are ignored.

## 4. Status from a source (G1)
- `switch: NAME` in a page header. `specdoc.json` `switches: "<path from project root>"` names a JSON file the project generates: an object of
  `NAME -> value`. Value `true`, `"on"` or `"live"` means live; `false`, `"off"` or `""` means not live; any other status word means that status.
- WARN when the page's status disagrees: `switch NAME is on but the page says built` / `page says live but switch NAME is off`.
  A page with `switch:` whose NAME is missing from the file: WARN. A `switch:` with no `switches` config, or a missing or invalid switches file: ERROR.
- `index` shows nothing new; JSON gains `switch` and `switchValue`.

## 5. Coverage (G2)
- `specdoc coverage [--json]`: reads `coverage: { "src": ["dir", ...], "ignore": ["glob", ...] }` from `specdoc.json` (paths from the project root).
  Lists every file under the src dirs (skip dot-dirs and `node_modules`) not claimed by any non-retired page's `code:`. A `code:` entry may be a directory
  (trailing `/` optional) and then claims everything under it. A second section lists files claimed ONLY by retired pages (code left behind by dropped
  features). Globs: `*` (no slash), `**` (any), `?`; match against the project-relative path with `/` separators.
- Text output groups files by directory with counts, then totals: `N files, M claimed, K unclaimed, R claimed only by retired pages`. Always exit 0
  (a report, not a gate); exit 2 when the config is missing.
- Directory stamps: a `code:` entry that is a directory stamps as hash8 of the sorted lines `relpath\0filestamp` for every file under it (same skips).

## 6. Delta pack (G4)
- `pack --since <git ref | YYYY-MM-DD>`: a date resolves to the last commit before that date's 00:00 UTC (`git rev-list -1 --before=...  HEAD`).
  Read every page under the root at that commit (`git ls-tree -r --name-only <sha> -- <root>` then `git show <sha>:<path>`; skip briefs) and compare with now.
- Output gains `## What changed since <ref> (<short sha>, <YYYY-MM-DD>)` right after the Asking text: a table `Page | Change` where change is
  `new`, `removed`, `status planned -> built`, `edited` (body or summary changed), or `renamed id` when the file is the same but the id differs. Unchanged pages
  are not listed. If no ids, brief or `--type` are given, the new and changed (not removed) pages become the named pages.
- Without git, or with an unknown ref: usage error, exit 2.

## 7. Sibling paths (G5)
- `code:` and `links:`-file paths and fact paths may point outside the project root (`../other-repo/docs/x.md`). They are resolved, stamped and checked
  like any file. A missing path OUTSIDE the project root is a WARN `sibling not found: <path>` (never an error, including for facts), and `stamp` leaves that
  entry as it is instead of failing the page.

## 8. Packs are never docs (G6)
- Every pack's first line is `<!-- specdoc pack: generated <YYYY-MM-DD>, do not edit; regenerate with specdoc pack -->`.
- `loadPages` skips any `.md` under the root whose first line starts with `<!-- specdoc pack`; `check` WARNs `pack output saved inside the pages root`
  for each one. README gains one line: packs are regenerated, never committed as docs.

## 9. Data in packs
- Brief header `data: [path, path#dotted.path]` and `pack --data <path[#dotted.path]>` (repeatable or comma-separated): after the pages and before the
  Questions, a `## Data` section with `### <path>` and a fenced block of the file (or, for a `#path` into a `.json` file, `JSON.stringify(value, null, 2)`
  of that subtree). Counted in the size estimate and budget. A missing file or path is a usage error.

## 10. Map on demand
- `pack --mermaid`: append a `## Map` section with a ` ```mermaid ` `flowchart LR` of the pages in the pack (full and summary): node label `title (status)`,
  solid edges for links, dashed edges labelled `replaces` for replaces/superseded_by, and edges labelled with the term from a page that teaches t to each
  page in the pack that uses t. Node ids must be mermaid-safe (map page ids to `n0`, `n1`...). Never a whole-project graph: only the pack's pages.

## Also
- `check` stays read-only. `specdoc.json` keys: `maxWords`, `orderKey`, `switches`, `coverage`; unknown keys are a WARN.
- README stays under ~230 lines: add a short "Ontology" section (type, replaces, teaches/uses, facts, switch) with one example page, plus coverage, `--since`,
  `--data`, `--mermaid`. Facts and stamps are the two headline checks: stamps say "this changed", facts say "this is still true".
- Tests for every item, including: each fact form passing and failing on a temp file; JSON dotted path into arrays; `NAME: Type = v`; first assignment wins;
  retired page fact-still-holds warning; replaces warnings; teaches/uses ordering with orderKey; switches file states; coverage with a directory claim, an
  ignore glob and a retired-only file; directory stamp changes when a file under it changes; `--since` with a temp git repo (skip if no git); pack first-line
  marker and the loader skipping it; sibling path missing is a warning; `--data` with a JSON subpath; mermaid output shape.
- Report back: files and line counts, the test summary pasted, a smoke run on a temp project exercising facts, replaces, teaches/uses and coverage,
  and every deviation with its reason.

# Research: adopt, extend or build? (5 Dec 2026)

Three agents read the SOURCE of 13 related tools (shallow clones, read only, nothing run). This replaces BRIEF.md section 5, which was from page summaries.
Paul's question: for his future projects, use one of these, modify one, or build our own?

## Verdict: keep building specdoc, borrow ideas

No tool does all of: one status set for design pages, a generated index, and packing a linked slice for another AI. Every candidate costs a runtime
dependency or per-change ceremony, which breaks "nearly-free maintenance" and "copy one file into another project". Licences are no obstacle to borrowing ideas.

| Tool | Licence | Alive (last commit) | Verdict | Worth borrowing |
|---|---|---|---|---|
| OpenSpec | MIT | 3 Dec 2026, ~150 contributors | ideas only | stale-marker errors; telemetry on by default (avoid) |
| GitHub spec-kit | MIT | 4 Dec 2026, ~372 | ideas only | `analyze` prompt: severities, capped findings, placeholder hunt. Its Status line is never updated by anything |
| claude-plugin-sdd | MIT | 9 Nov 2026, ~5 | ideas only | reverse links derived, never written; supersede/status consistency; code-file markers |
| Backlog.md | MIT | 4 Dec 2026, ~64 | ignore (task tracker) | `--plain`/`--json` output for agents; tool-owned marked sections |
| Doorstop | LGPL-3.0 | 2 Dec 2026, ~72 | ideas only | **suspect links: content stamps stored on each link** |
| StrictDoc | Apache-2.0 | 5 Dec 2026, ~61 | ideas only | code markers pointing back at requirements, hard errors both ways |
| sphinx-needs | MIT | 5 Dec 2026, ~78 | ideas only | conditional links (a live item may not link to a planned one); needs.json |
| adr-tools | GPL-3.0 | 2020, dead | one idea | one command to supersede |
| log4brains | Apache-2.0 | Dec 2024, dormant | ignore | last-edit date from git |
| repomix | MIT | 5 Dec 2026, ~90 | ideas only | instruction file placed last; token budget; per-file "full or listed only" |
| gitingest | MIT | core quiet since Aug 2025 | ideas only | commit stamp; estimated tokens |
| code2prompt | MIT | 3 Nov 2026, ~43 | ideas only | ask before content, answer format after |
| llms.txt | Apache-2.0 | 4 Dec 2026 (v2.1) | format only | INDEX.md could take llms.txt shape if ever published; v2 dropped its own "expand to one file" tool |

Repomix cannot replace `pack`: it selects by file pattern, cannot follow `[[id]]` links, drop retired pages or rewrite ids.

Two findings worth remembering: Doorstop and StrictDoc both document code-drift hashing that their code never re-checks (Doorstop hashes only on review;
StrictDoc writes HASH and never reads it). And the SDD plugin's own docs say features are unbuilt that are built. Drift tools drift too.

## Proposed specdoc v2 (not agreed)

Check:
1. **Stamps** (Doorstop's idea, done properly). `code:` and `links:` entries carry a short content hash, `path@3f2a1c9b`. `check` recomputes them every run and warns
   "changed since stamped". `specdoc stamp <id>|--all` is the one step after re-reading. Page stamps hash status, summary and body (never the stamps themselves);
   file stamps hash bytes with CRLF normalised. Replaces free-text `verified`. Chosen over the git-log variant because it needs no git, survives rebases and squashes,
   and works on uncommitted files. It also fixes the "three drifting copies": a page that summarises a data file stamps that file.
2. **Leftover markers:** TODO, TBD, ??? on a live, built or on-preview page is a warning.
3. **Status rules:** a live page linking to a planned one is a warning; reverse links ("replaces", "linked from") are derived, not written.

Pack:
4. **Briefs:** a saved recipe file (ids, depth, title, an "asking" section rendered first, questions rendered last). `pack --brief <name>`.
5. **Linked pages as one-line summaries** by default; named pages in full. The biggest lever on length.
6. **History blocks** (`<!-- history -->...<!-- /history -->`) left out of packs.
7. **Source stamp** (commit, dirty flag, date) and an estimated size, with `--budget`.
8. **Order by first mention.**

Agents:
9. `index --json` / `list --status live --json`.

Later or optional: copying referenced data into a pack (Road wants it for floors-kanto.json); code markers in source files; a consistency-review prompt (aim 8).
Not borrowed: change folders and delta specs, SHALL/MUST requirement language, YAML items, a custom grammar, Sphinx, template engines, tokenisers, telemetry, edit-only-through-the-CLI.

Raw clones (temporary): the session scratchpad's research/ folder.

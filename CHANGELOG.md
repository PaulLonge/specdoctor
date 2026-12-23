# Changelog

## 1.3.1 — 2026-12-23

- **The rules block is half as long** (8 rules, was 11): every session loads it, and the hooks already say the rest when it matters. Run
  `specdoc init --rules CLAUDE.md` again (and `--agents agents-md` where used).

## 1.3.0 — 2026-12-23

- **To-do lists** (`docs/todo/YYYY-MM-DD-what.md`): one dated file of tick boxes per piece of work. `specdoc todo` counts them and gathers
  what waits on the human (`"human"` in `specdoc.json`) as one numbered list. SessionStart names the unfinished lists, Stop asks once for a
  finished one to be deleted, `check` warns about finished, undated and empty lists.
- **Rule 9** in the rules block now says so. After updating, run `specdoc init --rules CLAUDE.md` (and `--agents agents-md` where used).

## 1.2.1 — 2026-12-11

- A global install (`npm install -g specdoctor`) is now a first-class way to run it: init, setup and the hooks write plain `specdoc` (from the PATH), so one `npm update -g specdoctor` updates every project and no copy lives in the repo. `init --mcp` writes `specdoc mcp` for it.
- On Windows, `init --mcp` starts an npm command (`npx`, `specdoc`) through `cmd /c`, which Claude Code needs there.
- 1.2.0 was tagged but never reached npm; 1.2.1 carries it.

## 1.2.0 — 2026-12-11

Cold start: plug specdoctor into an existing project with one command; the pages get written as the work reaches the code.

- **`specdoc setup`**: init, the rules block in every agent file that exists (CLAUDE.md, also when only `.claude/` exists;
  AGENTS.md; Cursor; CLAUDE.md when none), the Claude Code hooks when CLAUDE.md is among them, then the areas and one area page
  per area (a survey draft with its boundary fact, stamped and indexed; no detail pages). Never overwrites; a re-run changes
  nothing. Prints what it did and one next step. The README's quick start is now `npx specdoc setup`.
- **Hooks**: a read or edit in an area whose page is still a survey draft gets one short note per area per session asking for
  2-3 lines of purpose when the task is done; Stop asks once per session, only after an edit in such an area (at `warn` a
  message to the person, at `observe` nothing). Editing an unclaimed file that 3 or more files import and that is settled gets
  one note per session suggesting a page (SessionStart keeps the candidates; the edit costs one `git log` of that file).
- **Overview**: `Area pages: N of M written` while any area page is still a draft.

**The layered overview**: the agent can say what is going on in a project of any size.

- `overview` (and the SessionStart hook) holds to 600 tokens at most whatever the project's size, shrinking its limits step by
  step when it would run over. Up to 12 areas still print one line each; past that, the areas that matter now get a line (owed
  work first, then files committed in the last 14 days, then size) and the rest are named on one line with their file counts.
  Each area line says what is owed and changed there. It ends with how to open an area.
- `overview <area> [--json]`, and the MCP `overview` tool with `area`: one area in about 500 tokens: its purpose (specdoc.json
  or its `type: area` page), folders with file counts (a big area's sub-folders, found under a wrapper folder), pages (owed first,
  then by how recently their code changed), owed and planned work there, uses / used by with import counts, recent changes. The
  name may be an area, one of its folders or a path inside it; an unknown name lists the close ones.
- `areaCard(model, name, { short: true })` gives a 150-token form of the same, for a hook to hand an agent entering an area.
- The model gains `recent` (one 14-day git log). VRD session start stays about 1.1-1.3 s.

Found trying both on a fresh copy of a 1,500-file game (29 areas after `setup`):
- Survey drafts no longer count as owed work when ranking areas (after `setup` every area had one, so "matters now" just meant
  "biggest"), and the Owed line says to write them as work reaches them, not all at once. An area's card no longer shows a
  draft's survey boilerplate as its purpose.
- A folder fact's result is kept in `.specdoctor/fact-cache.json` while no file under the folder changes (checked by listing,
  nothing opened): the first session of the day on a cold disk took 19 s in a project with a 2,900-file folder fact.
- Hook input with a byte-order mark (Windows PowerShell adds one when it pipes) no longer makes a hook silently do nothing.

## 1.1.1 — 2026-12-11

Session start in big projects. Turning the hooks on in five real repos showed the session-start overview taking 5 to 27 s (the
hook's timeout is 30 s); it now takes 0.8 to 2.5 s there.

- Folder facts never open images, audio, video, fonts, archives or files over 1 MB, and remove comments only from files whose
  text holds the words (a `site/: code-lacks` fact over 2,937 files: 26 s to under 1 s).
- One run reads each file once for all its facts (a project with 239 pages: 5 s to 1.6 s).
- The import graph keeps what each file says in `.specdoctor/parse-cache.json` (size and mtime keyed; resolution always fresh;
  written only where `.specdoctor/` exists), so a run re-reads only changed files (1,500 code files: 3 s to 0.9 s).
- The file list asks git once for deleted files instead of checking all of them on disk.

## 1.1.0 — 2026-12-11

- **Usage counters**: `.specdoctor/usage.json` (local, gitignored) counts per page how often it reached the agent, was owed and was
  stamped, stamps that changed nothing and automatic stamps (when stamp events carry `pageChanged` / `auto`), and which pages
  are read in the same session. Updated with every trail event that names pages; about 2 ms per event; never fails a hook.
- `specdoc usage [--json]`: the table, and "re-stamps that changed nothing: N of M" (is stamping a ritual?).
- `specdoc prune [--days N] [--json]`: read-only suggestions: pages not delivered, owed or edited in N days (default 42), and
  small pages in one area to merge. The map's Prune lens shows both lists.
- `coverage` starts with which unclaimed code deserves a page first (settled, most imported) and what is still changing (a page
  can wait); `--json` adds `ranked`. `survey` drafts settled files first and marks changing ones.
- `overview` adds one `Usage:` line only when prune has idle pages or most re-stamps changed nothing.
- **Code-aware stamps**: a code file (or anchor) is stamped on its code with comments removed and whitespace normalised, so a comment or
  formatting edit no longer makes its pages "changed since stamped". Old raw-bytes stamps still count as fresh; `stamp` writes the new form.
- **Is the change relevant?** In git, each changed entry gets a verdict from the diff since the stamp and what the page states:
  `likely` (with the names or numbers that overlap), `unlikely`, or `unknown`. Shown in `check`, `stale` (and `--json`) and the MCP check.
- **Hooks**: an edit that leaves a page owed sends the changed lines and only the page lines that name them (not the whole page), with a
  suggested fact when a stated name or number changed. Stop blocks only for `likely`/`unknown` pages; `unlikely` pages whose facts pass
  are stamped automatically and listed in one line.
- **Stamp events**: the trail's `stamp` event is one per page, with `pageChanged` and `auto`.
- **`status: sketch`**: for code still churning; may claim code, never owed a stamp, shown like planned; facts checked as warnings.

- Anchors: a regex literal right after `=>`, `<` or `>` is read as a regex, so a bracket inside it no longer stretches the
  function to the end of the file (which made its pages owed on unrelated edits).
- Faster: the bracket scan of a file is done once per run, not once per anchor; the session-start overview on this repo went
  from about 1.9 s to 0.8 s.
- The rules block gained one line (status sketch): run `init --rules <file>` again to clear "rules block out of date".

## 1.0.1 — 2026-12-11

- `init` writes `npx specdoc` (installed from npm) or `npx -y specdoctor` (run from the npx cache) into the rules, hooks and
  MCP config, not the path of npm's cache folder. Vendored copies still write `node <path>/specdoc.mjs`.
- README quick start uses npm.

## 1.0.0 — 2026-12-11

First public release. Node 22+, built-ins only, no dependencies.

- **Pages**: small design pages in `docs/pages/` with a status (`planned`, `built`, `live`, `dropped`, `superseded`); a generated
  `INDEX.md`; `pack` to hand pages to another AI or a person.
- **Stamps and claims**: a page claims the code it describes; a hash taken when it was last read; `check` says "changed since
  stamped" when the code moves on.
- **What it could not read**: every import is resolved, external or unresolved; `areas --unresolved` lists the misses and the
  overview says when they matter, so a clean boundary is never mistaken for a complete one.
- **Anchors**: claim a symbol, not a whole file (`src/limiter.js#allow`).
- **Facts**: a fenced block of assertions proved against the code on every run (values, text, regex, typed facts).
- **Boundaries**: imports read for JS/TS, Python, Rust, Java/Scala/Kotlin, Go and C/C++, so "area ui never uses store" can fail.
- **Overview and agents**: a one-screen `overview` for the start of a session; Claude Code hooks with three levels (observe,
  warn, block); `init --agents` for AGENTS.md (Codex, Jules, Amp) and Cursor rules.
- **Map and serve**: a zoomable map of the project (paper and night looks); `serve` shows it live, with comments between you and
  the agent.
- **MCP server**: `specdoc mcp`, seven read-only tools over stdio; `init --mcp`.
- **Adoption**: `check --baseline-write` records known problems so only new ones fail; `check --sarif` for code scanning; a
  GitHub Action (annotations and a job summary).
- **Demo**: `examples/demo`, three deliberate problems with a one-line fix each, replayed by a test.
- Dropped before release: the 3D map view and the terminal, amber and blueprint skins.

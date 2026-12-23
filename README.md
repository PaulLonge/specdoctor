# specdoctor

**Your AI agent reads your README. Who checks whether it's still true?**

[![CI](https://github.com/PaulLonge/specdoctor/actions/workflows/specdoctor.yml/badge.svg)](https://github.com/PaulLonge/specdoctor/actions/workflows/specdoctor.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![node >=22](https://img.shields.io/badge/node-%3E%3D22-brightgreen.svg)](https://nodejs.org)
[![dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](#quick-start)
[![npm](https://img.shields.io/npm/v/specdoctor.svg)](https://www.npmjs.com/package/specdoctor)
[![MCP Registry](https://img.shields.io/badge/MCP_Registry-listed-0a7ea4.svg)](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.PaulLonge/specdoctor)

[![A terminal: specdoc check finds three problems in the demo, three small fixes, and check passes](docs/media/demo.gif)](examples/demo/README.md)

AI coding agents work from the documentation they can find. In a big codebase they can't read everything, so they lean on READMEs,
design notes and instructions. But documentation drifts, and an agent will confidently build on a decision the code abandoned
months ago.

specdoctor keeps design documentation connected to the code it describes, and makes the claims that matter checkable.

(The project is **specdoctor**; its command is **specdoc**, the file `specdoc.mjs`.)

## See it in one minute

```
git clone https://github.com/PaulLonge/specdoctor
cd specdoctor/examples/demo
node ../../specdoc.mjs check --project .
```

```
ERROR limiter.md: fact fails: src/limiter.js: MAX_REQUESTS = 100 (file says 60)
ERROR ui-and-store.md: fact fails: area ui never uses store (1 import breaks it: src/ui/banner.js:2 imports "../store.js")
WARN store.md: src/store.js changed since stamped
1 pages changed since stamped (specdoc stale)
4 pages, 2 errors, 1 warnings
```

A tiny project broken on purpose, in the three ways design pages rot: a number the code no longer has, an import the design
forbids, and code that changed since anyone read its page. [The demo's README](examples/demo/README.md) explains each one and the
one-line fix for each.

## How it works

- **Small design pages** in `docs/pages/`: one page per feature, decision or area, each with a status (`planned`, `built`, `live`,
  `dropped`, `superseded`).
- **Claims**: each page names the files or symbols it describes (`src/limiter.js#allow`).
- **Stamps**: a hash of the claimed code, taken when someone last read the page against it. When the code changes, `check` says
  "changed since stamped": go and look. It does not say the page is wrong.
- **Facts**: a fenced block of assertions checked against the code on every run: `src/limiter.js: MAX_REQUESTS = 60`,
  `area ui never uses store`, a text or regex that must (or must not) be there. A failing fact means page and code disagree.
- **Boundaries**: imports are read (JS/TS, Python, Rust, Java/Scala/Kotlin, Go, C/C++), so the intended architecture can be
  written as facts and broken dependencies fail.
- **Agent integration**: a one-screen `overview` at the start of each session; with Claude Code hooks, the pages for a file arrive
  when it is read and edits leave them owed until re-read; other agents get the same rules in AGENTS.md or Cursor rules.
- **Overview and map**: what exists, what is planned and what needs attention, for the agent and for you.

A model can propose pages. Deterministic checks decide what passes.

## Quick start

Node 22+. No npm dependencies, no build step, no model API needed. Git is used if present, never required.

```
npm install --save-dev specdoctor
npx specdoc setup                      # pages, rules for your agent, hooks, one page per area; your agent fills them in as it works
npx specdoc check                      # run it with your tests: errors exit 1
```

Just looking? `npx specdoctor overview` runs it without installing. Prefer no npm at all? Copy `specdoc.mjs` and `lib/` into
the project (e.g. `tools/specdoc/`) and run `node tools/specdoc/specdoc.mjs`; the rules and hooks then name that path.

You don't have to document everything. Start with the one area that hurts and a handful of facts; `coverage` lists what no page
describes yet.

### In pull requests (GitHub Action)

Failing facts, broken boundaries and other check errors fail the job; "changed since stamped" is only a warning asking for a
re-read. Findings show as annotations on the page files and as a table in the job summary.

```yaml
# .github/workflows/specdoctor.yml
name: specdoctor
on: [push, pull_request]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: PaulLonge/specdoctor@v1
        with:
          fail-on: error      # error (default) | warning | none
          # path: .           # project root
          # pages: docs/pages # pages folder, relative to path
```

### Other agents (Codex, Jules, Amp, Cursor)

specdoctor is not tied to Claude Code:

```
node specdoc.mjs init --agents agents-md   # AGENTS.md: Codex, Jules, Amp and others
node specdoc.mjs init --agents cursor      # .cursor/rules/specdoctor.mdc (alwaysApply)
node specdoc.mjs init --agents all         # CLAUDE.md + AGENTS.md + Cursor
```

Re-running replaces only specdoctor's block between the `<!-- specdoc:rules -->` markers. Only Claude Code has hooks
(`init --hooks`); other agents get a rule to do by hand what the hooks do: `overview` at session start, `which <file>` before
editing a file (the pages that claim it), `check` before finishing.

### MCP server

Any agent that speaks MCP (Claude Code, Cursor, Codex and others) can ask specdoctor directly. The server is read-only: the overview,
the pages that claim a file, a page with its fact results, a search, the check results and the areas. It cannot change a file or
stamp a page (stamping follows a re-read).

```
node specdoc.mjs init --mcp          # merges .mcp.json (Claude Code) and prints the Cursor and Codex snippets
node specdoc.mjs init --mcp --npx    # the same, with the npx form below (no vendored copy)
```

Without a vendored copy, the simplest entry is npx. Claude Code's `.mcp.json` or Cursor's `.cursor/mcp.json`:
`{"mcpServers":{"specdoctor":{"command":"npx","args":["-y","specdoctor","mcp"]}}}`.
Codex, `~/.codex/config.toml`: `[mcp_servers.specdoctor]` with `command = "npx"` and `args = ["-y", "specdoctor", "mcp"]`.
With the tool vendored in the project, use `"command":"node"` and `"args":["path/to/specdoc.mjs","mcp"]` instead (what `init --mcp` writes).

### Adopting it on an existing project

Run `node specdoc.mjs check --baseline-write` once. It records today's findings in `docs/pages/specdoc-baseline.json`; commit it.
From then on `check` and the Action report those as known and fail only on new problems (a new import breaking an already-known
boundary is new). `--no-baseline` ignores the file.

### Code scanning (SARIF)

`check --sarif` writes `specdoctor.sarif` (SARIF 2.1.0). In the Action, set `sarif: true` and upload it:

```yaml
permissions: { contents: read, security-events: write }
steps:
  - uses: actions/checkout@v5
  - uses: PaulLonge/specdoctor@v1
    with: { sarif: true }
  - if: always()
    uses: github/codeql-action/upload-sarif@v3
    with: { sarif_file: specdoctor.sarif }
```

### How hard the hooks hold the agent

`docs/pages/specdoc.json`: `"hooks": { "level": "observe" | "warn" | "block" }`. **observe** only logs to the trail; **warn** brings
pages and notes, but the end of a session only shows a message; **block** (default) sends the agent back once while pages it
touched are owed.

## Does it help an agent?

A blind trial on two public repos: 10 questions each, written from the code before any page existed, every question answered
3 times with specdoctor pages and 3 times with only the code (120 Sonnet agents), graded against the key by an Opus agent that
was not told which was which. Full method, raw runs, grades and caveats: [docs/trial/](docs/trial/README.md).

**[x-algorithm](https://github.com/xai-org/x-algorithm)** (X's "For You" feed: Rust, Scala, Python, ~2,450 files, README out of date):

| | Fully correct | Wrong answers | False claims | Tokens* | Time |
|---|---|---|---|---|---|
| With pages | **23 of 30** | **0** | **0** | 32k | 29 s |
| Code only | 12 of 30 | 3 | 11 | 33k | 34 s |

One question leaked: its page writer had been told the README was stale. Without it: 20 of 27 against 10 of 27, false claims
0 against 10.

**[fastify](https://github.com/fastify/fastify)** (51 tidy, well-documented files): no real difference: 25 vs 23 of 30 fully
correct, 1 vs 4 false claims, pages about 2.7k tokens dearer per question.

\* Beyond the ~99k tokens any agent spends starting up.

So: pages earn their keep where the code is big and its docs have drifted, which is where agents otherwise answer confidently
from a stale README. On a small, tidy codebase they cost a little and change little. Small numbers (30 runs a side, 3 of them per
question), one answering model, and the cost of writing the pages is not counted; the caveats are listed in the trial write-up.

## What specdoctor does not claim

- A fresh stamp does not prove the prose is right: only that someone re-read it after the code last changed.
- A passing fact proves only the condition it checks. `MAX_REQUESTS = 60` holding does not prove the limiter works; tests do that.
- Imports are read with regexes (optionally the project's own TypeScript or Python `ast`), not a compiler: imports built at
  runtime, macros and re-exports can be missed, so a clean boundary is "no import we could read breaks it".
- Design judgement stays human. specdoctor makes drift visible and important claims checkable. It does not replace tests, code
  review or engineering judgement.

MIT licensed. Local-first: nothing leaves your machine unless you turn on the optional model call.

What is planned, and what is not: [ROADMAP.md](ROADMAP.md). Contributing: [CONTRIBUTING.md](CONTRIBUTING.md).

---

**The rest of this file is the full reference.**

## v6: the project explains itself

A map of the whole codebase by intent and status (what each part is for, what is built, planned or dropped), kept true by checks against
the code, that both the agent and the human can navigate. `specdoc.mjs` now needs the `lib/` folder next to it (still Node built-ins only).

| | What | Command |
|---|---|---|
| 1 | **Overview**: one screen (~500 tokens) every session starts with: the project, its areas, what is owed, what is planned | `overview` |
| 2 | **Architecture**: which area uses which, from the imports; the intended shape as boundary facts that `check` proves | `areas`, facts |
| 3 | **Pages arrive on their own**: reading a file brings the pages that claim it (~100 tokens each, once a session) | hooks |
| 4 | **Born with the code**: a new file must be claimed; an edit leaves its pages owed; the agent is sent back once to settle them | hooks |
| 5 | **Survey**: drafts areas, page skeletons and proved facts for an existing project in seconds | `survey`, `suggest` |
| 6 | **Decisions from chat** (optional): what the human said that reads like a decision, quoted verbatim, proposed as pages | hooks, `decisions` |
| 7 | **The map**: one self-contained HTML file, phone-first, four lenses (Explore, Investigate, Plan, Prune), two skins (paper, night) | `map` |

### Areas and imports

An **area** is a part of the project. With no configuration they come from the folders: each top-level folder holding code is an area; a
container (`src`, `lib`, `packages`, `apps`, ...) gives one area per subfolder; code at the root is `root`. A folder of files the map cannot
read (`.strato`, `.bot`, `.proto`: any extension that is not documentation, data, configuration or media) is an area too, and its files
count in `areas` (they are not parsed and need no page). Tests (`test/`, `__tests__/`, `*.test.*`, `*_test.*`, `test_*.py`, `*Test.java`...)
and a vendored copy of specdoctor (a folder other than the root holding `specdoc.mjs` and `lib/project.mjs`) make no area, are not counted
in `areas` and are never owed a page in the overview, the hooks or `survey`. Name, merge and describe them
in `specdoc.json` (configured areas replace the derived ones):

```json
{ "areas": { "road": { "folders": ["packages/road"], "purpose": "The daily Road." }, "show": "packages/show", "tools": ["tools", "scripts"] },
  "aliases": { "@show": "packages/show/src" }, "entries": ["worker/index.ts"], "project": { "about": "One line on what this is." } }
```

Imports are read from JS/TS (`import`, `export ... from`, `require`, `import()`), Python (absolute, relative, and a module with a unique
file name when a script folder is put on `sys.path`: never a standard-library name, so `import types` is not a project file called `types.py`,
and in the importer's own top folder unless that file mentions `sys.path`), HTML (`<script src>`, `<link href>`) and CSS (`@import`). Specifiers resolve
relative paths, `.js` written for `.ts`, `index` files (from a `.ts`, `.tsx` or `.d.ts` file `../fastify` is `fastify.d.ts` before `fastify.js`, as in TypeScript), tsconfig/jsconfig `paths`, `aliases` and workspace package names.

Other languages are read with regexes too, against one index per run:

- **Rust**: crates from `Cargo.toml` (`[package]` or `[lib]` name, hyphens read as underscores), and any other `lib.rs`/`main.rs` as a
  crate root (Bazel-style trees have no `Cargo.toml`: `use xai_feed_pipeline::...` finds `feed-pipeline/lib.rs` when that folder's
  words are all in the name). `mod x;` (with `#[path]`) and `use` trees (`crate::`, `self::`, `super::`, another crate, groups and
  renames) link to the deepest module file the path names. `std`, `extern crate` and crates not in the project are external.
- **Java, Scala, Kotlin**: `package` (Scala: chained clauses and `package x { }` blocks) and top-level types give qualified names. An
  import links to its type's file; a member import (`import static a.B.m`, `import a.B.Inner`) to the type; a wildcard (`a._`, `a.*`,
  `given`, `{B, C => D, _}`) to the package's folder; a Kotlin top-level function to its package's folder. Scala imports may be
  relative to the enclosing package. A subpackage the project does not have (generated `thriftscala`) stays external.
- **Go**: an import under a `go.mod` module path links to the package folder.
- **C/C++** (and CUDA): `#include "x"` next to the file, in any `include/` folder, at the root, or the one file whose path ends with
  it; `<x>` is external.

A folder target counts as importing every code file directly in that folder (blast radius and "used by" see it). Constants with
literal values (`pub const MAX: u32 = 5;`, `static final int MAX = 5;`, `const val`, Go `const`) are symbols `suggest` can turn into
facts. A page can name its area with `area: <name>`. `areas` lists the areas, their files and pages, and which areas each uses (with import counts).

### Boundary facts

The intended shape, written as facts on any page and proved by `check` like any fact:

```facts
area road uses show only via "@show"
area engine never uses webapp
area lib uses nothing
area ui uses only db, shared
```

A break is an error on a built/live page, naming each import that breaks it. The map draws a broken boundary as a dashed red arrow.

### Overview

`overview` prints one screen: the project's name and one line (`project.about`, `package.json` or the README), **progress** (how much of
what is planned exists) and **trust** (how much of what exists is proved now: confirmed, changed since stamped, wrong, never proved), each
area with its folders, files, pages and uses, then **Owed** and **Planned**. `--json` for tools. Two optional lines appear only when they
matter: `Imports:` (what the graph could not read) and `Usage:` (idle pages, re-stamps that changed nothing).

### Hooks (Claude Code)

`init --hooks` merges four hooks into `.claude/settings.json` (other settings and hooks kept; re-running replaces only ours):

- **SessionStart**: the overview, as context.
- **PostToolUse** (Read, Edit, Write, MultiEdit, NotebookEdit): the pages claiming the file arrive, once a session each. An edit that
  changes code a page claims leaves it owed (a comment or formatting edit does not), with a short note by verdict (see Stamps):
  `likely`: the changed lines (up to 20), only the page lines that name what changed, and a fact to add when a stated name or number
  changed; `unlikely`: one line; `unknown`: re-read the page. A new code file no page claims is flagged.
- **Stop**: when pages for files edited this session are owed (`likely` or `unknown`) or have failing facts, or new files are unclaimed,
  the agent is sent back once with the list. The next stop passes, and an item never blocks twice. `unlikely` pages whose facts pass are
  stamped there instead, and named in one line.

Hooks never fail a session: bad input or any error prints nothing. Their per-session state lives in the system temp folder.

### Survey and suggest

`survey` (dry run) / `survey --write` drafts, for a project with few pages: the areas (into `specdoc.json` when none are set), one
`type: area` page per area with a boundary fact of today's wiring, and up to 5 pages per area for its most imported files (`--per-area`,
`--max`), each claiming the file's main symbol and carrying up to 4 facts for its literal constants, each checked to hold. Pages are stamped
and indexed; existing pages are never overwritten. Summaries read `(survey draft: ...)` until someone writes the purpose; the overview lists
them as owed.

`suggest <id>` proposes facts for a page: constants in the files it claims or names whose name or value its text mentions, each proved
today. `--write` adds them.

### The map

`map` writes `.specdoctor/map.html` (`-o` elsewhere): one self-contained file, no network, that opens anywhere (a phone included).

- **Explore** (default): what changed this week, **this change** (files and pages touched since the default branch, or in the last 10
  commits on it, uncommitted work included), then **the map**: one zoomable picture of the project. Pinch or scroll to zoom, drag to
  move, double-tap to zoom in (or back out). Zoomed out: the areas as boxes in a layered graph layout (an area above the areas it uses;
  redundant links hidden, since a uses c is implied by a uses b uses c, and shown dotted when you select either end; crossings
  minimised; long links routed through the gaps), each page a tile coloured by status. Arrows: grey "uses" (thicker = more imports),
  red where a link closes a cycle, dashed red where a boundary breaks. Closer: page titles. Closer still: each page's summary, files
  and facts (✓ ✗). **Find on the map** flies to an area, page or file; ⛶ goes full screen; keys `+` `-` `0` and arrows work too.
  Tap a page, an area or a file for its panel: **What breaks?** lights up everything whose code imports it, directly (solid) or through
  others (dashed), and fades the rest. Under the map: **This change** lights up what it touched, and the **time slider** (▶ plays it)
  shows each page's status at up to 24 points in the git history, pages that did not exist yet faded out. Below: the areas with
  purposes and pages by status.
- **If this changes**: every page, area and file view says what a change can reach (files, pages, other areas) and lists the pages,
  with **Show on the map**.
- **Investigate**: every feature by area, filterable by status. A page shows its body, the decisions behind it (quoted), its facts with
  their results, its files, what its code uses and is used by. A file shows its pages, imports and importers.
- **Plan**: planned pages, what each needs first, what it would touch, plans untouched for three weeks; **Copy brief** for a plan or area.
- **Prune**: code nothing imports (list real entry points in `entries`), dropped pages whose code remains, big areas with few pages, files
  that change constantly, files everything depends on.

- **Data for the time slider and the change view** (in `map --json`, embedded in the map): `history` is up to 24 git samples from the first commit touching the pages root to HEAD (page statuses, code files per area, from `git ls-tree`/`cat-file`; sampling stops after about 2.5 s; `null` outside git or with fewer than 2 commits; `"map": { "history": false }` turns it off). `changes` is what this branch touched against the merge-base with `origin/HEAD`, `main` or `master` (on that branch tip: the last 10 commits), plus uncommitted files, the pages claiming those files, and the pages whose own file changed.

Trust is not a lens: a page not confirmed right now carries one quiet "being re-checked" mark. Status is always a symbol and a word
(● live, ◐ on-preview, ■ built, ○ planned, ✕ dropped, ↷ superseded), never colour alone. Skins (`--skin`, `"map": { "skin": ... }`, or the
Aa menu): `paper` (default) and `night`. An unknown or removed skin name (the old `terminal`, `amber` and `blueprint` included)
warns and falls back to paper. Motion follows "reduce motion" and has an off switch. `/` searches.

### Switches

| Switch | Off (default) | On |
|---|---|---|
| `"parsers": "auto"` | regex imports and symbols | the project's own TypeScript and Python's `ast` when present (still zero install) |
| `"llm": "agent"` or `"api"` | purposes written by hand | **agent**: the tool prints briefs, the running agent writes. **api**: `survey --write` and `decisions` call the Claude API (`{ "route": "api", "model": "<model id>", "keyEnv": "ANTHROPIC_API_KEY", "workspaceEnv": "..." }`) |
| `"decisions": true` | off | the Stop hook proposes decision pages from what the human said, quoted verbatim |

The checks stay deterministic either way: the model proposes, the checks prove. `decisions --transcript <session.jsonl>` lists the
decision-like messages of a transcript; with `llm` "api" it drafts pages into `.specdoctor/proposed/`.

### Honest limits

- Hooks are Claude Code only; other agents get the CLI (`overview` in their rules file).
- Regex imports miss imports built at runtime and unconfigured aliases; `parsers: "auto"` fixes most of that for TS and Python. Ruby,
  PHP, C#, Swift, Lua and shell are listed but not parsed (no tree-sitter). `areas --unresolved` lists the imports that resolved
  nowhere and the files not parsed, so a clean boundary is not mistaken for a complete one.
- Rust, JVM, Go and C/C++ are read by regex, not compiled. Java, Scala, Kotlin and Go code uses its own package without imports, so
  those references are not edges, and "nothing imports these" is only judged for JS/TS, Python and Rust. Rust macros, inline modules
  and `pub use` re-exports are not followed (an import through a re-export links to the module that re-exports it). Generated code
  (protobuf, Thrift) is not in the tree, so imports of it stay external.
- "Nothing imports these" is a lead, not a verdict: frameworks load files by convention.
- Similar tools exist: code maps (dependency graphs, Sourcegraph) and doc-drift checkers (DocGuard, spec-drift, specguard; see [docs/research/RESEARCH-competitors.md](docs/research/RESEARCH-competitors.md)). What specdoctor adds is the combination: small pages with a lifecycle status, stamps on a single symbol, facts inside the page they back up, a map of intent and status, and a published blind trial.

## v7: serve, the trail and comments

The map as the place where you and the agent meet. All of it lives in `.specdoctor/` (add it to `.gitignore`); nothing leaves your computer.

```
specdoc serve [--port N] [--open]     http://127.0.0.1:4317 (the next free port up to +10)
specdoc comment <page-id|area:NAME|file:PATH|project> <text...>
specdoc comments [--all] [--json]     open comments (--all adds answered and closed)
specdoc answer <id> <text...>         append an answer, status answered
specdoc close <id>
```

- **serve** shows the same map as `specdoc map`, live. It watches the pages and the code (not `.git`, `node_modules`, dot-folders or
  the coverage ignores), rebuilds 400 ms after the last change and tells the browser (`GET /events`: `reload`, `trail`, `comments`).
  It binds 127.0.0.1 only, refuses any other `Host`, and refuses a POST from another `Origin`; bodies are capped at 64 KB.
  It writes `.specdoctor/serve.json` (`{ port, pid }`) while it runs. API: `GET /api/data`, `/api/comments`, `/api/trail`,
  `/api/changes?base=<ref>`; `POST /api/comments`, `/api/comments/<id>/close`, `/api/ask`, `/api/plan`, `/api/needs`. Planned pages and
  needs are written in the page format and followed by `specdoc index`.
- **The trail** is `.specdoctor/trail.jsonl`, one line per event: `{ t, session, kind, file?, pages? }`, kind one of `start`, `read`,
  `edit`, `create`, `owed`, `stamp`, `comment`, `stop`. The hooks write it (a few ms; never fails the session); `stamp` writes its own.
  Over 2000 lines it keeps the last 1000.
- **Usage counters** (`.specdoctor/usage.json`) outlive the trail: every event that names pages counts, per page, how often it
  reached the agent (once per session), was owed and was stamped, and which pages arrive in the same session. A stamp event's
  optional `pageChanged` and `auto` fields are counted when present. About 2 ms per event; never fails a hook.
  `specdoc usage [--json]` prints the table and one line, "re-stamps that changed nothing: N of M": if most re-stamps never change
  the page, stamping may have become a ritual. `specdoc prune [--days N] [--json]` (read-only) lists pages not delivered, owed or
  edited in N days (default 42; it says so when the counters are younger than that) and small pages in one area that are read
  together or sit side by side (merge candidates). The map's Prune lens shows both; the overview adds one `Usage:` line when it matters.
- **Comments** are files, one per thread: `.specdoctor/inbox/<id>.json`. The PostToolUse and the new UserPromptSubmit hook hand every
  open comment to the running session once ("the user commented on page road-floors: ..."); the agent acts and replies with
  `specdoc answer <id> "..."`. The Stop hook counts a delivered comment that is still open as owed. With no session running,
  `POST /api/ask` answers from the pages when `"llm": "api"` is set, otherwise queues the question as a comment for the next session.
- `init --hooks` now adds UserPromptSubmit too; run it again in a project that has hooks.
- **On the served map**: a green dot says it is live. The page the agent last touched glows, and each read, edit and stamp pulses
  its page; **Where the agent is** lists the latest steps. A page or area panel shows its comment thread with Claude's answers and a
  box to **Send to Claude** (delivered at its next step) or **Ask now**; pages and areas with open comments carry a 💬 count.
  **Long-press an area** to add a planned page there; **long-press a page, then tap another** to say it needs that one first (written
  as a stamped link). The map reloads itself when files change, keeping your place, and waits while you are typing.
  The static file (`specdoc map`) has the same panel with **Copy for Claude** instead: the note, plan or link as text to paste.

## To-do lists: what is open, and what waits on you

A state file that lists open work grows into a log. Instead each piece of work gets one dated file, `docs/todo/2026-11-19-overnight-run.md`:

```markdown
# Overnight run
- [x] Draw the gym props
- [ ] Watch the first render
- [ ] Sam: pick a title
```

`specdoc todo` counts the boxes, so no count is typed by hand, and gathers everything that waits on the human (`"human": "Sam"` in `specdoc.json`, or items starting `human:`) as one numbered list. The SessionStart hook names the unfinished lists; Stop says once when a list is finished, so it is deleted (git keeps it); `check` warns about finished, undated and empty lists.

## Stamps: know when a page has drifted

A page says what it depends on: other pages (`links:`) and code or data files (`code:`). Each entry can carry a **stamp**, the first 8 hex characters of a SHA-256 of what the entry pointed at when someone last read it against this page:

```
links: [starter-kits@3f2a1c9b, catch-kits@90be11d2]
code: [src/game/command.ts@a1b2c3d4]
```

- `check` recomputes every stamp on every run. If a target changed, it warns `<file>: <target> changed since stamped`, and ends with `N pages changed since stamped (specdoc stale)`. Re-read the page against the change (`stale --since <ref>` shows the diffs), fix it if needed, then re-stamp.
- In git, each changed entry also gets a verdict: the code as it was when stamped is compared with the code now, and the names and numbers that changed are matched against what the page states (backticked terms, code-looking names and numbers in its prose, and its facts). `(likely: MAX_REQUESTS)` names the overlap; `(unlikely)` means none; with no git or no base the message is as before (unknown). `stale --json` carries `verdict` and `terms`.
- `stamp <id>...` (or `stamp --all`) writes the current stamps into those pages' headers. Only the `links:`, `replaces:`, `about:` and `code:` lines change; everything else, line endings included, stays byte-for-byte. It prints each entry that changed, then `N pages, M entries changed, U unresolved`. An entry whose target does not resolve (no page, no file, anchor not found) is left as it is with a WARN; the rest are stamped. Exit 1 only when nothing resolved and something did not. `--quiet` prints only the summary line.
- A code file's stamp hashes its code with comments removed and whitespace normalised (strings kept as written), so a comment or formatting edit does not change it. Other files (markdown, JSON, data) hash their bytes with CRLF turned into LF (so a checkout on Windows matches one on Linux). A stamp in the older bytes form still counts as fresh; `stamp` writes the new form. A `path#anchor` stamp hashes only the anchor's extent (see Anchors).
- A `status: sketch` page (code still churning) may claim code but is never owed a stamp; its facts are still checked, as warnings.
- Each `stamp` writes one `stamp` event per page to the trail, with `pageChanged` (did the page's body change since its previous stamp) and `auto: true` when the Stop hook stamped it.
- A link's stamp (an entry naming a page) hashes only that page's essentials: `title`, `status`, `summary` and `superseded_by` (whitespace-normalised). Editing its body or links, or re-stamping it, never makes the pages that link to it look changed; changing what it is, or retiring it, does.
- A live, built or on-preview page with `code:` entries and no stamps at all gets a `no stamps` warning.
- A `code:` entry may be a folder (`src/kits/`): its stamp hashes the sorted `relpath\0filestamp` lines of every file under it (dot-folders, `node_modules` and `__pycache__` skipped), so adding, removing or editing any file changes it.

Stamps need no git, survive rebases and squashes, and work on uncommitted files. Wherever an id or path is used (link checks, pack, index) the stamp is stripped.

## Anchors: claim part of a file

On a big shared file, a whole-file claim goes stale whenever anyone touches it. `code:`, file entries in `links:`, and fact paths accept `path#anchor`, and the stamp then covers only that part:

```
code: [src/calculations.ts#checkPR@1c2d3e4f, data/exercises.json#exercises, docs/GUIDE.md#Progression, src/legacy.js#L10-L40]
```

- `#name` in code names a **declaration**: `function`, `class`, `const`/`let`/`var` (destructuring too: `const [a, setA] = useState()` declares both), `type`, `interface`, `enum`, `def` (optionally `export`/`export default`/`async`), at any depth; or a member: a method `name(...) {` (a signature inside an interface or type), `name:`/`name?:` in an object, type or interface, a class field `name =`. A member counts only where no enclosing `{` is a function or block body, so a call, an assignment or an object built inside a function never matches. Comment lines never match; TS overload signatures are skipped.
- **Assigned properties** are declarations at the top level: `X.prototype.name = function ...`, `exports.NAME = ...`, `module.exports.NAME = {...}` (by `#name`, or written out: `#X.prototype.name`, `#module.exports.NAME`), and `module.exports = function name` / `class name` (by `#name`).
- **Never a silent guess.** One top-level declaration (outside every bracket, unindented) of `name` wins; otherwise exactly one declaration must match. Several top-level matches are narrowed first to the ones that are not aliases (`module.exports.x = x` only points at `x`), then to the one that is exported. More than one is `ambiguous anchor path#name (N matches: lines a, b): use #Parent.name or #name@<line>`. `#Parent.name` looks only inside Parent's extent (chains: `#A.B.c`); `#name@120` takes the declaration nearest line 120 (a hint, so small drifts are fine).
- The extent starts at the doc comment directly above (one `/* */` block, or the `//` lines up to a blank or rule line like `// ----`) and decorators (editing the doc comment is editing the thing) and runs until the brackets opened after the declaration close and the statement ends: at a `;`, or a newline at bracket depth 0 unless the line ends in an operator (`=`, `=>`, `|`, `&`, `?`...) or the next starts with `.`, `|`, `&`, `?` or `:`. `function`/`class`/`interface`/`enum` and methods need their `{` first. Python: the `def`/`class` line until the next line indented no deeper.
- **Declare-then-fill:** after `const|let|var name`, the statements right after it at the same indentation that fill it (`name.set(`/`push(`/`add(`..., `name.x =`, `name[k] =`, `Object.assign(name`, a `for` block doing so) belong to it, up to the next declaration or statement that does not.
- Limits of the small scanner: brackets inside `'...'`, `"..."`, template literals and comments are skipped (a quote that does not close on its line, like an apostrophe in JSX text, is given up at the line end); a regex literal (a `/` after an operator or opening bracket that closes on its line) is skipped; `${...}` nesting is not understood, and `<T, U>` generics do not count as brackets.
- `#a.b.0` or `#list[id=x]` in a `.json` file: that subtree, as written. `#Heading text` (or its slug) in a `.md` file: from that heading, any case, to the next heading of the same or higher level (so an H1 is the whole file: claim the file). `#L10-L40` (or `#L10`): a line range, fragile, for files with no symbols.
- An anchor not found or ambiguous: ERROR on built, on-preview and live pages, WARN on planned and retired ones. `stamp` leaves it as it is.
- `coverage` counts a file as claimed when any non-retired page claims it whole or claims any anchor in it.
- A path may not contain `#`; an anchor in a header list may not contain `,` or `]`.

**What to claim.** A page claims the one or two symbols it is *about*, its subject, not every function it mentions. Mention the others in prose, with `[[links]]` to their pages. Facts carry the "still true" checks (a fact may read any file, or be scoped to `path#name`); stamps only say "go look". A page claiming twelve symbols goes stale on every edit to any of them and teaches you to stamp without reading. `specdoc claim <id> <entry>...` / `unclaim` edit the `code:` line for you (stamping new entries, keeping line endings), so nobody scripts header edits.

## Facts: know a claim is still true

A ` ```facts ` block in the body holds one fact per line (blank lines and `#` comments skipped; blocks inside history are ignored):

```facts
src/world/seats.ts: FOUR_NEWCOMER_WEEKDAY = 3
src/world/seats.ts#pickSeat: has "weekday"
src/game/notes.ts: code-lacks "missedYou"
src/engine/: lacks "acwr"
src/engine/ai.ts: absent
src/engine/load.ts: LOW_TRUST_RPE absent
data/exercises.json: exercises.length = 239
data/exercises.json: exercises[id=dips].holdLimitKg = 30
```

- Paths are from the project root, like `code:`. `path#anchor` scopes any fact to the anchor's extent (line numbers in messages stay the file's).
- `has "text"` / `lacks "text"`: the literal text between the first and last `"` does / does not occur. Inside it, `\"` is a quote and `\\` a backslash; other backslashes are kept.
- `code-has` / `code-lacks`: the same, with comments removed first: whole `//` lines and trailing `//` comments (after a space, `;` or `,`, outside quotes), `/* ... */` blocks, `<!-- -->`; `#` comments instead for `.py`, `.sh`, `.yml`, `.yaml`, `.toml`; only `<!-- -->` for `.md` and HTML-like files. So a comment saying a name was removed no longer fails `lacks`.
- `present` / `absent`: the file, folder (or anchor) exists / does not. On a retired page, `present` holding warns as usual.
- A folder (a path ending `/`, or naming a directory) takes `has`, `lacks`, `code-has`, `code-lacks`: every file under it is searched (dot-folders, `node_modules`, binary files and files over 1 MB skipped); a failure names the first file and line.
- `.json` files: NAME is a dotted path (numeric parts index arrays; `list[key=value]` picks the first element whose `key`, as text, equals value, after a JSON parse of value when it parses; a last part `length` counts an array's items or an object's keys). The value is parsed as JSON when it parses, else taken as a string, and compared by `JSON.stringify`. `NAME absent`: the path does not exist.
- `matches /regex/flags`: the regex matches somewhere in the file (or anchor, or any file under a folder), across lines: `\s*` spans a line break. `no-match /regex/flags` holds when it matches nowhere. `matches /regex(...)/flags = value` compares the first capture group with `value` (quotes stripped), and a failure says what the file has. Flags `i m s u` (`^` and `$` match at line ends only with `m`, `.` crosses lines only with `s`). Example for a call spanning lines: `src/params.rs: matches /param!\(\s*batch_size,\s*default = (\d+)/ = 300`. Regexes see comments too; a `/` inside the pattern is written `\/`.
- The fact line itself may carry the type or quote the key, as the code does: `src/limits.rs: MAX_ROWS: i64 = 300_000`, `config.py: "batch_size": 32`. Both mean `NAME = value` (the value after the name's type, if any).
- Other files: NAME is an identifier. The FIRST line assigning it wins: `NAME = v`, `NAME: Type = v`, `NAME: v` (object literal, YAML), `"NAME": v`, not preceded by a word character, `$` or `.` (`==`, `===` and `=>` are not assignments). After `NAME:`, the value starts after the first `=` outside quotes and brackets (`<>` counted, so `Record<Exclude<T,'off'>, number> = {...}` works); with no such `=` it is the `NAME: v` form. Comment lines (starting `//`, `/*`, `*`, `#` or `<!--`) are skipped, so a commented-out old value never wins. The value is the rest of that line minus a trailing `//` or `#` comment (one that follows a space, `;` or `,`, outside quotes), then a trailing `,` or `;`. One pair of matching quotes is stripped from both sides. Compared as text: `4` and `4.0` differ; two keys on one line read as one value. `NAME absent`: no line assigns it (a failure gives the line).
- built / on-preview / live: a failing fact is an ERROR `fact fails: <line> (file says <actual>)`, `(NAME not found)` or `(file not found)`. planned: not checked, unless `check --planned`, which reports failures as `INFO planned fact fails: ...` (never an error or warning; for "this gap is still there" facts). dropped / superseded: a fact that still holds is a WARN `retired page's fact still holds` (we replaced X, but the code still does X); failing ones are silent.
- Facts are not stamped and stay in the body text (packs show them as written). `index --json` lists them per checked page as `facts: [{ line, ok, actual }]`.

## Ontology: types and typed relations

All optional, free text, no fixed lists:

```
---
id: floor-9
title: Floor 9: Ditto
status: built
summary: Ditto copies your last move; the swap is taught here.
type: floor
floor: 9
teaches: [swap]
uses: [dash, catching]
replaces: [old-floor-9]
about: [ditto-decision]
switch: [VRD_FLOOR9, !VRD_TWO_A_DAY]
---
```

- `type:` one word or hyphenated words. `index` gains a Type column when any page has one; `list --type` and `pack --type` filter by it.
- `replaces: [ids]` works exactly like `links` (resolved, stamped, packed, followed by depth). WARN when a built/on-preview/live page replaces a page that is not dropped/superseded, or one whose `superseded_by` names a different page. Packs show `Replaces:` / `Replaced by` from either `replaces` or `superseded_by`.
- `about: [ids]` is for pages this one discusses without depending on them (a decision pointing at what it retired, a live page pointing at the planned page that fixes its gap). Resolved, stamped, packed and mapped (a dotted `about` edge) like `links`, but exempt from the status rules: no "links to planned / dropped / superseded page" warnings for `about` entries, nor for `[[id]]`s to pages listed in the same page's `about`.
- `teaches: [terms]` / `uses: [terms]`: terms, not page ids (matched case-insensitively). WARN when a non-retired page uses a term no non-retired page teaches (catches spelling slips), and when it uses a term at an order lower than every ordered page that teaches it. The order is a number in the header key `order`, or the key named by `orderKey` in `specdoc.json` (e.g. `floor`); pages without one skip the ordering rule.
- `switch: NAME` reads `NAME` from the JSON file named by `switches` in `specdoc.json` (one your project generates). `true`, `"on"`, `"live"` mean live; `false`, `"off"`, `""` mean not live; another status word means that status. WARN when the page's status disagrees or NAME is missing; ERROR when the file is not configured, missing or invalid.
  A list, `switch: [VRD_LOOPS, !VRD_TWO_A_DAY]`, is live when every entry holds (`!NAME` holds when NAME is off; in a list a status word other than live counts as not on). Its `switchValue` in JSON is the combined boolean (null when a name is missing).

## Sibling repos

`code:`, file entries in `links:` (any entry with a `/`) and fact paths may point outside the project root (`../other-repo/docs/DESIGN.md`). They are stamped and checked like any file; a missing one is a WARN `sibling not found` (never an error), and `stamp` leaves that entry as it is.

## A page

Syntax inside inline code or a code fence (`[[id]]`, history markers, TODO) is literal, so a page can document the page format.

One markdown file per page, named `<id>.md`, anywhere under the pages root (subfolders are fine). It starts with a header between `---` lines:

```
---
id: controls-trainer
title: Trainer mode controls
status: built
summary: One gesture per role; one stroke, fires on lift; where you draw only aims.
links: [kits-floors-1-10@3f2a1c9b, floors-1-10@0c41d7aa]
code: [src/game/command.ts@a1b2c3d4]
superseded_by:
---
Body in markdown. Inline references to other pages are written [[page-id]].
```

| Key | Required | Meaning |
|---|---|---|
| `id` | yes | Must equal the file name without `.md`. Unique across the folder. |
| `title` | yes | Human title. Used as the heading in packs. |
| `status` | yes | One of `planned`, `built`, `on-preview`, `live`, `dropped`, `superseded`. |
| `summary` | yes | One line. Shown in the index and in pack summary tables. |
| `links` | no | Page ids this page depends on, each optionally `@stamp`. |
| `code` | no | Paths relative to the project root that the page describes (files, folders or `path#anchor`), each optionally `@stamp`. |
| `superseded_by` | no | Page id. Required when `status: superseded`. |

Header syntax is deliberately tiny: `key: value` per line, lists as `[a, b, c]`, an empty value means "not set". It is not YAML, but one pair of matching surrounding quotes is stripped from a single value (`title: "A: B"` is `A: B`). (`verified`, free text, is still accepted on older pages.)

Statuses have no word for "on main but not deployed" or "live but known wrong": use the nearest status and say it in the body; a known gap is a `planned` page that the live page names in `about:`.

Every `.md` file under the root is a page, except the generated `INDEX.md` at the root, anything under `briefs/` (see pack), and saved packs (files whose first line starts with `<!-- specdoc pack`). Folders starting with `.` are skipped. Other header keys are described under Ontology above.

History you want to keep but not hand to a reviewer goes between `<!-- history -->` and `<!-- /history -->`: packs leave it out, and it does not count towards the word limit.

## Commands

```
node specdoc.mjs <command> [--root <pages dir>] [--project <dir>] ...
```

- `--root` is the pages folder; default `docs/pages` (relative to where you run it).
- The project root (for `code:` paths) is the nearest folder above the pages root holding `.git`; if there is none, the nearest holding `package.json`. `--project <dir>` overrides.
- Optional `specdoc.json` in the pages root: `maxWords` (default 900), `orderKey` (default `order`), `switches` (path from the project root), `coverage` (see below), `human` (the name to-do items wait on). Unknown keys are a warning.

### check [--json] [--planned]

Validates every page and brief. Prints `ERROR|WARN <file>: <message>` per finding (every one, so a page with three broken links shows three, and its facts are still checked), then `N pages changed since stamped (specdoc stale)` when any are, then a count line. Never writes files. `--planned` adds `INFO` lines for failing facts on planned pages (and `, N info` to the count, `info` to the JSON).

Errors (exit 1):
- missing or malformed header; missing required field; `id` not matching the file name; duplicate id; `status` not in the list
- a `links` entry or body `[[id]]` that names no page; `superseded` without a resolving `superseded_by`
- an unclosed history block; a failing fact on an active page, or a malformed fact line; a `links`/`replaces` file inside the project that does not exist; an anchor not found on an active page
- a `switch:` with no switches file configured, or a missing or invalid one
- a brief with no header, no `title` or `ids`, or an id / `full` entry / `[[id]]` that names no page

Warnings (exit 0 if there are no errors):
- a stamp that no longer matches; an active page with `code:` and no stamps; a retired page's fact that still holds
- `replaces`, `teaches`/`uses` and `switch` disagreements (see Ontology); a non-number order; a missing sibling path
- a saved pack inside the pages root
- body longer than `maxWords` (history blocks and the facts block do not count), and from 90% of it "near the limit", so a page is told before it goes over; a `code:` path that does not exist; an anchor not found on a planned or retired page
- a live, built or on-preview page linking to a dropped or superseded page; a live page linking to a planned page (both end `(use about: for a reference)`)
- `possible duplicate of <id>`: two non-retired pages (or two retired ones) with the same title (case and punctuation ignored), or the same `code:` set of 2+ entries (non-retired pages: only when they also share a `type`, since a decision and the mechanism it governs often claim the same files)
- `superseded_by` naming a page that is itself dropped or superseded
- `TODO`, `TBD`, `???` or `NEEDS CLARIFICATION` in a live, built or on-preview body (outside code fences)
- `INDEX.md` missing or out of date; unknown header keys; a brief missing its `## Asking` or `## Questions` section

`--json` prints `{ "ok": bool, "errors": [...], "warnings": [...] }`; each finding has `level`, `file`, `id`, `message`.

Exit codes: 0 clean or warnings only, 1 errors, 2 usage error (bad command or option, pages root not found, bad `specdoc.json`, unknown id).

### stamp <id>... | --all [--quiet] | --upgrade [<id>...]

See Stamps above. `--upgrade` rewrites only link stamps written by v4 that are still fresh (nothing changed, so no re-read is needed) to the v5 form, and prints `upgraded N link stamps in M pages`.

### claim <id> <entry>... | unclaim <id> <entry>...

Adds entries to (or removes them from) a page's `code:` line; only that line changes (one is added before the closing `---` when there is none), line endings kept. A new entry is stamped when it resolves; one that does not (missing file, anchor not found or ambiguous) is added unstamped with a WARN. Prints one line per entry. Exit 1 when an entry did not resolve or, for `unclaim`, was not claimed.

### stale [--since <ref | YYYY-MM-DD>] [--diff] [--json]

The re-reading list: every page with "changed since stamped" entries, `<file> (<status>)` then the entries, then `N pages, M entries changed since stamped`. With `--since <ref>` (a git ref or a date, as for `pack`), each changed file entry is followed by its `git diff <ref>` hunks (`--diff` alone diffs against `HEAD`); for an anchor, only the hunks that overlap the anchor's current lines, clipped to the lines inside it (git merges nearby changes into one hunk; the `@@` header is git's). `--diff` needs git (usage error without). `--json`: `[{ id, file, status, entries: [{ key, target, diff? }] }]`. Always exit 0.

### index [--stdout | --json]

Writes `INDEX.md` in the pages root: a generated-file notice, then one table per status in the order live, on-preview, built, planned, dropped, superseded (empty ones skipped), columns id (linked), title, summary, sorted by id. Deterministic, so `check` compares it byte-for-byte. `--stdout` prints it instead.

`--json` prints (and writes nothing) an array, in the same order, of `{ id, title, status, summary, file, links, code, stale }`; `stale` lists the entries whose stamp no longer matches. Keys a page has are added: `type`, `replaces`, `teaches`, `uses`, `switch` + `switchValue` (null when missing), `facts`.

### list [--status s[,s]] [--type t[,t]] [--json]

One line per page, `id  status  title`, optionally filtered by status and type. `--json` gives the same records as `index --json`.

### coverage [--json]

Needs `"coverage": { "src": ["src", "scripts"], "ignore": ["**/*.test.ts"] }` in `specdoc.json` (exit 2 without it). Lists every file under the `src` entries (folders or single files; dot-folders, `node_modules` and `__pycache__` skipped) that no non-retired page's `code:` claims (a folder entry claims everything under it), then the files claimed only by dropped/superseded pages (code left behind), then (when there are any; informational) the files claimed only through anchors, with the anchors (`anchorsOnly` in JSON). Grouped by folder, then `N files, M claimed, K unclaimed, R claimed only by retired pages[, A only through anchors]`. Globs match the project-relative path: `*` (no slash), `**` (anything), `?`. A report, not a gate: always exit 0.

It starts with which unclaimed code deserves a page first: settled files others import, most imported first ("settled 120 days,
used by 5 files"; days and commits from git), then files still changing (3+ commits in 30 days, or not committed yet: "a page can
wait, or use status: sketch"). Without git, fan-in only. `--json` adds `ranked`. `survey` picks settled files first the same way.

### pack

```
node specdoc.mjs pack [<id>...] [--brief <name>] [--type t[,t]] [--since <ref|YYYY-MM-DD>] [--depth N] [--title "..."]
                      [-o <file>] [--full <ids>] [--full-links] [--history] [--budget <tokens>] [--data <path[#a.b]>] [--mermaid]
```

Joins the named pages (plus every non-retired page of the `--type`s), and the pages they link to (header `links`/`replaces` and body `[[id]]`) up to `--depth` levels (default 1), into ONE standalone markdown file:

- first line `<!-- specdoc pack: generated <date>, do not edit; regenerate with specdoc pack -->`. **Packs are regenerated, never committed as docs**: one saved under the pages root is skipped as a page and warned about.
- `# title` (if any), then `Packed <date> from <commit>` (`+dirty` when the pages root has uncommitted changes; just `Packed <date>` without git; UTC)
- named pages (and any given by `--full a,b`) in full, each as `## <title> (<status>)`, then `Replaced by ...` / `Replaces: ...` lines where they apply, then the body
- pages pulled in only by links go in one table at the end, `## Also referenced` (title, status, summary). `--full-links` shows them in full instead
- dropped and superseded pages pulled in only by links are left out, and listed at the end (and on stderr); name them to include them
- `[[id]]` becomes the page's title in bold, or `**<title>** (not included)` when that page is not in the pack; headings in a body are pushed down two levels
- headers are stripped (`code` and stamps never appear); history blocks are left out unless `--history`
- order: named pages as given, then linked pages breadth-first in order of first mention (header links, then body references)

On stderr: an estimated size (words x 1.35 tokens) and words per page. `--budget <tokens>` exits 1, writing nothing, when the pack would be bigger.

- `--since <ref | YYYY-MM-DD>` (needs git; a date means the last commit before 00:00 UTC that day) adds `## What changed since ...` after the Asking text: a `Page | Change` table (`new`, `removed`, `status a -> b`, `edited`, `renamed id a -> b`) comparing the pages at that commit with the working tree. With no ids, brief or `--type`, the new and changed pages become the named pages.
- `--data <path>` or `<file.json#dotted.path>` (repeatable or comma-separated; or `data: [..]` in a brief) adds a `## Data` section before the Questions: the file, or that JSON subtree, in a fenced block. Counted in the size and budget.
- `--mermaid` adds a `## Map` (before the Questions): a Mermaid flowchart of the pack's pages only, with link edges, dashed `replaces` edges and teaches-to-uses edges labelled with the term.

**Briefs.** A saved recipe for a pack lives in `<root>/briefs/<name>.md`:

```
---
title: Controls review
ids: [controls-trainer, beam]
depth: 1
full: [starter-kits]
---
## Asking
Who you are writing for and what you want from them. [[id]] links work here.

## Questions
1. The numbered questions, answered after reading everything.
```

`pack --brief <name>` prints the title, the `## Asking` section, the pages, then the `## Questions` section last. Ids, `--depth`, `--title`, `--full` and `--data` on the command line override the brief's.

## Starting a project

Rules you need without knowing you need them belong in the file every AI session reads (`CLAUDE.md`, `AGENTS.md`), not behind a page. Set them up first, before any code:

1. Copy `specdoc.mjs` and `lib/` into the project (e.g. `tools/specdoc/`). Copy the tests too if you want them (the README test is skipped when `README.md` is not copied).
2. `node tools/specdoc/specdoc.mjs init --rules CLAUDE.md` creates `docs/pages/`, `specdoc.json` (coverage `src` guessed from where the code is: the top-level folders and root files holding code, leaving out docs, examples, tests, root config files and a vendored specdoctor, which go in `ignore` when they sit inside; `src/`, `lib/`, `app/` when there is no code yet) and `INDEX.md`, never overwriting a file, and writes the rules block below into `CLAUDE.md` between `<!-- specdoc:rules -->` and `<!-- /specdoc:rules -->`: appended after one blank line, or replaced between the markers on a re-run, keeping the file's line endings. The file is added to `"rules"` in `specdoc.json`, and `check` then warns when its block differs from the current rules. `specdoc rules` prints the block. In a git project `init` also adds `.specdoctor/` (the trail, serve state) to `.gitignore`, and prints a `WARN` line when git ignores the rules file (the block would never be committed). A closed pipe (`specdoc overview | head`) ends the command quietly with exit 0.
   - The path is from the project root. If that file does not exist there but one of the same name does in a subfolder (an app nested in a repo), `init` refuses: `did you mean gymlog/CLAUDE.md?`. Likewise `init` without `--root`, when `docs/pages` has no `specdoc.json` but one exists elsewhere in the project: `did you mean --root gymlog/docs/pages?`. `--force` creates it anyway.
   - When the pages root is not `docs/pages`, the rules' Tool line carries `--root <root>`, so every command in them works as written from the project root.
   - When the tool lives inside the project, `init` also adds `<tool dir>/*.mjs text eol=lf` to `.gitattributes` (unless a line with `eol=lf` already covers it): a CRLF checkout breaks the `#!` line when a test runner imports the tool.
3. Write the first pages, `status: planned`, before the code they describe. Run `index` and `check`; add `check` to the test run (it exits 1 on errors).
4. When something lands: update `status`, re-read the page against the code, add facts, `stamp` it, run `index`. To brief a reviewer: `pack --brief <name>`.

The rules block, with `<root>` and `<tool>` filled in as the defaults (`init` and `rules` fill in your project's paths):

````markdown
## Design pages (specdoc)
Tool: `node tools/specdoc/specdoc.mjs` (below: `specdoc`).
Design lives in `docs/pages/` as small pages, one thing each; `docs/pages/INDEX.md` is generated. These rules bind every session and agent.
1. **Page before code.** Before building anything, find its page (INDEX.md or `specdoc list --json`). None: write one with `status: planned` first.
   Code still churning (an experiment): `status: sketch`, which may claim code but is never owed a re-read.
2. **Decisions get pages the same session.** A choice the human makes in chat becomes (or updates) a page with `type: decision`, quoting them and dated.
   Never leave a decision only in chat, a commit message or STATE.md.
3. **Built means proved.** When something is built: set the status, claim what the page is about (`specdoc claim <id> <path>`; in a big shared file
   `path#symbol`, not the whole file; its subject, not every function it mentions), put the numbers and claims the page makes in a ```facts block,
   then `specdoc stamp <id>` and `specdoc index`. Never say "built" or "live" from memory: read the page and run `specdoc check`.
4. **A failing fact is a real disagreement.** Fix the code or the page (and say which, and why); never delete a fact to make check pass.
5. **Replacing something:** the new page lists it in `replaces:`; the old page becomes `superseded` and keeps facts describing the OLD behaviour, so
   check warns while the old code still runs. Remove the old code, or record on the page why it stays.
6. **"Changed since stamped"** means re-read the page against the change, fix it, then stamp. Never stamp without reading.
7. **Keep pages small** (under ~300 words); point at code instead of copying it; numbers that must be stated go in facts.
8. **Handing work to another AI or a person:** `specdoc pack <ids>` (or `--brief <name>`, `--since <date>`). Packs are regenerated, never saved as docs.
9. **Open work is to-do lists**, one dated file per piece of work: `docs/todo/YYYY-MM-DD-what.md`, tick boxes, items for the human starting with their name
   (`- [ ] Sam: pick a name`). STATE.md only points at them; never type a count, `specdoc todo` counts. A finished list is deleted (git keeps it).
10. `specdoc check` runs with the tests; errors fail them. `specdoc coverage` lists code no page describes: give new code a page.
11. **Start from the overview** (`specdoc overview`; the hooks load it, and bring a file's pages when it is read). A new code file is claimed by
   a page when it is created; an edited file leaves its pages owed until they are re-read and stamped. The map: `specdoc map`.
````

Parallel writers: give each agent disjoint page types (not just folders) and one owner per page; let the lead stamp after merging (stamps in headers conflict even when the text agrees).

## Upgrading from v4

Replace `specdoc.mjs`; nothing breaks and no wall of warnings appears:

- **Link stamps** written by v4 (whole linked page) are still accepted while fresh; `stamp` writes the new essentials form as pages are re-stamped. `stamp --upgrade` converts every still-fresh one at once, with no re-reading needed.
- **Rules block:** the text changed, so `check` warns `rules block in CLAUDE.md is out of date` once. Run `init --rules CLAUDE.md` again to refresh it (and get the `.gitattributes` line).
- **Quoted header values** now lose their quotes, so `INDEX.md` may be out of date once: run `index`. In `has "..."`, `\"` and `\\` are now escapes.
- **Stale noise on big files:** when one shared file keeps flagging dozens of pages, move those claims to anchors (`types.ts#Session`) and re-stamp; `stale --since <ref>` shows what to re-read.
- New warnings only where something is likely wrong: `possible duplicate of <id>`.
- **v5.1** (after the first real use): an anchor matching several declarations is now an error naming them (it used to pick one silently); fix with `#Parent.name`. Extents now include the doc comment above and declare-then-fill statements, so anchor stamps change once: re-read and re-stamp.

## Upgrading to v6

Replace `specdoc.mjs` and add the `lib/` folder next to it (copy both). Nothing else changes until you use a v6 command:

- The rules block gained rule 11, so `check` warns that the rules block is out of date once: run `init --rules CLAUDE.md` again.
- `init` now writes `<tool dir>/**/*.mjs text eol=lf` to `.gitattributes`, covering `lib/`.
- New header key `area`; new `specdoc.json` keys `areas`, `aliases`, `parsers`, `llm`, `decisions`, `map`, `entries`, `mapIgnore`, `project`.
- Then: `survey` on a project with few pages, `init --hooks`, `map`.

## Tests

```
node --test "tools/specdoc/*.test.mjs"
```

(Node 22+ treats `--test` arguments as file globs, so a bare directory like `tools/specdoc/` does not work.)

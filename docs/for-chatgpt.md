# specdoctor: a briefing for another AI

This page explains specdoctor in one read, for an AI assistant (ChatGPT or any other) that has been given this repository's link
and asked to understand it, review it or suggest improvements. Everything here can be checked in the repo; where a number matters,
the file it comes from is named.

## The problem

AI coding agents work from whatever they can read. In a large codebase they rarely read all of it, so they lean on the README and
other docs. When those docs have drifted from the code, the agent answers confidently and wrongly. Design notes written for
agents drift the same way: nothing tells you when a note stopped being true.

## The idea

Keep the design as a folder of **small pages** (`docs/pages/`, one thing per page, under about 300 words), and make every page
checkable against the code:

- **Status**: each page says whether its thing is `planned`, `built`, `live`, `dropped` or `superseded`.
- **Claims**: a page names the code it describes (`code:` entries, a file or `path#symbol`).
- **Stamps**: when someone reads a page against its code, the page is stamped with a hash of that code. If the code changes later,
  `check` reports "changed since stamped": someone has to re-read the page.
- **Facts**: a fenced `facts` block states numbers and claims (`MAX_RETRIES = 5`, `area engine never uses webapp`, a regex that
  must match). `check` proves each one against the code. A failing fact means the page and the code disagree, and one must be fixed.

So a page is never just prose: it is a claim the tool can test. `node specdoc.mjs check` runs with the tests, and errors fail them.

## What else it does

- **overview**: one screen (~500 tokens) an agent reads at the start of every session: the project, its areas, what is owed, what
  is planned.
- **areas and imports**: parts of the project are derived from folders (or configured), and imports are read for JS/TS, Python,
  Rust, Java/Scala/Kotlin, Go and C/C++, so the tool knows which area uses which, and boundary facts can forbid a dependency.
- **hooks (Claude Code)**: reading a file brings the pages that claim it; editing a file marks its pages as owed; the agent is sent
  back once at the end of a session to settle them.
- **survey / suggest**: drafts areas, page skeletons and proved facts for an existing project.
- **pack**: bundles any slice of pages into one file to hand to another AI or a reviewer.
- **map**: one self-contained HTML file (works offline, on a phone): the areas as a dependency graph, pages coloured by status,
  "what breaks if this changes", a time slider over git history, and a 3D view.
- **serve**: the same map served live on 127.0.0.1, with a comments inbox shared between the human and the agent.

Constraints: Node 22+ built-ins only, no npm dependencies, no build step. The model is optional: the checks are deterministic,
a model may propose pages, and only the checks decide what is true.

## Does it help? (the trial)

A blind trial on two public repositories, all data in [`docs/trial/`](trial/README.md):

- 10 questions per repo, written from the code before any page existed (3 lookups, 4 "how does X work", 3 reasoning).
- Each question answered 3 times by an agent with specdoctor pages and 3 times with only the code: 120 runs.
- Answers graded against a written key by a separate model that was not told which answer came from which condition.

| Repo | Condition | Fully correct | Wrong | False claims | Tokens (beyond start-up) |
|---|---|---|---|---|---|
| x-algorithm (X's feed; Rust, Scala, Python; ~2,450 files; README out of date) | pages | 23/30 | 0 | 0 | 32k |
| | code only | 12/30 | 3 | 11 | 33k |
| fastify (51 tidy, well-documented files) | pages | 25/30 | 0 | 1 | 18.8k |
| | code only | 23/30 | 0 | 4 | 16.1k |

The reading: pages help most where the code is big and its docs have drifted; on a small, tidy codebase they cost a little and
change little. About half of the code-only false claims on x-algorithm repeated what its README says rather than what the code does.

Caveats (spelled out in the trial README): 30 runs a side, one answering model, imperfect blinding, a few grading keys the graders
questioned, one question where the page writer had been told the README was stale, and the cost of writing the pages is not counted.

## Repository layout

| Path | What |
|---|---|
| `specdoc.mjs` | CLI entry and the page checks (header, stamps, anchors, facts, index, coverage, pack, init) |
| `lib/project.mjs`, `lib/langs.mjs` | the project model: files, areas, claims, the import graph per language |
| `lib/overview.mjs` | the one-screen overview |
| `lib/hooks.mjs`, `lib/survey.mjs`, `lib/decisions.mjs` | help for the running agent |
| `lib/map.mjs`, `lib/map.js`, `lib/map-place.js`, `lib/map.css`, `lib/history.mjs` | the map |
| `lib/serve.mjs`, `lib/trail.mjs`, `lib/inbox.mjs`, `lib/changes.mjs` | the live server, activity trail, comments |
| `lib/llm.mjs` | the optional model call, off by default |
| `docs/pages/` | specdoctor's own design, written in its own format (`INDEX.md` lists them) |
| `docs/trial/` | the trial: questions, raw runs, blind grades, scripts |
| `*.test.mjs` | tests: `node --test *.test.mjs` |

The fastest way to see the format is any page in `docs/pages/`, e.g. `facts.md` or `stamps.md`, then `docs/pages/INDEX.md`.

## Known limits

- Imports are read with regexes (optionally the project's own TypeScript or Python `ast`), not a compiler: runtime imports,
  macros and re-exports can be missed. Ruby, PHP, C#, Swift, Lua and shell files are listed but not parsed.
- Hooks are Claude Code only; other agents use the CLI.
- Pages have to be written and kept up; specdoctor makes drift visible but does not write the truth for you.
- The trial is small and used one model to answer.

## Good questions to ask about it

- Is the trial design sound, and what would make it more convincing?
- Which facts or checks are missing that would catch drift earlier?
- Where would this fail on a real team (cost of writing pages, false alarms, workflow friction)?
- What would make the map or the overview more useful to a human reviewer?

Licence: MIT.

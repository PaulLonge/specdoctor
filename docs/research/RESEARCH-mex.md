# Research: mex, read from source (10 Dec 2026)

Shallow clone of github.com/mex-memory/mex at 774cb91 (8 Dec 2026), read only, nothing installed or run. MIT. Version 0.9.0-beta.2.1.
Pass 2 (RESEARCH-pass2-reddit.md) described mex from the Reddit post only; this replaces that, and corrects it where noted.

## What it is
Much bigger than the post suggests: about 3,300 files, TypeScript plus a native Go binary that runs the checks, Node 22.17+. It is a whole agent
memory product: notes, rules learned from a team's past PR reviews ("Deep Learn", run on your own Claude Code / Codex plan), a code map,
Claude Code and Codex hooks, a Stop check, team sharing through a reviewed git branch, a local "hub". Telemetry on by default (usage counts,
random install id; `mex telemetry off`). Background re-checking uses "your agent's smallest model" within a 3%-of-usage cap.
Notes live in a home folder outside the repo; nothing is committed until `mex share`. It never edits CLAUDE.md or AGENTS.md.

## How a note becomes a check (src/knowledge/note-checks.ts, 107 lines)
At save time, no model. Regexes find in the note's text: file paths that exist (max 3), code-like words (CONSTANT_CASE, camelCase,
snake_case, dotted, or in backticks), and package.json script names. For each named symbol found in a named file:
- a **value check**, kept only if the symbol's current value appears in the note ("port 3000, set by PORT in src/config.ts"); a later change
  to the value makes the note false;
- else a **symbol fingerprint**, so any change to the symbol marks the note "changed".
At most 4 checks per note. **A note that names no file gets no checks** ("dev server runs on port 3000" alone is unchecked; the demo note
names `PORT in src/config.ts`). Unchecked notes go to a model filter in the background.

**Correction to pass 2:** a held-back note is not silent. The next session is told the note is out of date and what changed (the README's
demo: the session answers 4000 and says the 3000 note is stale). Our "drift nobody sees" objection was wrong.

## Rule files (src/drift/, ~3,000 lines of checkers)
CLAUDE.md / AGENTS.md lines are scanned for claims: paths that must exist, commands (scripts, Makefile targets), dependencies in a "stack"
section, TODO/FIXME, broken links and anchors, and age: warn at 30 days / 50 commits, error at 90 days / 200 commits since the file last
changed. Sentences that describe a removal ("we deleted X") are skipped. The 0.9.0-beta.2.1 changelog says its "lines out of date" count "was
wrong about two times in three" before that fix: prose scanning is noisy.

## Stop check
Before an agent stops, mex sends it back once if the turn skipped a CI step the repo runs, changed code without running its tests, hand-edited
a generated file, or left the wrong package manager's lockfile.

## Against specdoc
| | mex | specdoc |
|---|---|---|
| Size, deps | ~3,300 files, Go binary, npm deps, telemetry | one ~1,500-line file, Node built-ins, no network |
| Where the truth lives | notes in a home folder; shared via a branch | pages in the repo, committed with the code |
| Who writes checks | derived from the note text (file + symbol + value) | written by hand as facts (any number, any file) |
| Status: live / planned / dropped / superseded | no | yes, the core |
| Mismatch | note held back, next session told | test fails; page flagged stale |
| Hand a slice to another AI | no | `pack` |
| Model calls | Deep Learn, background filter | none |

**Different jobs.** mex is a memory for agents: short facts and rules, kept honest. specdoc is the project's design record: what is planned,
built, live or dropped, each claim proved. The overlap is the check itself (a symbol's value / fingerprint), and specdoc's facts and
`path#symbol` anchors already do that. A release post should say this in one line.

## Worth borrowing
1. **Suggest facts from page text** with the same cheap heuristic: a page naming an existing file, a symbol in it, and that symbol's current
   value gets a proposed `path#SYMBOL = value` fact (`specdoc suggest <id>`; never written without the author).
2. **Check the rules files' paths and commands** (CLAUDE.md, STATE.md), skipping sentences that describe a removal. Keep it to paths and
   script names; mex's prose scanning shows how noisy more gets.
3. **Re-check when other work arrives** (git pull, merge, rebase), not only in the test run: a `post-merge` / `post-rewrite` git hook option.
4. **Tell the next session what went stale** (a SessionStart hook printing `specdoc stale` in one line per page), as mex does.
5. **A Stop check that sends the agent back once** if it changed code a page claims without restamping or running check. Once, not a loop.

## Not borrowing
Telemetry, model calls, storage outside the repo, the team hub, learning from PR history (Paul's repos have almost no PRs since October).

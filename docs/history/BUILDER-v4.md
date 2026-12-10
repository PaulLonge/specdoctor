# Builder brief v4: specdoc init + the rules for AI-built projects

Paul, 7 Dec: "Shouldn't this pack come with rules/guidance for any project starting that's being built by/with ai? ... apply it at the start".
Evidence (RETRO.md): the costliest failures happen DURING building (decisions made in chat and never recorded; "built" claimed from memory), and
gymlog's lesson G7: rules you need without knowing you need them must sit in the file every session reads (CLAUDE.md / AGENTS.md), not behind a page.
Earlier briefs still hold. Same hard rules: one file, Node built-ins only, only `tools/specdoc/` edited, no commit, keep every test passing.

## 1. `specdoc rules`
Prints the rules block below (exactly; `<root>` replaced by the pages root relative to the project root, with `/`; `<tool>` by the tool path relative to
the project root, e.g. `node tools/specdoc/specdoc.mjs`). The text lives in the tool file as a constant.

## 2. `specdoc init [--rules <file>]`
- Creates the pages root if missing, `specdoc.json` (`{ "coverage": { "src": [<guess>], "ignore": [] } }`, src guessed from existing `src/`, `lib/`, `app/`
  dirs under the project root, else `[]`), and `INDEX.md`. Never overwrites an existing file; prints what it created and what it left alone.
- `--rules <file>` (path from the project root, e.g. `CLAUDE.md` or `AGENTS.md`): writes the rules block between `<!-- specdoc:rules -->` and
  `<!-- /specdoc:rules -->`. If the markers exist, replace what is between them (so re-running updates the rules); if not, append the block at the end
  with one blank line before it; create the file if missing. Line endings follow the file's existing ones.
- `check` gains: WARN `rules block in <file> is out of date` when a file named in `specdoc.json` `"rules": ["CLAUDE.md"]` has markers whose content
  differs from the current rules text. `init --rules` adds the file to that list.

## 3. The rules text

```
## Design pages (specdoc)
Design lives in `<root>/` as small pages, one thing each; `<root>/INDEX.md` is generated. Tool: `<tool>`. These rules bind every session and agent.
1. **Page before code.** Before building anything, find its page (INDEX.md or `<tool> list --json`). None: write one with `status: planned` first.
2. **Decisions get pages the same session.** A choice the human makes in chat becomes (or updates) a page with `type: decision`, quoting them and dated.
   Never leave a decision only in chat, a commit message or STATE.md.
3. **Built means proved.** When something is built: set the status, list its `code:` files, put the numbers and claims the page makes in a ```facts
   block, then `<tool> stamp <id>` and `<tool> index`. Never say "built" or "live" from memory: read the page and run `<tool> check`.
4. **A failing fact is a real disagreement.** Fix the code or the page (and say which, and why); never delete a fact to make check pass.
5. **Replacing something:** the new page lists it in `replaces:`; the old page becomes `superseded` and keeps facts describing the OLD behaviour, so
   check warns while the old code still runs. Remove the old code, or record on the page why it stays.
6. **"Changed since stamped"** means re-read the page against the change, fix it, then stamp. Never stamp without reading.
7. **Keep pages small** (under ~300 words); point at code instead of copying it; numbers that must be stated go in facts.
8. **Handing work to another AI or a person:** `<tool> pack <ids>` (or `--brief <name>`, `--since <date>`). Packs are regenerated, never saved as docs.
9. **Work-state files** (STATE.md and the like) hold only what is in flight. What is built, live, planned or dropped is the index, not a list there.
10. `<tool> check` runs with the tests; errors fail them. `<tool> coverage` lists code no page describes: give new code a page.
```

## Also
- README: a short "Starting a project" section (`init --rules CLAUDE.md`, then write the first planned pages before code), and the rules block itself
  (generated from the constant; a test asserts README contains the current text with the default placeholders filled as `docs/pages` and
  `node tools/specdoc/specdoc.mjs`). README may go to ~260 lines.
- Tests: init on an empty temp project (creates, then second run changes nothing), `--rules` append / replace-between-markers / create, CRLF file
  keeps CRLF, out-of-date rules warning, `rules` output placeholders.
- Report: line counts, test summary, a smoke run of init on a temp project, deviations.

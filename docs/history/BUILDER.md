# Builder brief: specdoc, a one-file design-pages tool

Read `BRIEF.md` in this folder for the why (sections 1, 4, 6). Paul agreed the design on 5 Dec 2026. This file is what to build.

## Goal

A small command-line tool that keeps a folder of short design pages honest and can hand any slice of them to another AI as one clean file.
It must be portable: adding it to another project is copying one file. Nothing about the Road, Pokémon or this repo goes inside it.

## Where

- Tool: `tools/specdoc/specdoc.mjs` at the repo root. ONE file, Node 22+ built-ins only (`node:fs`, `node:path`, `node:test`, ...). No npm packages, no TypeScript, no build step.
- Tests: `tools/specdoc/specdoc.test.mjs` using `node:test`. Fixtures are written to a temp dir inside the test, not committed folders.
- Docs: `tools/specdoc/README.md`, under 120 lines: the page format, the commands, how to adopt it in another project.
- Do NOT create the Road's pages (`packages/road/docs/pages/`). Claude carves those after reviewing your work. Do not touch anything else in the repo.

## A page

One markdown file per page, `<id>.md`, anywhere under the pages root (subfolders allowed). It starts with a header between `---` lines:

```
---
id: controls-trainer
title: Trainer mode controls
status: built
summary: One gesture per role; one stroke, fires on lift; where you draw only aims.
links: [kits-floors-1-10, floors-1-10]
code: [packages/road/src/game/command.ts]
verified: 2c7a3efe
superseded_by:
---
Body in markdown. Inline references to other pages are written [[page-id]].
```

- Required: `id` (must equal the file name without `.md`), `title`, `status`, `summary` (one line, used by the index).
- `status` is one of: `planned`, `built`, `on-preview`, `live`, `dropped`, `superseded`.
- Optional: `links` (list of page ids), `code` (list of paths relative to the project root), `verified` (a commit hash or date string, free text), `superseded_by` (page id).
- Header syntax is deliberately tiny: `key: value`, and lists as `[a, b, c]`. Write your own parser for exactly this; no YAML library. Unknown keys are a warning, not an error.

## Commands

`node tools/specdoc/specdoc.mjs <command> [--root <pages dir>] [--json] ...`

- `--root` defaults to `docs/pages`. The project root (for `code:` paths) is found by walking up from the root to the nearest folder holding `.git` or `package.json`; `--project <dir>` overrides.
- Optional config `specdoc.json` in the pages root: `{ "maxWords": 900 }` (default 900). Keep config to what is used.

### check

Errors (exit 1):
- missing or malformed header; missing required field; `id` not matching the file name; duplicate id.
- `status` not in the list.
- a `links` entry or `[[id]]` in the body that names no page.
- `status: superseded` without a `superseded_by` that resolves.

Warnings (exit 0 if there are no errors):
- page body over `maxWords`.
- a `code:` path that does not exist.
- a live/built/on-preview page that links to a `dropped` or `superseded` page.
- `INDEX.md` missing or out of date (compare against what `index` would write).
- unknown header keys.

Output: one line per finding, `ERROR|WARN <file>: <message>`, then a count line. With `--json`: `{ "ok": bool, "errors": [...], "warnings": [...] }` where each finding has `level`, `file`, `id`, `message`. Exit 0 clean or warnings only, 1 errors, 2 usage error.

### index

Writes `INDEX.md` in the pages root: a generated-file notice line at the top, then one table per status in the order live, on-preview, built, planned, dropped, superseded (skip empty ones), with columns id (linked to the file), title, summary. Pages sorted by id. Deterministic output, so `check` can compare byte-for-byte. `--stdout` prints instead of writing.

### pack

`pack <id> [<id>...] [--depth N] [-o <file>] [--title "..."]`

- Collects the named pages plus pages they link to (header links and body `[[id]]`), `--depth` levels deep, default 1.
- Leaves out `dropped` and `superseded` pages that were pulled in by links (keep them only if named directly), and lists what was left out.
- Output is ONE standalone markdown file for a reader who has never seen the project: an optional title, a short contents list (title + status per page), then each page as `## <title>` with a status line, then its body. Headers stripped. `[[id]]` becomes the page's title in bold, or `**<id> (not included)**` when that page is not in the pack. Named pages come first in the order given, then linked pages by id.
- Writes to `-o` or stdout. Never includes `code:` paths or `verified` (they are noise to an outside reviewer).

## Tests (must pass with `node --test "tools/specdoc/*.test.mjs"`; Node 22+ reads --test args as globs, so a bare folder fails)

Cover at least: header parsing incl. lists and blank values; each check error and warning; exit codes; `--json` shape; index ordering and determinism; check flags a stale index; pack depth 0/1/2, exclusion of dropped/superseded linked pages, `[[id]]` rewriting, named-order preservation; a page in a subfolder.

## Rules

- Keep it small. Aim under 500 lines for the tool. If a feature here looks like it needs much more, stop and report rather than build it.
- Plain, readable code with short comments. Windows paths must work (this machine is Windows; use `path` functions, normalise `\` in output to `/`).
- Do not commit. Do not install anything. Do not run the repo's full test suites.
- Report back: the files made, the line count, test results (pasted), and anything in this brief you changed or found unclear, with why.

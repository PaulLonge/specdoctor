---
id: github-action
title: GitHub Action: check in pull requests
status: built
summary: action.yml runs specdoctor check on a repo in CI, annotates the page files and writes a job summary; only errors fail.
area: commands
links: [check@f3c2629e]
code: [action.yml@22a66551, lib/ci.mjs@5e23e55d]
---
For teams without Claude Code. The action is a composite action: it sets up Node, then runs `lib/ci.mjs` from the action's own
checkout, which runs [[check]] `--json` on the user's repo and reports.

```yaml
- uses: actions/checkout@v4
- uses: PaulLonge/specdoctor@main
  with:
    fail-on: error   # error (default) | warning | none
    # path: .  pages: docs/pages  node-version: 22
```

Policy: "changed since stamped" is a warning (a request to re-read the page, then `specdoc stamp`); failing facts, broken
boundaries and every other check error fail the job. `fail-on: warning` makes warnings fail too; `none` never fails. If check
cannot run at all (no pages folder, bad output) the job fails whatever `fail-on` says.

Each finding becomes a `::error` or `::warning` annotation on its page file and a row (level, page, problem, file) in the job
summary. Findings carry no line number, so annotations point at line 1. Checkout needs no history: stamps are file hashes.
This repo runs the action on itself (`.github/workflows/specdoctor.yml`, `uses: ./`) and then its tests.

```facts
action.yml: has "using: composite"
action.yml: has "default: error"
lib/ci.mjs: has "export const FAIL_ON = ['error', 'warning', 'none'];"
lib/ci.mjs: has "'check', '--json'"
lib/ci.mjs: has "/changed since stamped$/.test(f.message)"
.github/workflows/specdoctor.yml: has "uses: ./"
```

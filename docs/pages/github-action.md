---
id: github-action
title: GitHub Action: check in pull requests
status: built
summary: action.yml runs specdoctor check on a repo in CI, annotates the page files and writes a job summary; only errors fail.
area: ci
links: [check@f3c2629e, baseline@418f45b0, sarif@aede308a]
code: [action.yml@4ea09ea1, lib/ci.mjs@c6385fe6]
---
For teams without Claude Code. The action is a composite action: it sets up Node, then runs `lib/ci.mjs` from the action's own
checkout, which runs [[check]] `--json` on the user's repo and reports.

```yaml
- uses: actions/checkout@v5
- uses: PaulLonge/specdoctor@main
  with:
    fail-on: error   # error (default) | warning | none
    # path: .  pages: docs/pages  node-version: 22
```

Policy: "changed since stamped" is a warning (a request to re-read the page, then `specdoc stamp`); failing facts, broken
boundaries and every other check error fail the job. `fail-on: warning` makes warnings fail too; `none` never fails. If check
cannot run at all (no pages folder, bad output) the job fails whatever `fail-on` says.

Findings in the [[baseline]] are known: no annotation, no failure, one summary line ("N known findings in the baseline").
`sarif: true` also writes `specdoctor.sarif` to the workspace (output `sarif-file`) for `github/codeql-action/upload-sarif@v3`
with `security-events: write`; the action does not upload it ([[sarif]]).

Each finding becomes a `::error` or `::warning` annotation on its page file and a row (level, page, problem, file) in the job
summary. Findings carry no line number, so annotations point at line 1. Checkout needs no history: stamps are file hashes.
This repo runs the action on itself (`.github/workflows/specdoctor.yml`, `uses: ./`) and then its tests.

```facts
action.yml: has "using: composite"
action.yml: has "default: error"
lib/ci.mjs: has "export const FAIL_ON = ['error', 'warning', 'none'];"
lib/ci.mjs: has "'check', '--json'"
action.yml: has "sarif-file:"
lib/ci.mjs: has "known finding"
lib/ci.mjs: has "/changed since stamped$/.test(f.message)"
.github/workflows/specdoctor.yml: has "uses: ./"
```

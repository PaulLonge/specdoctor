---
id: sarif
title: SARIF output for code scanning
status: built
summary: check --sarif writes SARIF 2.1.0 so findings show in GitHub's code scanning tab; the action writes it with sarif: true.
area: ci
links: [check@f3c2629e, github-action@bfd5517e, baseline@418f45b0, decision-borrow-from-competitors@9a0ad7cf]
code: [lib/sarif.mjs@a1db60e1]
---
`specdoc check --sarif [file]` writes SARIF 2.1.0 (default `specdoctor.sarif`; `-` prints it, replacing the normal output).
One run, tool `specdoctor`; one rule per finding kind (`specdoctor/fact-fails`, `/stale`, ...) with a short description; one
result per finding, level `error`, `warning` or `note`. Exit codes are those of `check`. The writer takes the `check --json`
shape, so the CLI and the [[github-action]] share it.

**Locations.** The primary location is always the page file, line 1: a finding is a page and the code disagreeing and the page
is where it is fixed, and findings carry no page line. The code goes in `relatedLocations`: the file and line of a boundary
break (`src/ui/banner.js:2`), or the claimed file of a stale entry. Each result has a `partialFingerprints` entry holding its
[[baseline]] key, so GitHub tracks it across runs. Baselined findings are `note` results with a `suppressions` entry and
`baselineState: unchanged`; new ones get `baselineState: new` once a baseline exists.

Code uris are relative to the git root: the CLI takes the prefix from `git rev-parse --show-prefix`, so a project in a subfolder gets it.

Upload (the action never uploads itself):

```yaml
permissions: { contents: read, security-events: write }
steps:
  - uses: actions/checkout@v5
  - uses: PaulLonge/specdoctor@main
    with: { sarif: true }
  - if: always()
    uses: github/codeql-action/upload-sarif@v3
    with: { sarif_file: specdoctor.sarif }
```

```facts
lib/sarif.mjs: has "version: '2.1.0',"
lib/sarif.mjs: has "name: 'specdoctor'"
lib/sarif.mjs: has "relatedLocations"
specdoc.mjs#parseArgs: has "a === '--sarif'"
action.yml: has "specdoctor.sarif"
ciout.test.mjs: has "sarif: 2.1.0 shape"
```

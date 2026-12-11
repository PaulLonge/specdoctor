---
id: baseline
title: Baseline: adopt without failing
status: built
summary: check --baseline-write records today's findings; later checks report those as known and only new findings count.
area: ci
links: [check@f3c2629e, decision-borrow-from-competitors@9a0ad7cf]
code: [lib/baseline.mjs@1679e8b5]
---
An existing project has findings on day one. `specdoc check --baseline-write` writes them to `specdoc-baseline.json` in the
pages root; from then on `check` prints each one as `INFO <file>: known: <message>`, does not count it as an error or warning,
and ends its summary line with `, N baselined`. `--no-baseline` ignores the file. `check --json` keeps `errors` and `warnings`
for new findings only and adds `known` (each marked `baselined: true`) and `fixed`. Commit the file: it is how CI knows.

**What makes a finding "the same"** next run: its key, `page id | kind | target`. The kind comes from the message (fact-fails,
stale, broken-link, length, ...), the target is what it is about: the fact line, the changed path, the link. Numbers and
notes are left out ("file says 60" becoming 75, a page growing from 901 to 1400 words, a line moving) so a known finding
stays known; a different fact line, a second changed file or another broken link is new and counts. A boundary fact is
keyed per breaking import (`page|boundary|fact line|file->specifier`, no line number): a finding is known only when all its
imports are baselined, so a new breaking import fails and is named in the message (`new: ...`). A finding made of parts must
get one key per part, so a baseline never hides a new part.

A baseline key no finding matches any more is reported as `INFO fixed, remove from baseline: <key>` on every run until
`--baseline-write` prunes it (it rewrites the file from all current findings, so it also accepts new ones: review the diff).
Info findings (planned facts) are never baselined. The [[github-action]] reads `known` and prints one summary line, no
annotations. Decision: [[decision-borrow-from-competitors]].

```facts
lib/baseline.mjs: has "export const BASELINE_FILE = 'specdoc-baseline.json';"
lib/baseline.mjs#keyOf: has "`${f.id || f.file}|${kind}|${target}`"
lib/baseline.mjs#applyBaseline: has "baselined: true"
specdoc.mjs#main: has "baselined"
lib/baseline.mjs#keysOf: has "|boundary|"
specdoc.mjs#parseArgs: has "'--baseline-write': 'baselineWrite'"
specdoc.mjs#parseArgs: has "'--no-baseline': 'noBaseline'"
ciout.test.mjs: has "baseline key: page + kind + target"
```

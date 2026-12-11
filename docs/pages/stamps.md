---
id: stamps
title: Stamps: this changed since someone read it
status: built
summary: Each links:/code: entry carries the first 8 hex of a SHA-256 of its target; check warns when the target has changed.
area: core
code: [specdoc.mjs#fileStamp@cc4822e3, specdoc.mjs#pathStamp@b513f411, specdoc.mjs#linkStamp@c3ab0dfd, specdoc.mjs#stampsOf@3d7a18ae, specdoc.mjs#stampPages@28ab5410]
---
A stamp says "go look", not "wrong". `check` recomputes every stamp; a mismatch is a WARN `changed since stamped`, and
`stale` lists them (with git diff hunks given `--since`); in git each gets a verdict, likely or unlikely ([[owed-relevance]]). `stamp <id>` rewrites only the header's list lines, byte for byte otherwise.

- A code file: its code, comments removed and whitespace normalised ([[code-stamps]]). Any other file: its bytes with CRLF
  turned into LF, so Windows and Linux checkouts agree. The older bytes stamp of a code file is still accepted while fresh.
- A folder: the sorted `relpath\0filestamp` lines of every file under it (dot-folders, `node_modules`, `__pycache__` skipped).
- A page (a link): only its essentials, title, status, summary and superseded_by, so editing a page's body never makes
  the pages that link to it look changed. Older v4 whole-page stamps are still accepted while fresh.
- An anchor (`path#name`): only that part of the file, see [[anchors]].

No git needed; stamps survive rebases and squashes. A target outside the project is a [[sibling-repos]] entry.

```facts
specdoc.mjs: has "createHash('sha256').update(s, enc).digest('hex').slice(0, 8)"
specdoc.mjs#fileStamps: has ".replace(/\r\n/g, '\n')"
specdoc.mjs#linkStamp: has "[p.title, p.status, p.summary, p.superseded_by]"
specdoc.mjs#walkFiles: has "e.name !== '__pycache__'"
```

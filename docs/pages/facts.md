---
id: facts
title: Facts: this is still true
status: built
summary: A ```facts block holds one checkable claim per line; check proves each against the code on every run.
area: core
code: [specdoc.mjs#parseFact@438aab58, specdoc.mjs#evalFact@f85569b6, specdoc.mjs#pageFacts@fba67a8c]
---
Forms: `path: NAME = value` (first assignment wins, comment lines skipped), `has "text"` / `lacks "text"`, `code-has` /
`code-lacks` (comments removed first), `present` / `absent`; folders are searched file by file; `.json` takes a dotted path.
`path#anchor` scopes any fact to the anchor's extent. Boundary facts (`area a never uses b`) are proved from the import graph,
see [[boundaries]].

Severity follows status: failing on built/on-preview/live is an ERROR; planned pages are skipped unless `check --planned`
(INFO); on a dropped or superseded page a fact that still holds is a WARN (the old code still runs).

Limit found dogfooding: there is no pattern form, so "every import is a `node:` built-in" cannot be a fact. This project uses
`package.json: absent` instead (see [[decision-node-builtins-only]]).

```facts
specdoc.mjs#evalFact: has "code-has"
specdoc.mjs: has "fact fails: "
specdoc.mjs: has "retired page's fact still holds"
specdoc.mjs: has "planned fact fails: "
```

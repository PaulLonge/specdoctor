---
id: facts
title: Facts: this is still true
status: built
summary: A ```facts block holds one checkable claim per line; check proves each against the code on every run.
area: core
code: [specdoc.mjs#parseFact@638eb560, specdoc.mjs#evalFact@c7668c39, specdoc.mjs#pageFacts@b15d9964, specdoc.mjs#folderFact@6bbb4ac6]
---
Forms: `path: NAME = value` (first assignment wins, comment lines skipped), `has "text"` / `lacks "text"`, `code-has` /
`code-lacks` (comments removed first), `present` / `absent`; folders are searched file by file; `.json` takes a dotted path.
A folder search never opens images, audio, video, fonts, archives or files over 1 MB, and strips comments only from files whose
text holds the words (axisless's `site/: code-lacks` over 2,937 files went from 26 s to under 1 s). One run reads a file once.
A folder fact's result is kept in `.specdoctor/fact-cache.json` while no file under the folder changes (size and mtime, from a
listing: nothing is opened), so the first run of the day on a cold disk does not re-read the folder (axisless: 19 s cold).
`path#anchor` scopes any fact to the anchor's extent. The name may carry a type or be a quoted key, so Rust and Python read as
written: `src/a.rs: MAX: i64 = 300_000`, `cfg.py: "batch_size": 32`.

**Patterns**: `matches /regex/flags` holds when the regex matches the file, anchor or folder (any file); `no-match /regex/flags`
when it does not; `matches /regex(capture)/ = value` compares the first capture group. It runs over the whole text, so
`\s*` spans lines: `a.rs: matches /param!\(\s*batch,\s*default = (\d+)/ = 300`. Flags `i m s u`; `^` and `$` match line ends
only with `m`. Boundary facts (`area a never uses b`) are proved from the import graph,
see [[boundaries]].

Severity follows status: failing on built/on-preview/live is an ERROR; planned pages are skipped unless `check --planned`
(INFO); on a sketch page a failing fact is a WARN; on a dropped or superseded page a fact that still holds is a WARN (the old code still runs).

Dogfooding found there was no pattern form, so "every import is a `node:` built-in" could not be a fact; `no-match` now can.
This project still uses `package.json: absent` (see [[decision-node-builtins-only]]).

```facts
specdoc.mjs#evalFact: has "code-has"
specdoc.mjs: has "fact fails: "
specdoc.mjs: has "retired page's fact still holds"
specdoc.mjs: has "planned fact fails: "
specdoc.mjs#parseFact: has "(matches|no-match)"
specdoc.mjs#parseFact: has "typedEquals(c[4])"
specdoc.mjs#memoText: has "BINARY_EXT.test(f)"
specdoc.mjs#folderFact: has "!t.includes(f.text)) continue;"
specdoc.mjs#evalFact: has "if (c.data[key]?.sig === sig) return c.data[key].result;"
specdoc.mjs#saveFactCaches: has "if (!c.dirty || !fs.existsSync(path.dirname(c.file))) continue;"
```

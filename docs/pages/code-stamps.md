---
id: code-stamps
title: "Code-aware stamps: comments and formatting do not count"
status: built
summary: A code file's stamp hashes its code with comments removed and whitespace normalised; the old raw-bytes stamp still counts as fresh.
area: core
links: [decision-owed-that-means-something@6ccd55df, stamps@fcc715b8]
code: [lib/codetext.mjs@c06bc017, specdoc.mjs#fileStamps@3179fbd8, specdoc.mjs#textStamps@99cd1fc8, specdoc.mjs#pathStamps@0755adc8]
---
A comment or formatting edit used to make every page claiming the file owed, and that teaches agents to stamp without reading.
Now a code file (a language `lib/codetext.mjs` knows: JS/TS, Rust, Go, the JVM languages, C/C++, Python, shell, CSS, HTML, Lua,
SQL) is stamped on its code: comments gone, whitespace normalised. Other files (markdown, JSON, data) keep the byte stamp of
[[stamps]].

The scanner keeps strings, template literals and regex literals as written, so `"http://x"` is not a comment and a change inside
a string counts. Whitespace per family: C-like code keeps a space only between two word characters (reflowing a call hashes the
same; `a - -b` keeps its space); Python keeps lines and indentation (inside brackets a newline is a space) and drops docstrings;
shell keeps lines; CSS, HTML, SQL and Lua collapse each run to one space (a space can matter in a selector).

**Back-compat.** Each entry accepts `[new form, old form]`: the old raw-bytes stamp of a file, an anchor's extent text, or a
folder of raw file stamps still counts as fresh, so upgrading never makes a page "changed since stamped". `stamp` writes the new
form; [[anchors]] get the same treatment on their slice.

```facts
specdoc.mjs#fileStamps: has "const stamps = code === null ? [raw] : [hash8(code, 'utf8'), raw];"
specdoc.mjs#pathStamps: has "return now === old ? [now] : [now, old];"
specdoc.mjs#stampsOf: has "return x ? textStamps(x.text, file) : [];"
lib/codetext.mjs: has "else if ((last === '+' || last === '-') && tok[0] === last) sep = ' ';"
lib/codetext.mjs: has "text[i - 1] !== ':'"
```

---
id: anchors
title: Anchors: claim part of a file
status: built
summary: path#name claims one declaration (or a JSON subtree, a markdown section, a line range), so a big shared file does not stale every page.
area: core
links: [stamps@fcc715b8]
code: [specdoc.mjs#anchorExtent@2a63b20e, specdoc.mjs#codeExtent@69d6a8f0, specdoc.mjs#anchorIssue@21511714]
---
`#name` finds a declaration (function, class, const/let/var, type, interface, enum, def, or a member) with a small bracket
scanner, not a parser. **Never a silent guess**: one top-level match wins, otherwise exactly one must match, else the error names
every match and asks for `#Parent.name` or `#name@<line>`. The extent starts at the doc comment above and ends where the
statement ends; declare-then-fill statements right after it belong to it.

`.json` takes a dotted path (`#a.b.0`, `#list[id=x]`), `.md` a heading, any file `#L10-L40`.

Not found or ambiguous: ERROR on active pages, WARN on planned and retired ones. This project claims its own big file,
`specdoc.mjs`, through anchors only.

```facts
specdoc.mjs#anchorIssue: has "ambiguous anchor"
specdoc.mjs#anchorIssue: has "): use #Parent.${name} or #${name}@<line>"
```

---
id: decision-optional-switches
title: Decision: installs and the model are optional switches
status: live
summary: Real parsers and the model are allowed, but as switches that are off by default, so the public repo stays install-free.
type: decision
about: [import-graph@cbe92af0, llm-switch@e17adbb9]
---
> "why not allow an install for python? Area names from folders and one time config shouldn't this be the whole point of using
> llm? Could these 2 be optional switches for the GitHub repo?" (Paul, 10 Dec 2026, `docs/PLAN-v6.md`)

Built as `"parsers": "auto"` (the project's own TypeScript, Python's `ast`; no install) and `"llm": "agent" | "api"`
([[llm-switch]]). The plan's optional tree-sitter install for other languages is not built; Rust, the JVM languages, Go and C/C++ are read
with regexes instead ([[import-graph]]).

```facts
specdoc.mjs#loadConfig: has "parsers: 'regex'"
specdoc.mjs#loadConfig: has "llm: { route: 'off' }"
```

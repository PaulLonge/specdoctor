---
id: architecture
title: specdoctor's own shape
status: built
summary: The seven areas of this repo and the boundaries between them, proved by check.
type: area
links: [boundaries@2585efd6]
about: [decision-node-builtins-only@7176eaf9]
---
`core` is `specdoc.mjs`: the CLI entry and every page check. `commands` (`lib/cli.mjs`) runs the v6/v7 commands. `model`
(project, overview, usage) is read by everything. `agent` (hooks, survey, decisions), `map` (map, client, history) and `live` (serve,
trail, inbox, changes) sit on top; `llm` is a leaf.

`core` and the `lib/` modules import each other (`specdoc.mjs` hands commands to `lib/cli.mjs`, and `lib/` imports helpers from
`../specdoc.mjs`), so the map draws red cycle links. ES modules allow it; splitting the helpers out of `specdoc.mjs` would remove it.

```facts
area llm uses nothing
area model uses only core
area map uses only core, model
area live never uses agent
area live never uses commands
package.json: lacks "\"dependencies\""
```

---
id: v6-commands
title: The v6 and v7 commands
status: built
summary: lib/cli.mjs runs setup, overview, areas, survey, suggest, decisions, map, hook, comment(s), answer, close, serve, which, mcp ([[mcp]]), usage, prune and todo.
area: commands
code: [lib/cli.mjs@eb97bae2]
---
`specdoc.mjs` hands every command in `V6_COMMANDS` to `runV6`, which builds the [[project-model]] once and runs it.
`hook <event>` reads the hook JSON on stdin and never fails (exit 0, nothing printed on error; `SPECDOCTOR_DEBUG` prints the
stack). `setup`, like `hook`, runs before the pages root must exist: it creates it ([[cold-start]]). `init --hooks` writes the hooks block ([[hooks]]). `map` writes `.specdoctor/map.html` by default; `serve` defaults to port
4317 ([[serve]]). `overview <area>` opens one area ([[layered-overview]]). `areas --unresolved` lists the imports and files the graph could not read ([[unresolved-imports]]). Comment commands are the CLI side of the [[comments-inbox]]. `usage` and `prune` print [[usage]] and [[prune]]; `todo` counts the [[todo-lists]]; `survey` marks drafts for files still changing ([[coverage-ranking]]).

```facts
lib/cli.mjs: has "export const V6_COMMANDS = ['setup', 'overview', 'areas', 'hook', 'survey', 'suggest', 'decisions', 'map', 'comment', 'comments', 'answer', 'close', 'serve', 'which', 'mcp', 'usage', 'prune', 'todo'];"
lib/cli.mjs#runV6: has "opts.port === undefined ? 4317"
lib/cli.mjs#runV6: has "areaCard(model, rest[0]"
lib/cli.mjs#runV6: has "path.join(projectRoot, '.specdoctor', 'map.html')"
```

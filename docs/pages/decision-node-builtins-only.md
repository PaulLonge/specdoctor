---
id: decision-node-builtins-only
title: Decision: Node built-ins only
status: live
summary: specdoctor has no npm dependencies and no build step: copy specdoc.mjs and lib/ into a project and run it with Node 22+.
type: decision
about: [llm-switch@e17adbb9, serve@a4e0126d]
---
From the first versions (`README.md`: "One file, Node 22+ built-ins only. No install, no build step"), kept in v6 when `lib/`
was added and in v7 for the server (plain `http`, plain `fetch` for the API, no SDK). Optional parsers use what the project already
has ([[decision-optional-switches]]).

A fact cannot say "every import is `node:` or relative" (facts have no patterns), so this page proves the proxies: `package.json` (added to publish on npm, [[package]]) lists
no dependencies, and the API call has no SDK.

```facts
package.json: lacks "\"dependencies\""
node_modules/: absent
lib/llm.mjs: code-lacks "@anthropic-ai"
lib/serve.mjs: has "import http from 'node:http';"
```

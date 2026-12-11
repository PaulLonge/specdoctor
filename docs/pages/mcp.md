---
id: mcp
title: MCP server: any agent can ask for the pages
status: built
summary: `specdoc mcp` is a read-only MCP server over stdio (JSON-RPC by hand): overview, pages for a file, a page, lists, search, check and areas.
area: agent
links: [package@5bb134d7, decision-borrow-from-competitors@9a0ad7cf, hooks@6308a1fb, agents-setup@569c8b57, decision-node-builtins-only@7176eaf9]
code: [lib/mcp.mjs@0657abc4]
---
From [[decision-borrow-from-competitors]]: an agent that is not Claude Code (Cursor, Codex, anything with MCP) has no hooks
([[hooks]]), so it asks. `node specdoc.mjs mcp [--root ..] [--project ..]` speaks MCP protocol 2025-06-18 over stdin/stdout, one
JSON-RPC message per line, written by hand (no SDK: [[decision-node-builtins-only]]). It answers `initialize`, `ping`,
`tools/list`, `tools/call` and ignores notifications. Unknown method: error -32601; malformed JSON: -32700. Only JSON-RPC reaches
stdout; logs go to stderr. A tool that fails returns `isError: true`, not a protocol error. Pages are re-read on every call.

**Tools** (all read-only): `overview` (call first; with `area`, one area: [[layered-overview]]), `pages_for_file` (before touching a file), `read_page` (text plus fact
results), `list_pages` (status, type, area), `search_pages` (top 20), `check` (errors and warnings as data), `areas` (with the unresolved-import and unparsed-file counts: [[unresolved-imports]]).
Results are text plus `structuredContent`.

**No write tools, on purpose.** Stamping must follow a human or agent re-reading the page (rule 6); a stamp tool would let any
agent make a page look confirmed without reading it. So the server is safe to hand to any agent: it cannot change a file.

**Setup**: `init --mcp` merges the server into `.mcp.json` (Claude Code; other servers kept; idempotent) and prints the
Cursor (`.cursor/mcp.json`) and Codex (`~/.codex/config.toml`, `[mcp_servers.specdoctor]`) snippets. The entry is the local
path when the tool is vendored, and `npx -y specdoctor mcp` with `--npx` (or when the tool runs from `node_modules`): the
simplest form for projects that do not vendor it ([[package]]); from a global install, `specdoc mcp`. On Windows an npm command starts through `cmd /c`, which Claude Code needs there. `serverInfo.version` is read from `package.json`.

```facts
lib/mcp.mjs: PROTOCOL_VERSION = '2025-06-18'
lib/mcp.mjs: has "name: 'overview',"
lib/mcp.mjs: has "areaCard(model, String(a.area)"
lib/mcp.mjs: has "name: 'pages_for_file',"
lib/mcp.mjs: has "name: 'read_page',"
lib/mcp.mjs: has "name: 'list_pages',"
lib/mcp.mjs: has "name: 'search_pages',"
lib/mcp.mjs: has "name: 'check',"
lib/mcp.mjs: has "name: 'areas',"
lib/mcp.mjs: has "slice(0, 20)"
lib/mcp.mjs: has "-32601, `Method not found"
lib/mcp.mjs: has "code: -32700"
lib/mcp.mjs: lacks "stampPages"
lib/mcp.mjs: has "shim('npx', ['-y', 'specdoctor', 'mcp'"
lib/mcp.mjs: has "shim('specdoc', ['mcp'"
lib/mcp.mjs: has "{ command: 'cmd', args: ['/c', command, ...args] }"
lib/cli.mjs: has "'serve', 'which', 'mcp'"
```

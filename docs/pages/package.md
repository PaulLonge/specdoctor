---
id: package
title: The npm package and the MCP registry entry
status: built
summary: specdoctor ships on npm as `specdoctor` (bins `specdoc` and `specdoctor`) and `server.json` lists the MCP server in the official registry.
area: core
links: [decision-publish-and-polish@ba21196b, mcp@a5407fa0, decision-node-builtins-only@7176eaf9]
code: [package.json@45622104, server.json@1d5bf9c6]
---
From [[decision-publish-and-polish]]. The package is `specdoctor`, no dependencies, no install scripts, Node 22+. Both bins
run `specdoc.mjs`; `npx -y specdoctor mcp` starts the [[mcp]] server. `files` is an allow-list: `specdoc.mjs`, `lib/`,
`examples/demo/` (so `npx` users can try the demo), README and LICENSE. A test walks the import graph and fails when a file
the tool needs is not in `files`.

**Run through a link.** An npx bin is a link; the tool compares its real path with the one it was started by, so it resolves
the link first (`realpath` in `specdoc.mjs`).

**One version.** `package.json`, `server.json` (twice) and the MCP server's `serverInfo.version` (read from `package.json` in
`lib/mcp.mjs`) are the same number; `package.test.mjs` checks it.

**Registry.** `mcpName` in `package.json` must equal `name` in `server.json`; the registry checks it against the published
package. Description is at most 100 characters. Publishing needs Paul's npm and GitHub sign-in: the steps are in
`docs/PUBLISHING.md`.

**Config for users.** `init --mcp --npx` writes `{"command":"npx","args":["-y","specdoctor","mcp"]}`; the default stays the
local path when the tool is vendored (and npx form when it runs from `node_modules`).

```facts
package.json: has "\"name\": \"specdoctor\","
package.json: has "\"version\": \"1.2.0\","
package.json: has "\"mcpName\": \"io.github.PaulLonge/specdoctor\""
package.json: has "\"specdoc\": \"specdoc.mjs\""
package.json: has "\"specdoctor\": \"specdoc.mjs\""
package.json: has "\"node\": \">=22\""
package.json: lacks "\"dependencies\""
package.json: lacks "postinstall"
server.json: has "\"name\": \"io.github.PaulLonge/specdoctor\","
server.json: has "\"registryType\": \"npm\","
server.json: has "\"value\": \"mcp\""
specdoc.mjs: has "fs.realpathSync(p)"
lib/mcp.mjs: has "export const SERVER_VERSION = readVersion();"
```

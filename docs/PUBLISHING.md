# Publishing specdoctor

Everything is prepared; nothing has been published. Run these in order, from a clean checkout of `main` at the release commit.
npm and the registry need your own sign-in, so an agent cannot do the steps marked **you**.

## 0. Before you start

```
node --test --test-reporter=tap *.test.mjs      # all green
node specdoc.mjs check                          # no errors
```

To release a new version later, change the version in `package.json` and in `server.json` (twice: top level and
`packages[0].version`); `package.test.mjs` fails if they differ.

## 1. npm (you)

```
npm pack --dry-run          # lists the 37 files that ship (~164 kB packed); check nothing private is in it
npm login                   # opens the browser; npm will ask for a one-time code if 2FA is on
npm publish --access public
```

`npm publish` also runs no install scripts: there are none. Check: https://www.npmjs.com/package/specdoctor and then
`npx -y specdoctor overview` in an empty folder.

## 2. MCP registry (you)

The registry verifies that `mcpName` in the published `package.json` equals `name` in `server.json`
(`io.github.PaulLonge/specdoctor`), so step 1 must come first. With GitHub login the name must start with `io.github.PaulLonge/`.

Install the publisher (Windows PowerShell):

```
$arch = if ([System.Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture -eq "Arm64") { "arm64" } else { "amd64" }
Invoke-WebRequest -Uri "https://github.com/modelcontextprotocol/registry/releases/latest/download/mcp-publisher_windows_$arch.tar.gz" -OutFile mcp-publisher.tar.gz
tar xf mcp-publisher.tar.gz mcp-publisher.exe
```

(macOS/Linux: `brew install mcp-publisher`.) Then, in the repo root:

```
mcp-publisher validate      # checks server.json against the schema, without publishing
mcp-publisher login github  # prints a code; enter it at https://github.com/login/device
mcp-publisher publish
curl "https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.PaulLonge/specdoctor"
```

## 3. Glama and mcp.market (you)

Both read the public GitHub repo; neither needs npm.

- **Glama** (glama.ai/mcp/servers): sign in with GitHub, "Add Server", paste `https://github.com/PaulLonge/specdoctor`. It
  wants a license (MIT, present), a README, and, to claim and score the server, a `glama.json` in the repo root listing the
  maintainers: `{"$schema": "https://glama.ai/mcp/schemas/server.json", "maintainers": ["PaulLonge"]}` (check their current form
  before adding it). It may offer to run the server in a container; the start command is `node specdoc.mjs mcp`, no env vars.
- **mcp.market** (mcpmarket.com, "Submit"): GitHub repo URL, a name, a short description and a category (Developer Tools).
  Use the one-liner from `server.json`.

Short description for both: "Read-only MCP server over design pages: overview, the pages that claim a file, a page with its fact
results, search, check and areas. Node built-ins only, no dependencies."

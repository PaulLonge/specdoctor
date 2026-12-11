---
id: decision-borrow-from-competitors
title: Decision: an MCP server, and ideas borrowed from similar tools
status: live
summary: Build an MCP server, a baseline so existing repos can adopt without failing, SARIF output, and warn/block levels for the edit hook.
type: decision
---
> "Ooh we should have an mcp server right? Yeah take ideas from them" (Paul, 11 Dec 2026, in chat)

He was answering the competitor research (`docs/research/RESEARCH-competitors.md`). The ideas named there, all to be built:

1. **MCP server**: any agent with MCP (not only Claude Code) can ask specdoctor for the overview, the pages for a file, a page, and check results.
2. **Baseline**: record today's findings so an existing repo adopts specdoctor without failing; only new problems fail (DocGuard, asmuelle/spec-drift).
3. **SARIF output**: findings appear in GitHub's code scanning tab.
4. **Levels for the edit hook**: observe, warn or block, so a team chooses how hard the agent is held to its pages (jazzmind/specguard).

Kept from [[decision-node-builtins-only]]: no npm dependencies, so the MCP server speaks JSON-RPC over stdio by hand.

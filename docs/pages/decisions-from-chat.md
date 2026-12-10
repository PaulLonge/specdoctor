---
id: decisions-from-chat
title: Decisions from chat
status: built
summary: Optional: finds what the human said that reads like a decision, quoted verbatim, and asks the agent to make decision pages.
area: agent
code: [lib/decisions.mjs@0d915f08]
---
Off by default (`"decisions": true` turns it on in the Stop hook). `decisions --transcript <file>` reads a Claude Code session
JSONL, keeps the human's own messages (not tool results or command output), and picks the sentences with a decision cue
("let's", "go with", "I want", "never", "option B", ...). The agent route prints a brief: write or update a `type: decision`
page, quoting verbatim and dated. With `llm: "api"` it drafts pages into `.specdoctor/proposed/` for a human to move.

Deliberately broad: the agent or the human accepts or ignores each proposal. The checks never depend on it.

```facts
lib/decisions.mjs#decisionQuotes: has "clean.length <= 280"
lib/decisions.mjs#proposalBrief: has "props.slice(-8)"
specdoc.mjs#loadConfig: has "decisions: false"
```

---
id: agents-setup
title: Setup for other agents: AGENTS.md, Cursor, which
status: built
summary: init --agents writes the rules block into CLAUDE.md, AGENTS.md (Codex, Jules, Amp) and .cursor/rules/specdoctor.mdc; `which <file>` stands in for the hooks.
area: core
links: [init-and-rules@6479d84a, hooks@720dce83, v6-commands@072adf97]
code: [specdoc.mjs#agentTargets@3afcd4ae, specdoc.mjs#NO_HOOK_RULES@cbf2e039, specdoc.mjs#needsHandRules@9c9f8fd5, specdoc.mjs#AGENT_TARGETS@f786c8f0, lib/cli.mjs#runV6@d1c35266]
---
`init --agents <list>` (names: `claude`, `agents-md` with aliases `codex`, `jules`, `amp`, `agents`; `cursor`; `all`) writes the
same marker-delimited rules block as `--rules`, one file per agent, merged and idempotent (see [[init-and-rules]]):
CLAUDE.md, AGENTS.md at the project root, `.cursor/rules/specdoctor.mdc`. A new Cursor file starts with frontmatter
(`description`, `alwaysApply: true`); an existing one keeps its own. Each file is added to `specdoc.json` `rules`, so `check`
warns when a block goes stale. `--rules` and `--agents` combine.

Agents without hooks ([[hooks]] are Claude Code only) get one more rule, 12, in AGENTS.md and `.mdc` files (any file so named):
run `overview` at session start, run `which <file>` before editing and read what it names, re-stamp, and run `check` before
finishing. CLAUDE.md keeps the plain rules. `which <file>...` ([[v6-commands]]) prints the pages claiming each file as the
hooks' page cards do (`--json` for machines); a file no page claims says so.

Decision (11 Dec 2026): with no `--agents`, `init` never writes files nobody asked for. If `AGENTS.md` or `.cursor/` already
exists it prints a `hint:` line naming the flag. Auto-including would edit files that belong to other tools' users unasked.

```facts
specdoc.mjs: has "export const AGENT_TARGETS = { claude: 'CLAUDE.md', 'agents-md': 'AGENTS.md', cursor: '.cursor/rules/specdoctor.mdc' };"
specdoc.mjs#NO_HOOK_RULES: has "12. **No hooks here"
specdoc.mjs#needsHandRules: has "AGENTS"
specdoc.mjs#init: has "hint: ${file} exists"
lib/cli.mjs: has "if (command === 'which')"
```

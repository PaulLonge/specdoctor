---
id: hooks
title: Claude Code hooks: pages arrive, edits are owed
status: built
summary: SessionStart gives the overview, PostToolUse brings the pages claiming a file and marks edits owed, Stop sends the agent back once; hooks.level observe, warn or block sets how hard.
area: agent
code: [lib/hooks.mjs@5433d904]
---
`init --hooks` merges four hooks into `.claude/settings.json` (ours replaced, everything else kept), using
`$CLAUDE_PROJECT_DIR` paths so one settings file works on every checkout:

- **SessionStart**: the [[overview]], then the unfinished [[todo-lists]] (and the session keeps which unclaimed files are much imported).
- **PostToolUse** (Read, Edit, Write, MultiEdit, NotebookEdit): up to 3 pages claiming the file, once a session each; an edit that
  changes claimed code leaves those pages owed, with a short note by verdict ([[owed-notes]]); a new code file no page claims is
  flagged (not a test or a vendored specdoctor). Open comments are delivered here too ([[comments-inbox]]).
- **UserPromptSubmit**: comments arrive with the next prompt.
- **Stop**: pages touched this session that changed (`likely` or `unknown`) or fail, new unclaimed files, unanswered comments, finished to-do lists: the
  agent is sent back once; the second stop passes and an item never blocks twice. `unlikely` pages are stamped instead.

Cold start ([[cold-start]]) adds three once-per-session notes: a draft area page's purpose (PostToolUse, and one Stop question
after an edit there), and a settled, much-imported file no page claims (PostToolUse on edit).

**Levels.** `specdoc.json` `"hooks": { "level": ... }` says how hard the hooks hold the agent:

- `observe`: nothing is injected and nothing blocks; every hook only appends to the [[trail]] (comments from the human still arrive).
- `warn`: SessionStart and PostToolUse as above; Stop never sends the agent back, it shows the owed list as a message to the person.
- `block` (the default, today's behaviour): as described above, Stop sends the agent back once.

Under `warn` the owed list is a message to the person only; the agent does not see it.

Hooks never fail a session: any error prints nothing. Per-session state is in the system temp folder. Each hook appends to the
[[trail]]. They are on in this repo and in Paul's others since 11 Dec 2026.

```facts
lib/hooks.mjs: has "export const levelOf = (model) => model.config?.hooks?.level || 'block';"
lib/hooks.mjs#stop: has "{ systemMessage: parts.join"
specdoc.mjs: has "export const HOOK_LEVELS = ['observe', 'warn', 'block'];"
lib/hooks.mjs: has "const EDIT_TOOLS = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit'];"
lib/hooks.mjs#hooksBlock: has "timeout: 30"
lib/hooks.mjs#fileNotes: has ".slice(0, 3)"
lib/hooks.mjs#stop: has "if (input.stop_hook_active) return null;"
```

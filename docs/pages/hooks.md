---
id: hooks
title: Claude Code hooks: pages arrive, edits are owed
status: built
summary: SessionStart gives the overview, PostToolUse brings the pages claiming a file and marks edits owed, Stop sends the agent back once.
area: agent
code: [lib/hooks.mjs@6c024f94]
---
`init --hooks` merges four hooks into `.claude/settings.json` (ours replaced, everything else kept), using
`$CLAUDE_PROJECT_DIR` paths so one settings file works on every checkout:

- **SessionStart**: the [[overview]].
- **PostToolUse** (Read, Edit, Write, MultiEdit, NotebookEdit): up to 3 pages claiming the file, once a session each; an edit says
  which pages it leaves owed; a new code file no page claims is flagged (not a test or a vendored specdoctor). Open comments are delivered here too ([[comments-inbox]]).
- **UserPromptSubmit**: comments arrive with the next prompt.
- **Stop**: pages touched this session that changed or fail, new unclaimed files, unanswered comments: the agent is sent back
  once; the second stop passes and an item never blocks twice.

Hooks never fail a session: any error prints nothing. Per-session state is in the system temp folder. Each hook appends to the
[[trail]]. In this repo the hooks are not installed (as in Paul's other repos).

```facts
lib/hooks.mjs: has "const EDIT_TOOLS = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit'];"
lib/hooks.mjs#hooksBlock: has "timeout: 30"
lib/hooks.mjs#fileNotes: has ".slice(0, 3)"
lib/hooks.mjs#stop: has "if (input.stop_hook_active) return null;"
```

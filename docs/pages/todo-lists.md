---
id: todo-lists
title: "To-do lists: open work the tool counts"
status: built
summary: One dated file of tick boxes per piece of work in docs/todo/; `specdoc todo` counts them and gathers what waits on the human; hooks show open lists and ask for finished ones to be deleted.
area: agent
links: [decision-open-work-too@4c8b65ba]
code: [lib/todo.mjs@8919da99]
---
Each piece of work is `docs/todo/YYYY-MM-DD-what.md` (next to the pages root): a `#` title and `- [ ]` items. An item that waits on
the human starts with their name (`"human"` in `specdoc.json`) or `human:`. `STATE.md` only points at the lists.

- **`specdoc todo`** (`--json`): one line per list (done/total, waiting, days untouched), then everything waiting on the human as one
  numbered list. The numbers are for one reading: they move when an item is ticked.
- **SessionStart** adds the unfinished lists after the [[overview]], newest first, outside its 600-token budget but capped.
- **Stop** says once a session that a list is finished, so it is deleted; git keeps it. At level `observe` it says nothing ([[hooks]]).
- **`check`** warns about finished, undated and empty lists. Never an error: open work must not fail a build.

The tool cannot tell whether a ticked item is really done; the Stop note asks the agent to check before deleting.

```facts
lib/todo.mjs: TODO_SHOWN = 6
lib/todo.mjs#todoDir: has "'todo'"
lib/hooks.mjs#finishedTodos: has "state.reported.includes(`todo:${t.id}`)"
```

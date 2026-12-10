---
id: comments-inbox
title: Comments: talk to the running session
status: built
summary: A comment on a page, area, file or the project is a file in .specdoctor/inbox/; hooks deliver it once; the agent answers in the thread.
area: live
links: [serve@a4e0126d]
code: [lib/inbox.mjs@26e2bbf6, lib/hooks.mjs#deliverComments@d5c1619b]
---
Threads are `{ id, at, target, text, by, status: open|answered|closed, delivered: [sessions], answers }`. Made by `specdoc
comment` or the map's **Send to Claude**. The PostToolUse and UserPromptSubmit [[hooks]] hand each open thread to a session once;
the agent replies with `specdoc answer <id> "..."`; Stop counts a delivered thread still open as owed. On the map, a panel shows
the thread, and open comments put a count on their page or area.

**Ask now**: with `llm: "api"` the server answers from a pack of the target's pages (capped at 60,000 characters); otherwise the
question is queued as a comment for the next session.

```facts
lib/inbox.mjs: has "export const KINDS = ['page', 'area', 'file', 'project'];"
lib/inbox.mjs: SAFE_ID = /^[\w-]{1,80}$/
lib/serve.mjs#contextFor: has "text.length > 60000"
```

---
id: decision-open-work-too
title: "Decision: specdoctor covers open work too, not only design pages"
status: live
summary: What is unfinished and what waits on the human is part of "easy to ask what's going on"; it lives in dated to-do lists the tool counts, and length limits on state files are a separate global hook.
type: decision
links: [decision-end-user-vision@df1d7ec8, todo-lists@4888f67f]
---
> "Shouldn't things waiting on me as a to do list live in a separate maybe dated or organised file by type of work that state
> points to with something like over ifht run 19/11 status here last status incomplete 4/11 items. That's the kind of thing I
> thought specdoctor would help enforce too" (Paul, 23 Dec 2026, in chat)

> "Yeah" (Paul, same day, to: to-do lists in specdoctor, then a global length hook, then VRD, then a shorter CLAUDE.md for him to see)

He also asked whether this changes what specdoctor is for, or whether Claude misunderstood him. Claude's answer: it was read too
narrowly. The vision ([[decision-end-user-vision]]) already asked for "what's going on in the project". The first list of aims
(5 Dec, written by Claude) covered live, preview, planned and dropped, but not what waits on him. Work state then got one rule and no check.

What it looked like without a check: VRD's `STATE.md` reached 17,436 words on 26 Nov, was cut, and grew back twice.

Split: specdoctor owns the lists ([[todo-lists]]). The length of `STATE.md` and `CLAUDE.md` is held by Paul's global Claude Code
hook, because projects without specdoctor need it too.

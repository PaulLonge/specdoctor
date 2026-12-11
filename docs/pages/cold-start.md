---
id: cold-start
title: Cold start: one command, then pages written as the work reaches them
status: planned
summary: specdoc setup turns an existing project into one with an overview and an area page per area in one command; detail pages and area purposes are written by the user's own agent when its work first reaches that code.
area: agent
links: [decision-end-user-vision, survey-and-suggest, init-and-rules, hooks]
---
**Why**: on an existing repo `survey` only drafts, and the user has to know init, survey, stamp and facts first. The goal
([[decision-end-user-vision]]) is plug in and stop thinking.

**`specdoc setup`** (one command, never overwrites, safe to re-run): init (pages root, specdoc.json, `.gitignore`/`.gitattributes`),
the rules block into every agent file that exists (CLAUDE.md, AGENTS.md, Cursor; CLAUDE.md when none), the Claude Code hooks when
the project uses Claude Code (a `.claude/` folder or CLAUDE.md), then survey's areas and one `type: area` page per area with its
boundary fact, stamped and indexed. No detail pages up front. It ends by printing what it did and the one next step.

**Written as needed, by the agent already working there** (no API key, no extra bill):
- An area page whose purpose is still a survey draft is filled in the first time an agent works in that area: the hook adds one
  short note (once per area per session) asking for 2-3 lines of purpose from what it has just read, when the task is done.
- Stop asks at most once per session, and only when the agent edited code in a draft area (it has the context then). Never for
  reads alone. At hook level `warn` or `observe` it only notes.
- Editing a settled, much-imported file no page claims gets one note per session suggesting a page (coverage ranking decides).
- The overview shows how far along it is: `Area pages: 3 of 8 written`.

Detail pages for struggles (many reads, no page) are a later step.

---
id: cold-start
title: Cold start: one command, then pages written as the work reaches them
status: built
summary: specdoc setup turns an existing project into one with an overview and an area page per area in one command; detail pages and area purposes are written by the user's own agent when its work first reaches that code.
area: agent
links: [decision-end-user-vision@df1d7ec8, survey-and-suggest@06e97ba5, init-and-rules@6479d84a, hooks@6308a1fb, coverage-ranking@5a7fe14f]
code: [lib/cli.mjs#setup@021357f4, lib/hooks.mjs#coldNotes@5adde683, lib/hooks.mjs#draftAsk@c096bc3a, lib/hooks.mjs#deservingCandidates@d8584472, lib/hooks.mjs#fileRank@989db6ec, lib/overview.mjs#areaPagesLine@f7d2a6b4]
---
**Why**: on an existing repo `survey` only drafts, and the user has to know init, survey, stamp and facts first. The goal
([[decision-end-user-vision]]) is plug in and stop thinking.

**`specdoc setup`** (never overwrites; a re-run changes nothing): init, with the rules block in every agent file that exists
(CLAUDE.md, also when only `.claude/` exists; AGENTS.md; Cursor when `.cursor/` exists; CLAUDE.md when none), the hooks when that
includes CLAUDE.md, then survey's areas and one `type: area` page with its boundary fact for each area that has no area page
yet, stamped and indexed. No detail pages. It prints what changed and one `Next:` line.

**Written as needed, by the agent already working there** (no API key, no extra bill). A draft is an area page whose summary
still starts `(survey draft`.
- A read or edit in a draft area: one note per area per session asking for 2-3 lines of purpose when the task is done.
- Stop asks once per session, only after an edit in a draft area, never for reads; at `warn` a message to the person, at
  `observe` nothing.
- Editing an unclaimed file imported by `DESERVE_IMPORTERS` or more and settled ([[coverage-ranking]]): one note per session.
  SessionStart keeps those files (the overview has built the graph); the edit ranks only its file with one `git log -n3`.
- The overview: `Area pages: 3 of 8 written`, while any is a draft.

Measured on victory-road-daily (11 Dec): overview the same before and after (1.0-1.6 s, run to run); PostToolUse unchanged
except that one edit (+60-100 ms). Detail pages for struggles (many reads, no page) are a later step.

```facts
lib/hooks.mjs: DESERVE_IMPORTERS = 3
lib/cli.mjs#setup: has "if (!agents.length) agents.push('claude');"
lib/cli.mjs#setup: has "(has('CLAUDE.md') || has('.claude')) && 'claude'"
lib/cli.mjs#setup: has "{ perArea: 0 }"
lib/cli.mjs#setup: has "already set up: nothing changed"
lib/hooks.mjs#coldNotes: has "`draft:${draft.area}`"
lib/hooks.mjs#coldNotes: has "state.reported.push('deserve');"
lib/hooks.mjs#draftAsk: has "state.reported.push('ask:areas');"
lib/hooks.mjs#fileRank: has "`-n${CHURN_COMMITS}`"
lib/hooks.mjs#sessionStart: has "state.deserving = deservingCandidates(model, loose);"
lib/overview.mjs#areaPagesLine: has "Area pages: ${area.length - drafts} of ${area.length} written"
lib/overview.mjs: has "export const isSurveyDraft"
```

---
id: decision-end-user-vision
title: "Decision: the goal is plug in anywhere, docs stay good with no thinking, and the agent can always say what's going on"
status: live
summary: Paul's end-user goal for specdoctor, the gaps against it, and the trade-offs still open (Claude's recommendations noted, Paul to decide).
type: decision
links: [decision-use-before-posting@b26bd60f, decision-owed-that-means-something@6ccd55df]
---
> "My moonshot as end user is I plug this into any project. And at minimal extra cost to me or even thinking documentation is
> done well and things don't go stale, because documentation is good and organised it's easy to ask my ai agent what's going on
> in the project no matter how much it scales. How that works in the backend and any tradeoffs is up for discussion."
> (Paul, 11 Dec 2026, in chat)

Gaps against it (11 Dec): **cold start** (on an existing repo `survey` only drafts; the biggest gap); the user still has to know
stamp/facts/owed; facts are written by hand; nothing decides which pages should exist; the overview is flat and won't stay one
screen at 10,000 files (needs project > areas > pages).

Trade-offs, open. Claude's recommendations:
1. Write docs as needed, not up front: overview and area pages at install, detail pages when an agent first works or struggles
   in that code.
2. The user's own agent writes, during its normal work: no API key, no extra bill, specdoctor stays deterministic.
3. Near-invisible by default: unlikely changes handled automatically, the agent stopped only for likely ones, the human never asked.
4. Pages stay in the repo; specdoctor keeps its own commits tidy (stamps grouped, index rewritten only on real change).
5. Claude Code gets hooks, other agents get rules and MCP: say so plainly.

11 Dec, asked "shall I start that round [cold start and a layered overview] while the publish finishes?", Paul: "Yeah". So the
next round is [[cold-start]] and [[layered-overview]], built on recommendations 1-3 and 5 above; he has not ruled on them one
by one, so they stand as defaults until he does.

---
id: decision-adoption-first
title: Decision: make it adoptable before adding features
status: live
summary: After an outside review, the next work is a README that sells the benefit, a demo, a GitHub Action and setup for other agents; no new major features.
type: decision
---
> "Yeah we can build those" (Paul, 11 Dec 2026, in chat)

He was answering an outside review (ChatGPT, 11 Dec 2026). It said to "stop building sideways and start proving the core loop with
other people". The four things he agreed to:

1. A README that opens with the problem and the trial, and says what specdoctor does not claim.
2. A tiny demo project with one stale stamp, one failing fact and one broken boundary, each with a one-line fix.
3. A GitHub Action: changed stamps warn, failing facts and broken boundaries fail.
4. `init` setup for agents other than Claude Code (AGENTS.md, Cursor rules).

Which features to drop was decided the same day: see [[decision-drop-3d-and-skins]].

Still open, and Paul's call: the repo's GitHub description and topics, a first release, and any public posting.

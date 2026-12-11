---
id: layered-overview
title: The layered overview: project, then area, then page
status: planned
summary: The session-start overview stays one screen at any size; overview <area> opens one area (its folders, pages, owed work, wiring), so the agent can always say what is going on without reading everything.
area: model
links: [decision-end-user-vision, overview, areas]
---
**Why**: the [[overview]] lists every area with its files and pages. At 10,000 files and 40 areas it stops being one screen, and
"what's going on in the project" is answered by scrolling, not by structure ([[decision-end-user-vision]]).

**Layer 1, the project** (session start, about 600 tokens at most whatever the size): what the project is, progress and trust,
the areas that matter now (owed work, recent change, most code) one line each, the rest named in one line, what is owed and
planned, and how to open an area.

**Layer 2, one area**: `overview <area>` (and the MCP `overview` tool with `area`): its purpose, its folders with file counts
(sub-areas for a big area), its pages with status and summary, what is owed and planned there, what it uses and what uses it,
recent changes. About 500 tokens. A page is layer 3: the agent opens it.

The same budgets hold for a 50-file project and a 50,000-file one; the speed of 1.1.1 must hold too (session start under 2 s
on VRD).

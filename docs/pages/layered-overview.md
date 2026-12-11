---
id: layered-overview
title: The layered overview: project, then area, then page
status: built
summary: The session-start overview holds to 600 tokens at any size (the areas that matter now in detail, the rest on one line); overview <area> opens one area in about 500.
area: model
links: [decision-end-user-vision@df1d7ec8, overview@53dc8e35, areas@94cc4715]
code: [lib/overview.mjs#overview@e9393c21, lib/overview.mjs#areasNow@1bf63542, lib/overview.mjs#rankAreas@af12d716, lib/overview.mjs#areaLines@b91ee8c1, lib/overview.mjs#findArea@c64b4fe7, lib/overview.mjs#folderCounts@f97e59ca, lib/overview.mjs#areaData@706d49df, lib/overview.mjs#areaCard@35cd8761]
---
**Why**: the [[overview]] listed every area with its files and pages. At 10,000 files and 40 areas it stopped being one screen,
and "what's going on" was answered by scrolling, not by structure ([[decision-end-user-vision]]).

**Layer 1, the project** (`overview`, session start): rendered at the widest limits that fit 600 tokens (the overview's own
estimate, words x 1.35); limits shrink step by step (fewer uses, shorter purposes and summaries, fewer areas in detail, fewer
owed and planned lines). Up to 12 areas print one line each, biggest first, as before. Past that, the areas that matter now get a
line: owed work first (pages wrong, changed or never proved; not survey drafts, which after `setup` every area has and which are
written as work arrives: [[cold-start]]), then files committed in the last 14 days
(`model.recent`, one short git log), then size; the rest are named on one line with file counts. Each line says what is owed and
changed there. With one to three areas a big one names the folders it splits into. It ends with how to open an area.

**Layer 2, one area** (`overview <area>` and `--json`, the MCP `overview` tool with `area`): purpose (specdoc.json, else the
`type: area` page's summary and first paragraph), folders with counts (a big area's sub-folders; under a wrapper folder, where
the files finally split), pages owed first then by how recently their code changed, owed and planned there, uses / used by with
import counts, recent files. About 500 tokens, shrinking the same way. The name may be an area, one of its folders or a path
inside it; an unknown one names the close ones (exit 2, no usage text). `areaCard(model, name, { short: true })` is a 150-token
form for a hook to hand an agent entering an area; `areaData` is the same as data.

A page is layer 3: the agent opens it.

```facts
lib/overview.mjs: OVERVIEW_BUDGET = 600
lib/overview.mjs: AREA_BUDGET = 500
lib/overview.mjs: AREA_SHORT_BUDGET = 150
lib/project.mjs: RECENT_DAYS = 14
lib/overview.mjs: BIG_AREA = 30
lib/overview.mjs: has "export const OVERVIEW_MAX = { areas: 12, detail: 8,"
lib/overview.mjs: has "split(/\s+/).filter(Boolean).length * 1.35)"
lib/overview.mjs#rankAreas: has "y.owed - x.owed || y.recent - x.recent || b.files.length - a.files.length"
lib/overview.mjs#folderCounts: has "0.8 * list.length"
lib/overview.mjs#findArea: has "e.quiet = true"
lib/overview.mjs#areasNow: lacks "|| isDraft(p)"
lib/overview.mjs#areaData: has "page && !isDraft(page) ? stripLead(page.body) : ''"
lib/mcp.mjs: has "area: str('Optional: one area to open"
lib/cli.mjs#runV6: has "if (command === 'overview' && rest.length)"
layered.test.mjs: has "stays under the budget, owed areas first"
```

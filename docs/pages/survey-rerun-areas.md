---
id: survey-rerun-areas
title: Survey re-run skips areas that already have a page
status: planned
summary: survey --write after setup should not draft area-x-2 beside area-x, nor link new drafts to the duplicate.
area: survey
links: [survey-and-suggest, cold-start]
---
Found 19 Dec 2026 putting stickfigure-lab (flat Python) on specdoctor: `setup`, then new `areas` in specdoc.json, then
`survey --write`. It wrote `area-abilities-2`, `area-fights-2`, `area-library-2` and `area-tools-2` beside the existing
area pages, and every new draft's `Part of [[area-fights-2]]` pointed at the duplicate (10 broken links once they were deleted).
"ids never collide" is right for file pages; for an area that already has a `type: area` page, reuse it.
Also worth saying in setup's output: re-run `survey --write` after editing `areas`, since that is the obvious next step.

---
id: range-facts
title: Range facts on project-written reports
status: planned
summary: `path.json: key <= n`, `>=`, `between a b`, so a metric a project's own audit writes can be a fact.
area: core
links: [facts]
---
Some decisions are about output, not code: "a fight has under 15% frames where both fighters stand idle". stickfigure-lab
will write `<film>.audit.json` after each render; with range facts its page can say
`out/roster/ember_vs_frost.audit.json: both_idle_pct <= 15` and check fails when a render turns turn-based.
Facts today compare with `=` only. Also seen: a Python module constant (`roster.py#CARDS`, a top-level `CARDS = {`) is
"anchor not found"; Python assignments could count as declarations like JS `const`.

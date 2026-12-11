---
id: survey-and-suggest
title: survey and suggest
status: built
summary: survey drafts areas, page skeletons and proved facts for a project with few pages; suggest proposes facts for one page.
area: agent
code: [lib/survey.mjs@a09e0d05]
---
`survey` (dry run) / `--write`: the areas (into specdoc.json when none are set), one `type: area` page per area with a boundary
fact of today's wiring, and up to 5 pages per area (40 in all) for its most imported files (settled files before ones still changing, which the dry run marks: [[coverage-ranking]]), each claiming the file's main symbol
and carrying up to 4 facts for its literal constants, each checked to hold before it is written. Pages are stamped and indexed;
nothing existing is overwritten. Summaries read `(survey draft: ...)` until someone writes the purpose. With `llm: "api"` the
model writes purposes and summaries ([[llm-switch]]).

`suggest <id>` proposes facts: constants in the files a page claims or names whose name or value its text mentions.

```facts
lib/survey.mjs#surveyPlan: has "perArea = 5, max = 40"
lib/survey.mjs#constantFacts: has "n = 4"
lib/survey.mjs#surveyPlan: has "x.changing - y.changing"
lib/survey.mjs#constantFacts: has "evalFact(f, projectRoot).ok"
```

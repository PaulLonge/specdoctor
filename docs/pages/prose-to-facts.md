---
id: prose-to-facts
title: Turn reading into facts
status: built
summary: When a number or name stated in a page's prose (not a fact) changed, the note suggests a fact line so check catches it next time.
area: core
links: [decision-owed-that-means-something@6ccd55df, owed-relevance@1eb5e702, facts@de9cea12]
code: [lib/relevance.mjs#suggestFacts@0a47a344, lib/relevance.mjs#snippetOf@8d324b03]
---
A re-read the agent had to do once should not be needed again. When a page is `likely` ([[owed-relevance]]) because a term its
prose states, and no fact of its covers, is on a changed line, the owed note ([[owed-notes]]) ends with up to 2 fact lines:

```
src/limiter.js: has "export const MAX_REQUESTS = 100"
```

The fact quotes the new code: the added line with the term, or, when the term was removed (`60` -> `100`), the added line in the
same place. A line over 60 characters is cut to a piece around the term. Each suggestion is a `has` fact on the entry
(`path` or `path#anchor`, see [[facts]]) and is offered only when it holds now; quotes and backslashes are escaped.

The agent fixes the prose, adds the fact, and next time `check` proves it with no reading at all.

```facts
lib/relevance.mjs#suggestFacts: has "max = 2"
lib/relevance.mjs#suggestFacts: has "evalFact(f, ctx.projectRoot, model).ok"
lib/relevance.mjs#snippetOf: has "if (s.length <= 60) return s || null;"
```

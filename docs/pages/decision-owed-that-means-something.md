---
id: decision-owed-that-means-something
title: "Decision: make owed pages rare, specific and cheap, and show which pages earn their keep (built at once, not in phases)"
status: live
summary: Fix the two weak points named in decision-use-before-posting together - stamps becoming a ritual and costing re-reads, and page sprawl - before the hooks go on in Paul's repos.
type: decision
links: [decision-use-before-posting@b26bd60f]
---
> "Can't we solve 4 and 6 if you think about it?" ... "And re read could be a waste of tokens?" ... "But yeah I think moonshot on
> these points instead of phase building it?" (Paul, 11 Dec 2026, in chat)

Points 4 and 6 are from Claude's view on [[decision-use-before-posting]]: stamps can turn into a ritual (an agent re-stamps without
reading), and too many pages cost upkeep. Paul added that a re-read can itself be wasted tokens.

The shared root causes, and the fix chosen:
- **False alarms make the ritual.** Owed should mean "this change touches what the page says": stamps ignore comments and
  formatting; an owed page says whether the change is likely to matter, and only likely or unknown pages stop the agent.
- **Whole-page re-reads waste tokens.** The agent gets the changed lines and only the page lines that mention them.
- **Reading should turn into facts**, which are checked with no reading at all.
- **Nothing shows which pages earn their keep.** Usage counts, prune and merge suggestions, and coverage ranked by how settled and
  depended-on code is; `status: sketch` for code still changing.

Built: [[code-stamps]], [[owed-relevance]], [[owed-notes]], [[prose-to-facts]], [[stamp-events]], [[sketch-status]],
[[usage-counters]], [[usage]], [[prune]], [[coverage-ranking]] (nothing is deleted or merged by the tool; prune and
merge are suggestions).

Also from the same exchange: specdoctor had never run its own hooks. They go on here first, on the new version.

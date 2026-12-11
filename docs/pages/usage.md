---
id: usage
title: "specdoc usage: which pages reach the agent"
status: planned
summary: A plain table of the usage counters per page and one honest line on stamps, e.g. "re-stamps that changed nothing 31 of 40".
area: commands
links: [usage-counters]
---
`specdoc usage` prints one row per page that claims code or has counts: delivered, last delivered, owed, stamps, unchanged,
auto. Then the summary: how long the counters have run, how many sessions, and **re-stamps that changed nothing: N of M**, where
M counts only stamps that recorded whether the page changed. `--json` gives the counters and the summary.

**Reading it: is stamping a ritual?** A page is owed after its code changes; the agent re-reads it and stamps. If the page never
changes in those re-stamps, either the pages are written well above the code's churn (good), or the stamp is being typed
without reading (a ritual). Many unchanged re-stamps on pages whose code really changed lean to the second; compare with
`specdoc stale --since` on a few of them. Facts and boundaries cannot become rituals: they are proved, not asserted.

`overview` adds one line when the ratio is high (see [[overview]]).

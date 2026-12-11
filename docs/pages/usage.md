---
id: usage
title: "specdoc usage: which pages reach the agent"
status: built
summary: A plain table of the usage counters per page and one honest line on stamps, e.g. "re-stamps that changed nothing 31 of 40".
area: model
links: [usage-counters@a888231e]
code: [lib/usage.mjs#usageText@0a05d4e3, lib/usage.mjs#usageRows@833d5630, lib/usage.mjs#usageSummary@ac03f010, lib/usage.mjs#stampLine@165267b8, lib/usage.mjs#usageLine@e0e6dc34]
---
`specdoc usage` prints one row per page that claims code or has counts: delivered, last delivered, owed, stamps, unchanged,
auto. Then the summary: how long the counters have run, how many sessions are remembered, and **re-stamps that changed nothing:
N of M**, where M counts only stamps that recorded whether the page changed (the rest are named as not recorded). `--json` gives
the rows, the pairs and the summary. With no counters yet it says how they fill (hooks on, stamps).

**Reading it: is stamping a ritual?** A page is owed after its code changes; the agent re-reads it and stamps. If the page never
changes in those re-stamps, either the pages are written well above the code's churn (good), or the stamp is being typed
without reading (a ritual). Many unchanged re-stamps on pages whose code really changed lean to the second; compare with
`specdoc stale --since` on a few of them. Facts and boundaries cannot become rituals: they are proved, not asserted.

`overview` adds one `Usage:` line ([[overview]]) when at least 10 stamps recorded it and 60% or more changed nothing, or when
[[prune]] finds idle pages.

```facts
lib/usage.mjs: RITUAL_MIN = 10
lib/usage.mjs: RITUAL_SHARE = 0.6
lib/usage.mjs#stampLine: has "re-stamps that changed nothing: "
lib/usage.mjs#usageText: has "['page', 'delivered', 'last', 'owed', 'stamps', 'unchanged', 'auto']"
lib/cli.mjs#runV6: has "if (command === 'usage')"
```

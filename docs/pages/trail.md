---
id: trail
title: The trail: where the agent is
status: built
summary: One JSON line per agent step in .specdoctor/trail.jsonl, written by the hooks and stamp, tailed by serve and shown on the map.
area: live
links: [hooks@6308a1fb]
code: [lib/trail.mjs@a6a0a51c]
---
Each line is `{ t, session, kind, file?, pages? }`, kind one of start, read, edit, create, owed, stamp, comment, stop; a stamp
line is one per page and adds `pageChanged` and `auto` ([[stamp-events]]). Appending
never throws and costs one write; once the file passes 64 KB it is checked, and over 2000 lines it keeps the last 1000.
`serve` tails the file (a watch plus a 1 s poll) and sends each new line as a `trail` event; the map glows the page last touched,
pulses each read, edit and stamp, and lists the latest steps under **Where the agent is**.

Every event that names pages also feeds the [[usage-counters]], which are never trimmed.

```facts
lib/trail.mjs: TRAIL_MAX = 2000
lib/trail.mjs: TRAIL_KEEP = 1000
lib/trail.mjs: CHECK_SIZE = 64 * 1024
lib/serve.mjs: POLL_MS = 1000
lib/trail.mjs#trailAppend: has "if (line.pages?.length) countUsage(projectRoot, line);"
```

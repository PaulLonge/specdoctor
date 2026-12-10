---
id: decision-build-all-seven
title: Decision: build all seven parts of v6
status: live
summary: On 10 Dec 2026 Paul asked for all seven v6 parts, the map included: overview, architecture, hooks, born with the code, survey, decisions, map.
type: decision
about: [overview@3d4d12b3, boundaries@2585efd6, hooks@720dce83, survey-and-suggest@06e97ba5, decisions-from-chat@74308a02, map-file@8a5c3275]
---
> "Id build all 5 and 6 and 7" (Paul, 10 Dec 2026, `docs/PLAN-v6.md`)

> "I actually really love 7. And that's kinda the advert for the whole thing." (Paul, 10 Dec 2026, on the map)

All seven are built: [[overview]], [[boundaries]], [[hooks]] (parts 3 and 4), [[survey-and-suggest]], [[decisions-from-chat]],
[[map-file]]. The plan's part 3 named a PreToolUse hook too; only PostToolUse is used.

```facts
lib/hooks.mjs: code-lacks "PreToolUse"
```

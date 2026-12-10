---
id: decision-local-only
title: Decision: serve binds localhost only
status: live
summary: specdoc serve listens on 127.0.0.1 and writes only through the page format; reaching it from a phone is not built (a security call).
type: decision
about: [serve@a4e0126d, plan-by-long-press@2c0efd03]
---
`docs/PLAN-v7.md` (agreed with Paul, 10 Dec 2026): "Opens in the browser; bind to localhost only" and "`serve` writes only
through the CLI and only on localhost". Built as [[serve]]: 127.0.0.1, Host and Origin checks, 64 KB bodies.

Open: using it from the phone needs a tunnel or a LAN opt-in flag, which is a security decision for Paul (`.claude/STATE.md` Next).
The "only through the CLI" half is not quite what is built: see [[plan-by-long-press]].

```facts
lib/serve.mjs#startServer: has "'only localhost is served'"
lib/serve.mjs#startServer: has "'cross-origin request refused'"
lib/serve.mjs#startServer: lacks "0.0.0.0"
```

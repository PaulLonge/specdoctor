---
id: limiter
title: Limiter: how many requests a client gets
status: built
summary: A fixed window; each client may make MAX_REQUESTS requests per WINDOW_MS, then gets a 429.
area: limiter
code: [src/limiter.js@ab69905c]
---
A client's counter lives in the [[store]]. When the window has passed the counter resets. The numbers below are the ones
the code must keep; `check` proves them on every run.

```facts
src/limiter.js: MAX_REQUESTS = 100
src/limiter.js: WINDOW_MS = 60_000
```

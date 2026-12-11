---
id: serve
title: specdoc serve: the map, live, on this computer
status: built
summary: A Node http server on 127.0.0.1:4317 (next free port up to +10) serving the map, rebuilding on change, pushing server-sent events.
area: live
code: [lib/serve.mjs#startServer@b8cc4c99]
---
It watches the project and the pages (not dot-folders, `node_modules`, coverage ignores or `mapIgnore`), rebuilds 400 ms after
the last change, and tells browsers over `GET /events`: `reload`, `trail` and `comments`, with a heartbeat every 25 s. The page
keeps your place and waits while you type. `.specdoctor/serve.json` holds `{ port, pid }` while it runs.

Safety: it binds 127.0.0.1 only, refuses any other `Host`, refuses a POST from another `Origin`, and caps bodies at 64 KB (see
[[decision-local-only]]). Writes: [[comments-inbox]], [[plan-by-long-press]], **Ask now**.

```facts
lib/serve.mjs#startServer: has "port = 4317"
lib/serve.mjs#startServer: has "server.listen(port + i, '127.0.0.1'"
lib/serve.mjs#startServer: has "port === 0 ? 1 : 11"
lib/serve.mjs#startServer: has "debounceMs = 400"
lib/serve.mjs: BODY_MAX = 64 * 1024
lib/serve.mjs: HEARTBEAT_MS = 25000
lib/serve.mjs: has "const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);"
```

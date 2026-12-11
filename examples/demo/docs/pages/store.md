---
id: store
title: Store: per-client counters
status: built
summary: An in-memory map from client to a bucket of start time and count; nothing is persisted.
area: store
code: [src/store.js@00b2db14]
---
`hit` adds one to a client's bucket and returns it; `reset` starts a fresh bucket. Counters are lost on restart on purpose:
a restart is a free window, which is fine for this service.

```facts
src/store.js: has "new Map()"
src/store.js: lacks "writeFile"
```

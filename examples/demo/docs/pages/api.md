---
id: api
title: API: the request entry point
status: built
summary: handle() turns a request into a status and body; it answers 429 when the limiter says no.
area: api
code: [src/api.js@1f0f0e6f]
---
Only the [[limiter]] decides who is let through; the API does not touch the store.

```facts
src/api.js: has "429"
```

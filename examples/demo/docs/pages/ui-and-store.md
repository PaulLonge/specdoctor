---
id: ui-and-store
title: The UI never touches the counters
status: built
summary: The web page shows the banner but must not read or change the store; counters move only through the limiter.
area: ui
code: [src/ui@90c6004c]
---
The banner would be wrong if it counted a hit itself, so the UI stays out of the [[store]].

```facts
area ui never uses store
```

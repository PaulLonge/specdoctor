---
id: stamp-events
title: Stamp events say whether the page changed
status: built
summary: Each stamp writes one trail event per page with pageChanged (body changed since its previous stamp) and auto when the hooks stamped it.
area: core
links: [decision-owed-that-means-something@6ccd55df, trail@a9cbfaa1]
code: [specdoc.mjs#stampEvents@698f49cb]
---
A re-read that never changes a page may be a ritual. To count them, `stamp` (and the Stop hook's automatic stamps,
[[owed-notes]]) append one [[trail]] event per page:

`{ kind: 'stamp', pages: [id], pageChanged, auto? }`

- `pageChanged`: the page's body differs from its body at its previous stamp. A short hash per page is kept in
  `.specdoctor/page-bodies.json` (local, gitignored). A page stamped for the first time compares against its body at git `HEAD`;
  a page not in git counts as changed. The header is not compared (stamping rewrites it).
- `auto: true`: the hooks stamped it; absent when an agent or a person ran `stamp`.

The events go through the trail's own append; `stamp --upgrade` (a format change, not a reading) writes none.

```facts
specdoc.mjs#stampEvents: has "kind: 'stamp', pages: [p.id], pageChanged: prev !== now, ...(auto ? { auto: true } : {})"
specdoc.mjs#stampEvents: has "'page-bodies.json'"
specdoc.mjs#main: has "if (!opts.upgrade) stampEvents(projectRoot, ids.map((id) => byId.get(id)));"
```

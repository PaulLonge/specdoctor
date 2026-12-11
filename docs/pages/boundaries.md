---
id: boundaries
title: Boundary facts
status: built
summary: The intended shape as facts (area a never uses b, uses only, uses nothing, only via), proved by check from the import graph.
area: model
code: [lib/project.mjs#parseBoundary@c1f63c59, lib/project.mjs#evalBoundary@1e588308, lib/project.mjs#areaEdges@d7a6c015]
---
Four forms: `area A uses B only via "spec"`, `area A never uses B`, `area A uses only B, C`, `area A uses nothing`. A break is a
failing fact naming each import that breaks it (`file:line imports "spec"`), and the map draws it as a dashed red arrow.
`only via "x"` allows `x` itself and anything under it written as `x/...`, `x::...` (Rust) or `x....` (JVM packages).

A boundary that holds holds over the imports that were read; what was not read is counted in [[unresolved-imports]].

This repo's own shape is on [[architecture]].

```facts
lib/project.mjs#parseBoundary: has "never\s+uses"
lib/project.mjs#evalBoundary: has "imports \"${first.spec}\""
```

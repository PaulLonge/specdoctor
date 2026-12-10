---
id: areas
title: Areas: the parts of a project
status: built
summary: An area is a part of the project: derived from folders, or named in specdoc.json; a file belongs to the longest matching entry.
area: model
code: [lib/project.mjs#deriveAreas@9b31823a, lib/project.mjs#loadAreas@992c00cb, lib/project.mjs#areaOf@c8e31351, lib/project.mjs#placeLabel@584aeeaf]
---
With no configuration each top-level folder holding code is an area; a container folder (`src`, `lib`, `packages`, `apps`, ...)
gives one area per subfolder; root code is `root`. Configured `areas` replace the derived ones and may carry a purpose and title.

An area's entry may be a single file, as this repo's own areas are (`core` is `specdoc.mjs`). `areaOf` already matched a file
exactly, but every listing printed entries as folders (`lib/serve.mjs/`). Found dogfooding and fixed 10 Dec 2026: entries that
are files print as files in `areas`, `survey`, the overview and the map.

```facts
lib/project.mjs: has "const CONTAINERS = new Set(['src', 'lib', 'packages', 'apps', 'app', 'modules', 'services', 'libs', 'crates']);"
lib/project.mjs#areaOf: has "file === f ||"
lib/project.mjs#placeLabel: has "files.includes(f) ? f : `${f}/`"
```

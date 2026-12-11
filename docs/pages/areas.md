---
id: areas
title: Areas: the parts of a project
status: built
summary: An area is a part of the project: derived from folders, or named in specdoc.json; a file belongs to the longest matching entry.
area: model
code: [lib/project.mjs#deriveAreas@a540de93, lib/project.mjs#exemptFilter@53ad4f40, lib/project.mjs#sourceFiles@74516423, lib/project.mjs#loadAreas@992c00cb, lib/project.mjs#areaOf@c8e31351, lib/project.mjs#placeLabel@584aeeaf]
---
With no configuration each top-level folder holding code is an area; a container folder (`src`, `lib`, `packages`, `apps`, ...)
gives one area per subfolder; root code is `root`. Folders of files the map cannot read (`.strato`, `.bot`, `.proto`: any
extension that is not docs, data, config or media) are areas too, and their files count. Tests and a vendored copy of specdoctor
(a folder holding `specdoc.mjs` and `lib/project.mjs`) make no area and are not counted or owed a page. Configured `areas` replace the derived ones and may carry a purpose and title.

An area's entry may be a single file, as this repo's own areas are (`core` is `specdoc.mjs`). `areaOf` already matched a file
exactly, but every listing printed entries as folders (`lib/serve.mjs/`). Found dogfooding and fixed 10 Dec 2026: entries that
are files print as files in `areas`, `survey`, the overview and the map.

`areas` also prints, per area, the imports read (resolved / external / unresolved) and the files not parsed; `areas --unresolved` lists
them ([[unresolved-imports]]).

```facts
lib/project.mjs: has "const CONTAINERS = new Set(['src', 'lib', 'packages', 'apps', 'app', 'modules', 'services', 'libs', 'crates']);"
lib/project.mjs#areaOf: has "file === f ||"
lib/project.mjs#deriveAreas: has "sourceFiles(files).filter((f) => !exempt(f)"
lib/project.mjs: has "export const sourceFiles"
lib/project.mjs#exemptFilter: has "tools.some((d) => f.startsWith(d))"
lib/cli.mjs: has "if (opts.unresolved) {"
lib/project.mjs#placeLabel: has "files.includes(f) ? f : `${f}/`"
```

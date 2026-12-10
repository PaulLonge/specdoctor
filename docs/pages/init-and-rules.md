---
id: init-and-rules
title: init and the rules block
status: built
summary: init sets up the pages root, specdoc.json and INDEX.md, writes the rules block into CLAUDE.md, and keeps the tool LF.
area: core
code: [specdoc.mjs#init@3f3dc2e3, specdoc.mjs#toolCommand@1007cf40, specdoc.mjs#writeRules@4395a417, specdoc.mjs#RULES@a0200856, specdoc.mjs#gitignoreState@9d2919ed]
---
`init --rules CLAUDE.md` never overwrites: it creates `docs/pages/`, `specdoc.json` (coverage src guessed from `src/`, `lib/`,
`app/`) and `INDEX.md`, then writes the rules between `<!-- specdoc:rules -->` markers (appended, or replaced on a re-run, line
endings kept). The Tool line is the command from the project root; a non-default root adds `--root`. `check` warns when the block
differs from the current rules. A `.gitattributes` line keeps the tool's `.mjs` files LF unless one already does. In a git
project it also adds `.specdoctor/` to `.gitignore`: the map, trail, comments and `serve.json` are local state.

Dogfooded 10 Dec 2026: run from this repo's root, where the tool itself lives, it wrote `node specdoc.mjs` correctly and left
the existing `*.mjs text eol=lf` line alone. It guessed `src: ["lib"]` and missed the root `specdoc.mjs` (see [[coverage]]).
The first `stamp` then left an untracked `.specdoctor/` (stamp writes the trail), because nothing told git to ignore it; init now does.

```facts
specdoc.mjs: RULES_OPEN = '<!-- specdoc:rules -->'
specdoc.mjs#toolCommand: has "return `node ${rel(fileURLToPath(import.meta.url))}"
specdoc.mjs#init: has "['src', 'lib', 'app']"
CLAUDE.md: has "Tool: `node specdoc.mjs` (below: `specdoc`)."
specdoc.mjs#gitignoreState: has "'.specdoctor/' + eol"
.gitignore: has ".specdoctor/"
```

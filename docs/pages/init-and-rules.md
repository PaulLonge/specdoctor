---
id: init-and-rules
title: init and the rules block
status: built
summary: init sets up the pages root, specdoc.json and INDEX.md, writes the rules block into CLAUDE.md, and keeps the tool LF.
area: core
code: [specdoc.mjs#init@627dd415, specdoc.mjs#guessCoverage@456a7d8b, specdoc.mjs#toolCommand@83e22e88, specdoc.mjs#writeRules@b1371984, specdoc.mjs#RULES@a0200856, specdoc.mjs#gitignoreState@9d2919ed]
---
`init --rules CLAUDE.md` (other agents: [[agents-setup]]) never overwrites: it creates `docs/pages/`, `specdoc.json` (coverage src guessed from where the code is:
the top-level folders and root files holding code, minus docs, examples, tests, root config and a vendored specdoc; `src`, `lib`,
`app` when there is no code yet; test globs go in `ignore`) and `INDEX.md`, then writes the rules between `<!-- specdoc:rules -->` markers (appended, or replaced on a re-run, line
endings kept). The Tool line is the command from the project root: `node <path>/specdoc.mjs` when vendored, `npx specdoc` when installed from npm into the project, `npx -y specdoctor` when run from the npx cache; a non-default root adds `--root`. `check` warns when the block
differs from the current rules. A `.gitattributes` line keeps the tool's `.mjs` files LF unless one already does. In a git
project it also adds `.specdoctor/` to `.gitignore`: the map, trail, comments and `serve.json` are local state. A rules file that
git ignores gets a `WARN` line: the block would never be committed.

Dogfooded 10 Dec 2026: run from this repo's root, where the tool itself lives, it wrote `node specdoc.mjs` correctly and left
the existing `*.mjs text eol=lf` line alone. It guessed `src: ["lib"]` and missed the root `specdoc.mjs` (see [[coverage]]).
The first `stamp` then left an untracked `.specdoctor/` (stamp writes the trail), because nothing told git to ignore it; init now does.

```facts
specdoc.mjs: RULES_OPEN = '<!-- specdoc:rules -->'
specdoc.mjs#toolCommand: has "isOutside(projectRoot, file) ? 'npx -y specdoctor' : 'npx specdoc'"
specdoc.mjs#guessCoverage: has "['src', 'lib', 'app']"
specdoc.mjs#init: has "is gitignored: the rules block will not be committed"
CLAUDE.md: has "Tool: `node specdoc.mjs` (below: `specdoc`)."
specdoc.mjs#gitignoreState: has "'.specdoctor/' + eol"
.gitignore: has ".specdoctor/"
```

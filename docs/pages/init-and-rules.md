---
id: init-and-rules
title: init and the rules block
status: built
summary: init sets up the pages root, specdoc.json and INDEX.md, writes the rules block into CLAUDE.md, and keeps the tool LF.
area: core
code: [specdoc.mjs#init@8927a909, specdoc.mjs#guessCoverage@dc86b65c, specdoc.mjs#toolCommand@0f080ab0, specdoc.mjs#writeRules@132d5c92, specdoc.mjs#RULES@995786d3, specdoc.mjs#gitignoreState@9e5583cd, specdoc.mjs#installKind@07235ed0]
---
`init --rules CLAUDE.md` (other agents: [[agents-setup]]) never overwrites: it creates `docs/pages/`, `specdoc.json` (coverage src guessed from where the code is:
the top-level folders and root files holding code, minus docs, examples, tests, root config and a vendored specdoc; `src`, `lib`,
`app` when there is no code yet; test globs go in `ignore`) and `INDEX.md`, then writes the rules between `<!-- specdoc:rules -->` markers (appended, or replaced on a re-run, line
endings kept). The Tool line is the command from the project root: `node <path>/specdoc.mjs` when vendored, `npx specdoc` when installed from npm into the project, `npx -y specdoctor` when run from the npx cache, `specdoc` when installed globally (`npm install -g specdoctor`: one copy for every project, updated once; the hooks then run `specdoc` from the PATH); a non-default root adds `--root`. `check` warns when the block
differs from the current rules. The block is loaded into every session, so it stays short (8 rules since 1.3.1, was 11): what the hooks say at the moment it matters is not repeated there. A `.gitattributes` line keeps the tool's `.mjs` files LF unless one already does. In a git
project it also adds `.specdoctor/` to `.gitignore`: the map, trail, comments and `serve.json` are local state. A rules file that
git ignores gets a `WARN` line: the block would never be committed.

Dogfooded 10 Dec 2026: run from this repo's root, where the tool itself lives, it wrote `node specdoc.mjs` correctly and left
the existing `*.mjs text eol=lf` line alone. It guessed `src: ["lib"]` and missed the root `specdoc.mjs` (see [[coverage]]).
The first `stamp` then left an untracked `.specdoctor/` (stamp writes the trail), because nothing told git to ignore it; init now does.

```facts
specdoc.mjs: RULES_OPEN = '<!-- specdoc:rules -->'
specdoc.mjs#toolCommand: has "npx: 'npx -y specdoctor', global: 'specdoc' }[kind]"
specdoc.mjs#installKind: has "return isOutside(projectRoot, file) ? 'global' : 'project';"
lib/cli.mjs#hookCommand: has "=== 'global') return `specdoc --root"
specdoc.mjs#guessCoverage: has "['src', 'lib', 'app']"
specdoc.mjs#init: has "is gitignored: the rules block will not be committed"
CLAUDE.md: has "Tool: `node specdoc.mjs` (below: `specdoc`)."
specdoc.mjs#gitignoreState: has "'.specdoctor/' + eol"
.gitignore: has ".specdoctor/"
```

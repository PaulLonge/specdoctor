---
id: cli-entry
title: The command line
status: built
summary: node specdoc.mjs <command>: v1-v5 commands in specdoc.mjs, v6/v7 commands handed to lib/cli.mjs; usage errors exit 2.
area: core
code: [specdoc.mjs#main@0e0d0c14, specdoc.mjs#parseArgs@f39e52ce, specdoc.mjs#findProjectRoot@eb86578b]
---
`main` parses the arguments, finds the pages root (`--root`, default `docs/pages`) and the project root (the nearest folder
above it with `.git`, else `package.json`; `--project` overrides), then runs the command. The v6 and v7 commands are listed in
`V6_COMMANDS` and run by [[v6-commands]]. A bad command or option, a missing pages root, a bad specdoc.json or an unknown id is
a usage error (exit 2) with the usage text; an error that is its own help (an unknown area names the close ones) leaves the usage text out. `--sarif` is the one option whose value is optional (a file name after the command, else `specdoctor.sarif`). `--unresolved` (for `areas`) and `--verbose` (for `check`) are plain flags: [[unresolved-imports]]. `--days N` sets the window of `prune` ([[prune]]). A closed pipe (`specdoc overview | head`) exits 0 quietly, not with an unhandled EPIPE. The entry check resolves the link it was started through (an npx bin is one), so it runs from `node_modules/.bin` too.

```facts
specdoc.mjs: has "if (e.code === 'EPIPE') process.exit(0)"
specdoc.mjs#main: has "e.quiet ? '' :"
specdoc.mjs: has "usage: node specdoc.mjs <command> [--root <pages dir>] [--project <dir>] [options]"
specdoc.mjs: has "import { runV6, V6_COMMANDS, installHooks, installMcp } from './lib/cli.mjs';"
```

# Contributing

Thanks for looking. specdoctor is small and plain on purpose; this page says how to keep it that way.

## Run it

Node 22+. There is nothing to install.

```
node --test *.test.mjs      # the tests (they also run `check` on specdoctor's own pages)
node specdoc.mjs check      # the same check by itself; errors exit 1
```

## Rules

- **Page before code.** specdoctor documents itself in `docs/pages/`, and its rules are in the "Design pages" section of
  [CLAUDE.md](CLAUDE.md). Before you build something, find its page (`node specdoc.mjs list`, or `docs/pages/INDEX.md`); if there
  is none, write one with `status: planned` first. When it is built: set the status, claim the code
  (`node specdoc.mjs claim <id> <path>`), put the numbers it states in a `facts` block, then `stamp` and `index`.
- **Zero dependencies.** Node built-ins only, no `package.json` dependencies, no build step. A pull request that adds a dependency
  will be asked to do without it.
- **Keep `check` clean.** A pull request must leave `node specdoc.mjs check` at 0 errors and 0 warnings. A failing fact is a real
  disagreement between a page and the code: fix one of them and say which, and why. Never delete a fact to make it pass.
- **Line endings.** `*.mjs`, `*.js` and `*.css` are LF (see `.gitattributes`). On Windows, set your editor to keep LF, or hashes
  taken on one machine will not match on another.
- **Readable over ornate.** Plain output and plain UI. No new themes or decoration.

## Filing an issue

The most useful issue has:

1. What you ran, and what you expected.
2. The output of `node specdoc.mjs check --json` (trim it if it is huge, but keep the failing entries).
3. Your Node version (`node --version`) and OS.
4. If it is about a language or import graph: a small file that shows it.

Questions and ideas are welcome as issues too. [ROADMAP.md](ROADMAP.md) says what is planned and what is not.

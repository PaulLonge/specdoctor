---
id: demo
title: The demo: three problems in one minute
status: built
summary: examples/demo is a tiny rate limiter with design pages, broken on purpose in three ways; its README walks the fixes and a test replays them.
area: core
code: [demo.test.mjs@cfca97bb, examples/demo/README.md@882be29e]
---
A newcomer runs `node ../../specdoc.mjs check --project .` in `examples/demo` and sees a stale stamp (`store`, edited after it
was stamped), a failing fact (`limiter` says `MAX_REQUESTS = 100`, the code says 60) and a broken boundary (`area ui never uses
store`, but `banner.js` imports the store). `README.md` there shows the real output, which side to change for each and why, and
the clean run after. `--project .` is needed because the demo sits inside this repo's git root.

`demo.test.mjs` copies the folder to a temp dir, asserts exactly those three findings, applies the README's fixes (re-stamp
`store`, change the page's number to 60, drop the store import from the banner and re-stamp `ui-and-store`) and asserts check
is clean. It also asserts the folder itself still fails, so nobody "fixes" the demo in place; the facts below say the same.

This repo's own `check` and `coverage` do not see the demo: its pages are outside `docs/pages`, and coverage `src` in
`docs/pages/specdoc.json` names only `specdoc.mjs` and `lib`.

```facts
examples/demo/src/limiter.js: MAX_REQUESTS = 60
examples/demo/docs/pages/limiter.md: has "MAX_REQUESTS = 100"
examples/demo/src/ui/banner.js: has "../store.js"
examples/demo/README.md: has "4 pages, 2 errors, 1 warnings"
demo.test.mjs: has "exactly three problems"
docs/pages/specdoc.json: lacks "examples"
```

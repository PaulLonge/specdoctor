# specdoctor demo: three problems, one minute

A tiny rate limiter (`src/`) and four short design pages (`docs/pages/`). The pages say what the code is meant to do; `check`
proves it. This copy is broken on purpose, in the three ways design pages usually rot.

From this folder (Node 22+, nothing to install):

```
node ../../specdoc.mjs check --project .
```

(`--project .` tells specdoctor this folder is the project, since the demo sits inside the specdoctor repo.) You get:

```
ERROR limiter.md: fact fails: src/limiter.js: MAX_REQUESTS = 100 (file says 60)
ERROR ui-and-store.md: fact fails: area ui never uses store (1 import breaks it: src/ui/banner.js:2 imports "../store.js")
WARN store.md: src/store.js changed since stamped
1 pages changed since stamped (specdoc stale)
4 pages, 2 errors, 1 warnings
```

## What each one means, and the fix

**1. Changed since stamped** (`store.md`). The page was read and stamped, then someone added `forget()` to `src/store.js`. A
stamp does not say the page is wrong, it says "go and look". Read `docs/pages/store.md` against the change: it says the store is
in-memory and never writes to disk, and that is still true. So the page is fine; record that you looked:

```
node ../../specdoc.mjs stamp store --project .
```

**2. A fact fails** (`limiter.md`). The page says `MAX_REQUESTS = 100`, the code says 60. One of them is wrong, and `check`
cannot know which; you decide. Here 60 is what actually runs, so the page is stale. Change the
fact in `docs/pages/limiter.md` to `src/limiter.js: MAX_REQUESTS = 60`. Never delete a fact to make `check` pass.

**3. A boundary breaks** (`ui-and-store.md`). The page promises `area ui never uses store`, and `src/ui/banner.js` imports the
store on line 2 and counts a hit itself, so merely showing the banner would use up a request. Here the promise is the right
side, so fix the code: make `bannerText` take the count from its caller instead of importing the store:

```js
export function bannerText(used) {
  return used > 50 ? `Careful: ${used} requests used this minute.` : '';
}
```

That edit changes a file the page claims, so the page is now "changed since stamped" too. You just re-read it, so stamp it:

```
node ../../specdoc.mjs stamp ui-and-store --project .
```

(If the dependency were truly wanted, you would change the fact instead, and say why.)

## Run it again

```
node ../../specdoc.mjs check --project .
```

```
4 pages, 0 errors, 0 warnings
```

That is the whole loop: pages claim code and state facts, `check` finds where they have drifted apart, and you decide
which side moves. `node ../../specdoc.mjs coverage --project .` lists code no page describes, and
`node ../../specdoc.mjs map --project .` draws the project.

To try it again, restore the folder with `git checkout -- .` (or copy it afresh). `demo.test.mjs` at the repo root does exactly
these three fixes on a temporary copy and asserts the result, so this README cannot drift.

# specdoctor

specdoctor (`specdoc.mjs` plus `lib/`) keeps a folder of small design pages honest: each page has a status, claims the code it
describes, and carries a facts block that `check` proves against the code; it also draws a map of the project, serves it live, and
carries comments between the human and the agent. Node 22+ built-ins only: no npm dependencies, no build step. Run the tests with
`node --test *.test.mjs`. Work-state lives in `.claude/STATE.md` (gitignored, this repo is public: write lasting things in pages or `docs/todo/`); the design of specdoctor itself lives in its own pages (below).

<!-- specdoc:rules -->
## Design pages (specdoc)
Tool: `node specdoc.mjs` (below: `specdoc`).
Design lives in `docs/pages/`, one small page per thing; `INDEX.md` there is generated. These rules bind every session and agent.
1. **Page before code.** Find its page (INDEX.md or `specdoc list --json`) before building; none: write one, `status: planned` (`sketch` for an experiment).
2. **A decision the human makes gets a page the same session** (`type: decision`, quoted, dated), never only chat, a commit or STATE.md.
3. **Built means proved.** Set the status, `specdoc claim <id> <path>` (in a big shared file `path#symbol`, not the whole file), put its numbers in a ```facts block, `stamp`, `index`. Never say "built" or "live" from memory.
4. **A failing fact is a real disagreement:** fix the code or the page, never delete the fact. A changed page is re-read, then stamped.
5. **Replacing something:** the new page lists it in `replaces:`; the old one becomes `superseded` until its code is gone.
6. **Keep pages under ~300 words;** point at code instead of copying it. To hand work to someone: `specdoc pack <ids>`.
7. **Open work is to-do lists,** `docs/todo/YYYY-MM-DD-what.md`, tick boxes, the human's items starting with their name. STATE.md only points at them.
   `specdoc todo` counts; a finished list is deleted.
8. `specdoc check` runs with the tests. Lost? `specdoc overview`.
<!-- /specdoc:rules -->

# specdoctor v7: the map as the shared cockpit

Agreed with Paul, 10 Dec 2026. v6 made the map; v7 makes it the place where Paul and the agent meet: you see what it is doing,
it sees what you meant, both look at the same picture.

**Look:** simple and readable (the plain v6 boxes and cards, system fonts). The contour/survey redesign (837e2a1) is dropped.
Effort goes into what it does, not decoration.

## Parts

1. **Continuous zoom.** One canvas, pinch or wheel to zoom, drag to pan, double-tap to fit. Zoomed out: areas as boxes with
   arrows. In: a box opens into its pages (status). Further: a page opens into its files and facts (✓ ✗). Further: a file's
   symbols, with the page's sentence beside each. Search flies to the result. Level of detail by zoom, so it stays readable.
2. **Blast radius.** Tap a file or page: everything that depends on it lights up (importers, transitively, and the pages that
   describe them), with a count. "What breaks if I change X", before telling an agent to change it.
3. **Two places, one map.**
   - **Phone:** the static `map.html`, also publishable as a private claude.ai artifact (comments built in; installable as a
     Windows/Mac app from Claude).
   - **PC:** `specdoc serve`: a local server (Node built-ins) that serves the same map live: it rebuilds when pages or code
     change and pushes updates (server-sent events). Opens in the browser; bind to localhost only.
4. **Live trail.** With `serve` running, the hooks also post events (read, edit, create, owed, stamped). The map shows where the
   agent is, pages turning owed and then confirmed, new files waiting to be claimed.
5. **Comment and talk to Claude.** On any area, page or file: a comment box.
   - Comments are files in `.specdoctor/inbox/` (who, when, target, text). The PostToolUse hook delivers new ones to the
     running session as context ("Paul on page road-floors: ..."); the Stop hook makes sure none is left unanswered.
     Answers go back into the thread, shown on the map.
   - With no session running: "Ask" answers from the pages (llm "api" route, with the pack of that page as context), or
     queues the question for the next session.
   - In the artifact: claude.ai artifact comments, read by the agent with the artifacts tools.
   - A comment can become a decision page (verbatim, like decisions from chat).
6. **Plan by touch.** Long-press in an area: a planned page. Drag page to page: "needs". Lasso a region: copy its brief. In
   `serve` these write pages (through the CLI, so checks run); in the static map they produce a brief to paste.
7. **Time slider.** Scrub git history: areas grow, pages go planned to built, the commit where a boundary broke. Built from
   `git log` snapshots of the pages and the import graph, sampled (weekly) for speed.
8. **3D layers (one job).** Tilt the diagram into floors by dependency level; an arrow pointing up a floor is a smell you can
   see. CSS 3D transforms, drag to rotate, tap a box to open it.
9. **This session / this PR.** Only what was touched: areas, pages, facts, intent against code, side by side.

## Build order

1. Restore the simple look; continuous zoom with search; blast radius. (Static file.)
2. `serve`: live rebuild, SSE, the hook events, the live trail.
3. Comments and talk to Claude: inbox, hook delivery, answers; artifact publish path.
4. Plan by touch; 3D layers; time slider; session/PR view.

## Limits to be honest about

- Function level shows names and constants, not call paths (no call graph).
- Talking to a running session is asynchronous: it arrives at the agent's next tool call or stop, not instantly.
- `serve` writes only through the CLI and only on localhost.

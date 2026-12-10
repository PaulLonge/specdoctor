# Research: SeeCode's interactive viewer (code level)

Source: SeeCode, MIT, Aryanutkarsh (https://github.com/Aryanutkarsh/SeeCode; shallow clone, read only, nothing run). Paths are under `skills/seecode/scripts/lib/`; `V` = `viewer/viewer.client.js` (1,120 lines, the whole interactive layer), `C` = `viewer/viewer.css.mjs`. Earlier docs-level notes: `RESEARCH-map-skills.md`.

## What it is
An agent skill that turns a ~9-node JSON spec into one self-contained HTML file with an inline SVG; one vanilla-JS file (V) adds all interaction. The graph is hand-authored by the agent, not scanned: the scanner only feeds the agent a digest. At load the viewer reads three things from the DOM: `nodeEls` (V:98), `edges` with their path `d` (V:99-107) and a `meta` JSON blob (V:19). No framework and no browser-side layout; layout and routing happen at build time (`render/graph/*`).

## Techniques

**Hover/tap trace (V:330-368, C:46,65-71).** `trace(id)` takes the node's one-hop relations, sets `.is-dim` on the SVG (anything not `.is-lit` drops to `filter:opacity(.14)`, C:46) and adds a "comet" per edge: a duplicate `<path>` with `pathLength=1`, `stroke-dasharray:.1 .9`, animating `stroke-dashoffset` 0 to -1 (C:65,71). Direction colour: out/loop accent, in the link colour (C:66-67). Hover has a 90 ms intent delay (0 under reduced motion) and is skipped for touch (V:348); focus/blur also trace, so keyboard works. Multi-hop depth fades by `data-depth` 2/3/4 = opacity .82/.68/.56 (C:62, V:451). Static fallback is a flat 50% line (C:70). *For specdoctor:* take the depth-fade tiers for transitive trace and the hover-intent delay.

**Click-to-focus camera + panel (V:232-270, 370-459).** The camera is one CSS transform on the SVG (V:242) with a 480 ms transition class toggled for smooth moves (V:237-240). `frame(ids)` unions `getBBox()` of nodes and edges, maps to stage pixels and fits them into the stage minus the docked panel (V:263-267); zoom clamped 0.7 to 1.9. The "passport" panel shows kind chips, in/out counts, upstream/downstream reach buttons, and one row per relation labelled OUT/IN/LOOP (V:394-424). Hovering a row previews that edge (V:434-438); clicking re-focuses on the neighbour. *For specdoctor:* add panel-aware framing and relation-row hover preview; both are cheap.

**Route player (V:130-169, 461-549).** `route(a,b)` is a BFS over edges, directed first, undirected as fallback, and records `directed` so the panel says "ignoring direction" (V:144-168). The journey keeps `index` and paints stops `is-past/is-current/is-future` at fixed opacities (.6/.32, C:60-61). Play is a plain `setTimeout` chain, `DWELL=1100` ms (V:462, 522-536). Each step frames only stops j-1..j+1 (V:518) and fires a comet plus a glyph riding `offset-path` (V:207-230). Entry: shift-click a second node while focused (V:361), or a Path button arming a two-click picker (V:551-571). Reduced motion turns Play into manual next (V:525). *For specdoctor:* a first-class "trace A to B" with undirected fallback, step list, prev/next/play, about 80 lines.

**Lenses (V:574-604).** A lens is just `light(nodeSet, edgeSet)` for one node kind or edge kind, from a menu or legend click; choosing it again clears (V:578). Weak: kind only. *For specdoctor:* same primitive, but filter by status, stale, owed or changed-since.

**Minimap (V:271-308).** `cloneNode(true)` of the whole SVG into a 168 px box, ids and overlays stripped; a rectangle is positioned from `tx,ty,z`; click recentres at zoom of at least 1.6. Off by default. Expensive (full DOM duplicate); at our scale draw rects from the model.

**Search (V:610-629).** Substring over id plus aria-label, matches get `.is-hit`, Enter focuses the first. No ranking, no list. Worth copying: the live-region status ("3 matches, Enter to focus").

**Deep links (V:1093-1117).** `#focus=<id>` and `#route=a,b`, applied on load and `hashchange`, written with `history.replaceState` so no history spam (V:392,483); panel has Copy link (V:427). *For specdoctor:* adopt, adding zoom level and lens.

**Keyboard (V:356-366, 632-649).** Nodes are `tabindex=0 role=group aria-label`; Enter/Space click. Esc unwinds modes in priority order: picker, journey, lens, fullscreen, focus (V:634-640). Left/Right step the journey, Space plays, F fullscreen; inputs skipped. Gap: no arrow-to-neighbour. A `say()` aria-live status line narrates every state (V:16). *For specdoctor:* copy the unwind order and status line; arrow keys moving focus to adjacent nodes would beat it.

**Label placement and collision (build time, never in the browser).** `W_EXPLODED_LABELS` (`render/structure/exploded.mjs:95-101`): per level, sort label anchors by y; if neighbours are under `LABEL_GAP`, emit a coded warning with a `fix` sentence. Before that, a loop grows the level gap by 4 (max 200 guards) until labels on different levels clear LABEL_GAP and no solid covers another beyond OVERLAP (:82-94). Labels sit in one column right of the drawing, joined to a dot by a horizontal leader line, painted last so nothing covers them (:161-171). More checks in `render/graph/verify.mjs`: `W_ROUTE_DIAGONAL`, `W_ROUTE_STACKED` (collinear overlap over 4 px, merging trunks into a shared target excepted, :57-79), `W_ROUTE_PORTS` (ports on a side at least 12 px apart, :93-120), `W_ROUTE_CORNER` (:81-91), `W_ROUTE_BORDER` (line riding a box edge, :122-137); `W_GROUP_OVERLAP` (`graph.mjs:265`). Runtime: `fitLabels` squeezes text with `textLength` after fonts load (V:1103-1115). *For specdoctor:* the strongest reusable idea. Add a post-layout lint returning `{code, at, msg, fix}`, run in tests, and reuse the grow-the-gap loop for gutter labels.

**Budget and overview/detail (`graph.mjs:16-17,174-181`; SKILL.md:44).** Named budgets (nodes/edges): strict 7/9, balanced 9/12, wide 16/20, faithful 24/36, per-type defaults. Over budget gives `W_BUDGET`: "split into overview + detail". No automatic split; the agent writes two specs. Exploded views cap at 6 parts. *For specdoctor:* our zoom levels already split automatically; adopt ~9/12 as the readable cap per visible level and warn when exceeded.

**Reduced motion (V:46-63, C:33,78).** Read once via `matchMedia`: comets become flat lines, glyphs hidden, camera transition off, hover delay 0, Live/Replay hidden, Play manual. A separate user "Still" switch (`sc-still-ui`, stored) and `?motion=still` exist. *For specdoctor:* give live mode the same Still switch.

**Theming (V:22-40, `tokens.mjs`).** All colour is CSS custom properties (`--sc-paper/ink/accent/link/rule`); light, dark and brand skins are token maps, so SVG markup never changes. `data-theme` on root; follows `prefers-color-scheme` until the user toggles, then persists in localStorage inside try/catch; `?theme=` overrides. Dark is neutral `#1a1a1a`, not black.

**Touch/pinch.** Weak. `touch-action:none` on the stage (C:14); one-pointer pan once zoomed with pointer capture (V:685-699); Ctrl/Meta+wheel zoom (V:676-683), which is how trackpad pinch arrives; +/- buttons. No two-pointer pinch, no inertia, no double-tap. Touch gets no hover trace, only tap-to-focus.

**Repo scanner (`scan/scan.mjs`, 200 lines).** A digest for the agent, not a renderer. Walks up to 6,000 files, skips `node_modules`, dot dirs, build dirs (:7-50); reads files under 200 KB. Groups code files by directory prefix at depth 2 (`moduleOf`, :59-65; `src/app/lib/...` get one extra level). Counts cross-module imports by regex: JS/TS relative paths with extension and index candidates, Python top-level names, Go via `go.mod` (:145-175). Emits the top 24 modules by file count with at most 8 `uses` each (:178-186), plus manifests, entrypoints, docker/compose/terraform/k8s/CI facts and a tech list (postgres, redis, kafka, stripe ...) found only on import lines with `file:line` evidence (:138-144). The "~9 nodes" comes from the agent obeying the budget rule, not code. Weak: regex imports, no cycles or layers, directory-only grouping.

## What specdoctor already does better
Claimed ownership instead of directory guesses; facts proved by `check`; automatic layered layout with routed arrows for many areas (SeeCode needs hand-set grid positions); zoom detail levels; time slider; live server; 3D floors; more import languages. SeeCode's graph is small and static.

## Ranked: adopt next (beyond gutter labels, trace, floor key, chips)
1. **Layout lint with coded warnings and fix hints** (verify.mjs shape): stacked lines, crowded ports, line along box border, label gap. Medium (~1 day); protects readability as the map grows and doubles as a test.
2. **Esc-unwind, aria-live status line, arrow keys between neighbours.** Small (half a day).
3. **Route player** with undirected fallback, step list, play/prev/next. Medium (~1 day).
4. **Panel-aware framing and relation-row edge preview.** Small (2 h).
5. **Depth-faded transitive reach** (1-4 hop opacity tiers, upstream/downstream). Small (2 h).
6. **Deep links** `#focus=`, `#route=`, copy link, via `replaceState`. Small (1-2 h).
7. **Reduced-motion and Still audit** (flat static lines, no moving glyphs, hover delay 0). Small.
8. **Real two-pointer pinch and tap-to-trace on touch.** Medium; beats SeeCode.
9. **Lens by status/stale/owed** on one `light(nodes, edges)` primitive. Small to medium.
10. Skip: minimap DOM clone, GIF/MP4 export, travelling glyphs (decoration, not interaction).

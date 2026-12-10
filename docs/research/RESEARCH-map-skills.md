# Research: the "seven skills" reel and what the project map can borrow

Read-only research, 10 Dec 2026. Stars and licences from the GitHub API on that date.
Steer applied throughout: plain and readable; "advanced" means interaction, never decoration.

## 1. What each skill is

| Tile | Repo | Stars | Licence | Output |
|---|---|---|---|---|
| anatomy | [wheresryan22/anatomy](https://github.com/wheresryan22/anatomy) | 31,113 | MIT | Isometric SVG figure of an invented physical object that stands for a concept; framed card (`Fig n`, title, hint, live readout); optional WebGL shaders and a beta 3D mode. Zero npm deps, a small Node kit. |
| anima | [Garinmckayl/anima](https://github.com/Garinmckayl/anima) | 419 | MIT | The anatomy kit pointed at biology, with sourced numbers, literal anatomy versus a labelled metaphor, and a citations block. Same technique as anatomy. |
| teardown | [elvarofficial/teardown](https://github.com/elvarofficial/teardown) | 4,973 | MIT | One offline three.js page per machine: live panels, a button per subsystem, cutaway and isolate, a self-running tour that hands over on first touch. Also records film. |
| machine-skill | [AirsupHQ/machine-skill](https://github.com/AirsupHQ/machine-skill) | 844 | MIT | One-HTML three.js physics simulation (the turbofan with a thrust readout). Modes: explode, cutaway, x-ray, live labels, "break it". |
| factory-skill | [AirsupHQ/factory-skill](https://github.com/AirsupHQ/factory-skill) | 229 | NOASSERTION | Tilt-shift 3D factory floor driven by a discrete-event simulation; HUD of throughput and bottleneck; click a station to change it. |
| SeeCode | [Aryanutkarsh/SeeCode](https://github.com/Aryanutkarsh/SeeCode) | 1,152 | MIT | 45 diagram types from a JSON spec: standalone HTML or SVG/PNG/GIF/MP4. Includes `dependency`, `architecture`, `exploded` (the burger) and `isometric`. It can scan a repo. |
| TinyCharts | Original: april-zhu.com/tinycharts. Fan rebuild [tunglt1810/tinycharts](https://github.com/tunglt1810/tinycharts) | 92 | "Other" | A hand-drawn isometric sheet on cream paper (the "Dinner at seven" kitchen is this style) with event buttons and a checked statechart. 28 diagram types. I could not find an official repo, so the fan repo stands in. |

Not found: the reel author (artem.novitckii) has no repo I could locate. The skills belong to separate authors. There is an independent set of the anatomy figures as React components (`wheresryan22/anatomy-figures`, 33 stars). The fan repo's licence is unclear, so copy no code from it.

## 2. What actually makes them readable

Read from each SKILL.md and reference file.

- **One accent that means "this one".** Anatomy: exactly one lit part, everything else in tones of one ink; colour only "when colour is the subject". SeeCode: 1-2 `focal` nodes, one primary path, "everything else stays neutral". Teardown: the accent marks "the part that is working right now".
- **A hard element budget.** SeeCode: about 7 elements, split past 9 nodes or 12 edges into an overview plus detail. Names 1-3 words; the technical detail goes in a smaller `sub` line; edge labels 1-2 words.
- **Labels sit in a gutter, not on the art.** SeeCode's exploded view puts the labels in an even column at the right, and its renderer warns when two end up too close (`W_EXPLODED_LABELS`). TinyCharts puts one margin label per layer, alternating left and right, level with the layer. Teardown's checklist: "labels never cover the part they name", never under 34 px on a 1080 canvas, and the key readout must read at phone width. Anatomy goes the other way: no leader lines at all, and the legend goes under the card.
- **Exploded layers have even gaps**, opened "until no part hides another", with dashed guide lines joining the rims (TinyCharts). A later layer shows as a faint dashed ghost in its slot.
- **Progressive disclosure through interaction.** SeeCode: hover a node and its connections light with a trace (outgoing in the accent colour, incoming in teal, the rest fades); click and the camera zooms in and a panel lists the node's role and every connection; pick two nodes and play the route hop by hop; "lenses" highlight one kind of edge; arrow keys step through the build-up; a clickable overview map; search; links like `#focus=api`; Esc clears. Teardown: a button per subsystem isolates it, and an auto-tour with a cursor hands over on first touch.
- **Numbers from one model.** Every readout comes from the same function that poses the parts, so the picture and the numbers can't disagree. This matches specdoctor's facts principle.
- **Two looks, plus fallbacks.** Light and dark by one switch (dark is soft `#1a1a1a`, not black); reduced motion gives a still frame; the figure must still read at 390 px wide.

## 3. Specdoctor's map today (the relevant facts)

`lib/map.js` `draw()` sets three detail levels at scale 0.42 and 1. At level 0 (zoomed out) area names are DOM labels placed inside the box if the box is at least 120 px wide on screen, otherwise beside it. A label is hidden when its `room` is under 34 px or its rectangle hits an earlier one (greedy `taken` list). On a 412 px screen with 25 areas the fit scale is small, so most boxes are narrow, `room` is tiny, and most labels vanish. The floors view (`setFloors`) has the same problem, with names drawn flat on top. The 3D mode has no key and no way to read a floor's meaning. The pages `map-layout`, `map-zoom`, `map-3d` and `decision-map-look` agree with the code.

## 4. Techniques worth borrowing

1. **Gutter labels with leader lines for the fitted view (fixes the phone problem).** At level 0, stop trying to fit text inside boxes. Number the boxes (or give a short mark) and run a labelled gutter down one side, or alternate left and right like TinyCharts, with a thin leader line from each label to its box. Order the gutter by y so lines never cross. Space rows to a minimum of about 18 px and skip the greedy hide. Every area then gets a name; nothing is truncated. Leader lines are not a problem here: only anatomy bans them, and anatomy is a picture, not a navigation aid.
2. **Floor key for the 3D view.** Floors are the exploded-layers idea. Add a column of floor labels at the side ("Layer 1: entry points" down to "Layer 5: base"), level with each floor, with a thin dashed guide from the label to its plate. That answers "what is a floor?" without decoration. Keep the existing perspective and drag.
3. **Hover/tap trace.** Upgrade the current focus: outgoing links in the accent colour, incoming in a second colour, everything else faded to 0.15. Specdoctor already fades unrelated links (0.35) and has blast radius; this adds direction, which the map can show cheaply.
4. **Teardown-style side panel.** On tap, a bottom sheet (phone) or side panel lists the area's role, who it uses, who uses it, and its pages. `zpanel` is already this; add "uses" and "used by" as tappable chips that fly to the neighbour.
5. **Overview budget.** SeeCode's rule (more than about 9 nodes: overview plus detail) suggests a phone default that collapses areas into their top-level groups, 6-9 boxes with full names, and expands on tap, instead of fitting 25.
6. **One accent.** Specdoctor already uses accent for selection and warn for blast. Keep exactly one of them lit at a time (a clear-on-select rule).
7. **A route player** ("how does A reach B"). The layout already knows paths. A highlighted chain with a step button is a cheap addition. Lower priority.

## 5. Avoid

- **Isometric detailed objects, hand-drawn cream paper, tilt-shift miniatures, shaders, bloom, music or film export.** They give the reel its look and cost readability: none of them help find an area. This is the contour-map look again.
- **Inventing a physical metaphor** (a lock for a cache). It conflicts with "built means proved": the map must show real structure.
- **Auto-tours that run by themselves.** Fine in a film, a distraction in a tool.
- **Dense label placement inside art.** The reel clips look good at 1080 px; the phone is the test.
- **Copying code.** Anatomy/anima are MIT and could be read, but their kit is a figure renderer with no use for a data map. TinyCharts' fan repo has an unclear licence.

## 6. Ranked shortlist

| # | Change | Why | Effort |
|---|---|---|---|
| 1 | **Gutter labels with leader lines at level 0** (replace the greedy hide-if-overlap with a y-sorted column, left/right alternating, min spacing, tap to select) | Directly fixes the 412 px, 25-area problem; every area named | About 1 day: new label pass in `draw()`, one CSS block, a fact each for "labels never hidden at level 0" |
| 2 | **Floor key beside the 3D view** (layer name plus dashed guide per floor) | Makes the floors view self-explaining; reuses the projected `P(x,y,z)` | About half a day |
| 3 | **Directional hover/tap trace** (outgoing accent, incoming second colour, rest 0.15) and Esc to clear | Reads dependency direction without a legend; builds on the existing focus code | About half a day |
| 4 | **Phone default overview** (collapse to groups, tap to expand) | Complements #1 when 25 areas still crowd 412 px | 1-2 days; needs a grouping rule (folder prefix or `area` parent) |
| 5 | **Neighbour chips in the panel** ("uses", "used by", tap flies there) | Navigation, not decoration | About 2 hours |

Do #1 first; #2 and #3 can follow in the same session. If #1 works, #4 may not be needed.

## Sources

[anatomy SKILL.md and README](https://github.com/wheresryan22/anatomy), [anima SKILL.md](https://github.com/Garinmckayl/anima), [teardown SKILL.md](https://github.com/elvarofficial/teardown), [machine-skill README](https://github.com/AirsupHQ/machine-skill), [factory-skill SKILL.md](https://github.com/AirsupHQ/factory-skill), [SeeCode README, style guide, exploded.md, isometric.md](https://github.com/Aryanutkarsh/SeeCode), [tinycharts (fan rebuild)](https://github.com/tunglt1810/tinycharts).

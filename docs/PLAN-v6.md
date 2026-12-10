# specdoctor v6: the plan (agreed 10 Dec 2026)

Written by Claude from the 10 Dec chat. Paul's words are quoted verbatim; everything else is Claude's reading.

## The idea in one line
The project explains itself: a map of the whole codebase by intent and status, kept true by checks, that both Claude and the human can
navigate. Paul: "I actually really love 7. And that's kinda the advert for the whole thing. It almost redefines how vibe coders can
navigate and look at their code?"

## Paul's decisions (10 Dec)
- Name: **specdoctor** ("I kinda like it sounds like spec doctor"; option 1 of specdoctor / specdoc / driftstop).
- Build all seven: "Id build all 5 and 6 and 7".
- Installs and the model are allowed, as options: "why not allow an install for python? Area names from folders and one time config
  shouldn't this be the whole point of using llm? Could these 2 be optional switches for the GitHub repo?"
- Before the trials: "we can talk more about the mapping and other ways to improve it. I need your moonshot approach".

## The seven parts
1. **Overview** (`overview`): one screen, ~500 tokens, regenerated on every check: what the project is, its areas (one line each, their
   folders, their pages, counts by status), what Claude owes. Loaded every session (SessionStart hook or a line in CLAUDE.md).
2. **Architecture**: which area uses which, from the code's imports; the intended shape written as boundary facts
   (`area road uses show only via "@show"`); check reports a break. Shown on the map.
3. **Pages arrive on their own**: a PreToolUse/PostToolUse hook on Read/Edit/Write: the pages that claim the file come into context
   (title, status, summary, facts; ~100 tokens).
4. **Born with the code**: a new file must be claimed by a page when it is created; an edit marks the claiming pages "owed"; a Stop hook
   sends the agent back once while pages are owed (restamp after re-reading, or say why not).
5. **Survey** (`survey`): drafts areas, page skeletons and suggested facts for an existing project in seconds (mex's cheap heuristic:
   file + symbol + current value). Claude writes only purpose and why.
6. **Decisions from chat** (optional, off by default): at session end, propose decision pages from what the human said, quoted verbatim;
   the human or the agent accepts.
7. **The map** (`map`): one self-contained HTML file, phone-first: project → areas → pages → files, coloured by status (live, built,
   planned, owed, stale, dropped), "what changed this week", search. Opens anywhere; can be published as a private page. The advert.

## Switches (Paul: optional, for the public repo)
| Switch | Off (default) | On |
|---|---|---|
| `parsers` | regex imports and symbols, zero install | real parsers: use the project's own TypeScript (`node_modules/typescript`) and Python's built-in `ast` when present (still zero install); optional tree-sitter install for other languages |
| `llm` | areas from folders, named once in `specdoctor.json` | the model names areas, writes area purposes, proposes decision pages (6). Default route: **the agent already running** (Claude Code) does it from a brief the tool prints, so no API key; an API key route for headless runs (CI) |

The tool's checks stay deterministic either way: the model proposes, the checks prove.

## Build order
1. The data model: areas (config + derived), the file → pages index, the import graph (regex first).
2. Overview (1) and architecture facts (2).
3. Hooks: pages arrive (3), born with the code and the Stop check (4); `init --hooks` writes them into `.claude/settings.json`.
4. Map (7): the HTML file, built from the same data.
5. Survey (5).
6. Switches: `parsers` (TS compiler, Python `ast`), `llm` (agent brief first, API second); decisions from chat (6).
7. Trials: axisless (Python) and Hoop Hex, tokens measured with and without; then the VRD and gymlog copies point here; then publish.

## Honest limits to keep in the README
- Hooks are Claude Code only (Codex later); other agents get the CLI.
- Regex imports miss dynamic imports and aliases unless configured; real parsers fix most of it.
- Code-map tools exist (dependency graphs, Sourcegraph, CodeSee). What is new here, as far as the research found: a map of intent and
  status, checked against the code. Say that, not "first code map".

## The map's look (Paul, 10 Dec)
- Layout by function, not by a game: "I didn't mean use game ideas I just meant in colouring and style. We should design it in the way that
  works best". No mockup first ("I don't think a mockup is needed").
- Skins: "the [green] and black colour from fallout and the CRT effect or idk. Or animation effects stuff like that. So yeah I meant option D
  explore skins. Yeah several skins to choose from or built custom each time could be fun."
- Claude's design notes: skins are CSS only (colours, type, effects); status is never carried by colour alone (a one-colour terminal skin
  cannot show green vs red), so every state has a symbol and a word; effects respect "reduce motion" and have an off switch.
- "Health" is defined in the chat of 10 Dec (trust vs progress, two separate things); see the overview section once written.
- Trust states (confirmed / changed / wrong / owed) are specdoctor's and Claude's business, not the map reader's. Paul: "Isn't that just for
  specdoctor like you shouldn't see it failing, think what would someone use the map for? I think to navigate the docs and future plans or to
  investigate and interrogate their build? Or to conceptualise and consider what to build next? Or what to delete or what to improve?"
  The map is designed around those jobs; see "The map's jobs" once agreed.

## The map's jobs (agreed 10 Dec)
Four lenses on one map, switched at the top: **Explore · Investigate · Plan · Prune**. Default: **Explore** (Paul: "I think default should be explore").
- **Explore**: what the project is and how it is organised; areas, pages, links; tap to read a page in full; planned parts shown fainter in place.
- **Investigate**: one feature's page, its facts (the numbers), its files, what it uses and what uses it, the decisions behind it (quoted).
- **Plan**: planned work, what each needs first and what it would touch; plans untouched for weeks; one button packs an area or plan as a brief.
- **Prune**: code nothing uses, dropped features whose code remains, big areas with few pages, files that change constantly (git), what everything depends on.
- Trust is not a lens. One quiet "being re-checked" mark on a page that is unconfirmed at the moment of viewing; nothing more.

# Competitors (11 Dec 2026)

The names come from an outside review (ChatGPT): SpecD, SpecDrift, SpecGuard and DocGuard. Each name turned out to belong to several
unrelated GitHub projects. Below are the ones closest to specdoctor, read on 11 Dec 2026. Stars and claims are as their READMEs show
them. None of these projects had an independent benchmark.

| Project | Stars | How it links docs to code | Deterministic? | Facts on code values | Import boundaries | Agent context | CI |
|---|---|---|---|---|---|---|---|
| [raccioly/docguard](https://github.com/raccioly/docguard) | 35 | backticked symbols must still exist; `covers=`; `@implements` tags; git freshness | yes by default, optional agent steps | **yes**: an evidence file binds a doc statement to a typed value; numbers checked against package.json | **yes** ("imports follow layer boundaries") | MCP, Claude Code PostToolUse nudge, syncs CLAUDE.md/Cursor/Copilot/Gemini from AGENTS.md, context pack | Action, SARIF, JUnit, pre-commit, GitLab |
| [jazzmind/specguard](https://github.com/jazzmind/specguard) | 2 | claim IDs in specs, test tags per claim, **hashes of the spec's source files** (stale claims) | proofs are test results; drift/align by LLM | pass/fail per claim (via tests) | no | Claude Code and Codex plugins, Cursor, MCP, edit guard (observe/warn/enforce) | Action, typed exit codes |
| [SaintsLuis/spec-drift](https://github.com/SaintsLuis/spec-drift) | 1 | rule IDs (BR-01...) mentioned in code; a mention owns the 30 lines below | yes ("no AI") | no | no | MCP, Claude Code Stop hook, AGENTS.md line | Action (PR comment) |
| [asmuelle/spec-drift](https://github.com/asmuelle/spec-drift) | 0 | names in backticks looked up in Rust's AST; checks README/AGENTS.md, examples, CI targets | mostly; LLM checks opt-in, experimental | structural only (rule DSL) | no | reads AGENTS.md; emits a fix prompt | Action, SARIF, baseline |
| [specd-sdd/SpecD](https://github.com/specd-sdd/SpecD) | 24 | not a drift checker: compiles specs into agent context per lifecycle step; code graph with impact analysis | spec handling yes, verification by agent | no | no (impact analysis) | its main feature: plugins for Claude, Copilot, Codex, OpenCode | not described |
| [Swimm](https://swimm.io) (commercial) | n/a | "in sync with every commit, through our patented selective updates"; mechanism not public | "map the code deterministically first", then experts | not described | not described | MCP | not described |

Also seen: an arXiv paper on "silent spec-code drift" (2606.27045), a benchmark repo
([SpecDriftBench](https://github.com/ravindra-RKB/SpecDriftBench)), and many small single-purpose drift checkers (OpenAPI vs C#,
one Markdown file vs one Python file).

## What this means for specdoctor

- **DocGuard is the closest and the most mature** (620 commits, 37 validators, npm, PyPI, Docker). It already has value-checked
  statements, layer boundaries, agent hooks, MCP and an Action. specdoctor's README line "What is new here: a map of intent and
  status, checked against the code" needs rewording: the checks are not new, the combination may be.
- **What still looks specdoctor's own:**
  - small design pages with a lifecycle status (planned, built, live, dropped, superseded) and `replaces:`;
  - **symbol-level stamps** (a hash of one function's extent, not the whole file);
  - facts written inside the page they back up;
  - the area map of intent and status;
  - the one-screen overview;
  - zero dependencies;
  - **a blind trial with published raw runs**. DocGuard's README cites a study finding no gain from AGENTS.md, and says its own
    agent evaluation does not prove it works. Nobody else here publishes an answer-quality trial.
- **Worth borrowing:**
  - a baseline file, so an existing repo adopts it without failing on day one (DocGuard, asmuelle);
  - SARIF output for GitHub code scanning;
  - an MCP server;
  - specguard's observe/warn/enforce levels for the edit guard;
  - DocGuard's `agents --sync` (one AGENTS.md, every agent's file generated from it).

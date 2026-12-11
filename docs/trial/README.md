# Does a folder of checked design pages help an AI agent answer questions about code?

Two public repos, 10 questions each, every question answered 3 times **with** specdoctor pages and 3 times **without**
(120 runs), each answer graded blind against a key written from the code. Run 11 Dec 2026.

## Result

**fastify** (Node web framework, 51 source files, tidy and well documented): no real difference.

| | fully correct | partial | wrong | wrong claims | key points | tokens* | tool calls | seconds |
|---|---|---|---|---|---|---|---|---|
| with pages | 25/30 | 5 | 0 | 1 | 94.0% | 18.8k | 6.6 | 24.7 |
| code only | 23/30 | 7 | 0 | 4 | 94.7% | 16.1k | 5.7 | 24.1 |

**x-algorithm** (X's "For You" feed, xai-org/x-algorithm: Rust, Scala, Python, ~2,450 files, README out of date):

| | fully correct | partial | wrong | wrong claims | key points | tokens* | tool calls | seconds |
|---|---|---|---|---|---|---|---|---|
| with pages | **23/30** | 7 | **0** | **0** | 92.7% | 32.4k | 8.9 | 29.2 |
| code only | 12/30 | 15 | 3 | 11 | 84.5% | 33.4k | 10.6 | 34.4 |

\* Tokens beyond the fixed start-up cost of an agent (98,966 tokens, measured by 3 agents told to do nothing).

Read plainly: on a small, tidy codebase whose docs are mostly right, pages cost a little more and change little. On a big
codebase whose docs have drifted from the code, the agent with pages was fully correct about twice as often, made no false
claims against 11, and spent about the same tokens and 15% less time. The x-algorithm pages record where the README and the
code disagree. About half of the code-only agents' 11 wrong claims follow the README or the fallback code it points to
(the default ads blender, where the final score is computed, whether in-network replies are rescored); the rest are missed
switches and a missed second place where blocks and mutes are enforced.

Recompute the tables: `python summarize.py`.

## Method

- **Repos.** Forks at a fixed commit: [PaulLonge/fastify](https://github.com/PaulLonge/fastify) `ac21a4c`,
  [PaulLonge/x-algorithm](https://github.com/PaulLonge/x-algorithm) `26cc435`. Pages are on each fork's `specdoctor` branch
  (fastify `f234c28`: 56 pages, 311 facts; x-algorithm `bba45ef`: 140 pages, 876 facts); `specdoc check` passes on both.
- **Questions and keys** (`questions-*.json`) were written from the code before any page existed, and held where the
  page-writing agents could not see them. Each repo: 3 lookups, 4 "how does it work", 3 reasoning questions.
- **Pages** were written by AI agents told only to document the repo with specdoctor, not what would be asked.
- **Runs.** Sonnet agents, read-only, no internet, no running code. Two separate checkouts: the code-only one has no pages at
  all. The prompts are identical except that the pages prompt adds: "The repository has design pages in docs/pages/ (start at
  docs/pages/INDEX.md; each page lists the code files it describes). Use them, then confirm in the code as much as you need to
  be confident." Tokens, tool calls and time are the agent platform's own usage numbers per run (`runs-*.jsonl`).
- **Grading.** An Opus agent graded each question's 6 answers side by side, shuffled and relabelled (`blind-*.json`,
  `blind.py`), against the key's points (1 / 0.5 / 0 each), listing wrong claims, and could check the source to settle a
  claim the key didn't cover. `mapping-*.json` unblinds; `grades-*.json` holds every mark with a one-line note.

## Caveats (read these)

- **Blinding is imperfect.** Answers that cite pages were relabelled "[design note]", but the grader could still tell some of
  them apart. It was told to grade only correctness.
- **One leak, x-algorithm X6.** While restarting the x-algorithm page writer after a usage limit, its coordinator told it the
  README was stale and the visibility rules live in `rules/levels.rs`, which overlaps question X6. Without X6 the result is
  the same shape: 20/27 fully correct with pages against 10/27, 0 wrong claims against 10.
- **Keys the graders questioned.** Both graders said some key points ask for more than the question does (fastify F7 point 5,
  F10 point 5; x-algorithm X7 point 5, X1 point 5, X9 point 6, X2 point 3) and that X7 point 2 should also accept
  `ranker_attention_v2.py`. Those cost both conditions marks. The keys were not changed after the results were seen.
- **Small numbers.** 30 runs per condition per repo, one model, one grader. Treat this as evidence, not proof.
- **Answers were transcribed.** The coordinating agents copied each answer into the JSONL from its report, matching reports to
  usage numbers by launch order. A check that no code-only answer mentions `docs/pages` (none do) supports the matching; small
  wording slips are possible.
- **Different page writers.** The fastify pages were written by a different model from the x-algorithm pages (visible in the
  commit trailers).
- **Cost of the pages themselves** (one agent session per repo) is not counted above; the bet is that pages are written once
  and read many times, and `specdoc check` keeps them true.

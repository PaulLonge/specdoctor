# Research pass 2: Reddit (threads Paul pasted, 10 Dec 2026)

Same method as pass 1c: Paul pasted the pages (agents still cannot reach reddit.com). Paraphrased with short quotes; usernames left out.
Paul's aim for this pass: ideas before trials on axisless and Hoop Hex, then a public release, and a name.

## Threads read
1. "Your CLAUDE.md is lying to Claude and neither of you knows it…" (r/ClaudeCode, ~21 days old): the author's tool **mex**.
2. "Claude is hiding evidence in my ML research project" (r/ClaudeCode, 3.7K upvotes): mostly off topic; a few replies matter.
3. "Claude Code kept drifting on my bigger projects, so I built a board…" (r/ClaudeAI): Gemba Board.
4. "Anybody else having issues managing a lot of projects in Claude Code?" (r/ClaudeAI): Sessionbell.
5. "My Dream Setup: … persistent memory, … self-updating life dashboard…" (r/ClaudeCode, 9 months old): a markdown memory engine.
6. "What keeps long-running Claude projects coherent?" (r/ClaudeAI, 18 days old), the thread pass 1c listed as "read next".

## The headline: mex is the closest thing to specdoc yet
Not in pass 1's 13 tools. Open source, `mex-memory/mex` on GitHub, `npm i -g mex-agent@next`, posted about three weeks ago.
- You write a note ("dev server runs on port 3000"). mex sees it names something real in the code and **builds a check for it itself, with
  no model call**. The check re-runs at session start, after edits, and after every git pull, merge or rebase.
- When the code stops matching, **the note is pulled and Claude never sees it**. Notes that name no code ("keep PRs small") are unchecked.
- Plain markdown plus a BM25 index; Claude Code and Codex hooks (~3 ms). Telemetry on by default.

Against specdoc (from the post only; **nobody has read mex's source yet**):
| | mex | specdoc |
|---|---|---|
| Who writes the check | the tool derives it from the note's text | the page author writes facts by hand |
| When it runs | hooks: session start, edits, git pull/merge | `check` in the test suite (hooks were only an idea in pass 1c) |
| What happens on a mismatch | the note silently disappears | the test fails; the page is flagged stale |
| Status (live / planned / dropped) | no | yes |
| Packing a slice for another AI | no | `pack` |

What to borrow: (a) **suggest facts from the text**: a page that says "port 3000" or "8 min" could get a proposed fact without anyone writing one;
(b) **run on git pull/merge, not only in tests**, since that is when other sessions' changes arrive; (c) hooks are what the community expects now.
What not to copy: hiding a stale note silently. A note that disappears is itself drift nobody sees. specdoc should keep failing loudly, and could
*also* mark stale pages in what a session loads.
**Before publishing, read mex's source** the way pass 1 read the other 13 (shallow clone, read only, nothing run). It is the comparison every
reader of a release post will make.

## Other findings
- **Which way does a mismatch get fixed?** A Unity user (thread 1) said: change the speed to 6, the doc still says 5, and "a new chat would
  go oh that's wrong and fix it", meaning it "fixes" the code back to the doc. A detector has to say which side is the truth. specdoc's
  answer is the page's status and the decision page; the README should say that plainly, and `stale --diff` output should tell the agent
  "the code changed after the page was stamped: re-read, don't revert".
- **Keep the reason next to the rule.** Thread 3 reply: "writing the reason next to every rule in CLAUDE.md, not just the rule … gets followed
  way better", because the reason lets the model handle edge cases. This argues for bringing back part of dropped aim 3 (reasons), but for the
  model's sake, not as a profile of Paul: a decision page's one-line "because".
- **Dead paths in the notes themselves.** Thread 6: "a small script at session start that checks every path in the notes still exists, and lists
  the dead ones … with no model involved". specdoc checks the paths in pages; it does not check the paths written in CLAUDE.md or STATE.md.
  A cheap `check --rules` over the files listed in `"rules"` would.
- **Rules files only hold what stays true.** Thread 6: "the moment status notes and todo lists go in it starts misleading the next session";
  another splits "working docs [that] archive on their own" from durable ones that change only on approval. That is Paul's STATE.md /
  CLAUDE.md split, arrived at independently. Worth a line in the README.
- **Forgetting on purpose.** Thread 6: "A brief dies after a few weeks because nobody deletes from it … A date on every decision and someone
  whose job is to cut old stuff". Thread 5's memory engine does it with salience that decays (2% a day for facts, 6% for project notes) and a
  14-day "verified" threshold. specdoc has `retired`/superseded; it has no "not looked at in N days" signal. Candidate: `check` lists planned
  pages untouched for N days as questions, never as errors.
- **"Do Not Invent" lists** (thread 6): the features that must not be rebuilt, which prevents duplicate paths. specdoc's removed-feature pages
  with `lacks` facts are exactly this; call them that in the README, people already have the word.
- **Routing triggers** (thread 5): "When modifying [system]: read memory/[system].md first". Same as pass 1c idea 2 (generate path-scoped rules
  from which pages claim which files). Second independent vote for it.
- **One task per fresh session** (threads 3, 6) and deterministic gates over prose (thread 6, several replies) repeat pass 1c. Nothing new.
- **Neutral review prompts.** Thread 2's useful replies: a model asked to find sabotage "will become paranoid and find sabotage"; "Tell it to look
  for any problems, not sabotage". The brief `stale --diff` hands a reviewer should ask "does the page still match the code?", not "what is wrong".

## Not for specdoc, but for Paul
- Sessionbell (thread 4) and the "how do you manage dozens of sessions" threads are about the hub problem from 10 Dec (finding which session
  needs you), not about docs. One reply put it well: sort by "waiting on me, still running, or done", not "last updated".
- The sidebar shows a Reddit MCP that "passes bot checks". Do not use it for this research: it gets round the site's bot detection. Pasting
  threads works.

## Name: words people use (for Paul's shortlist)
The threads say "lying", "rots", "drift", "stale", "honest" ("How are you keeping CLAUDE.md honest?"), "forgets on purpose", "Do Not Invent".
Taken or crowded: mex, specdoc-like "spec" names (OpenSpec, spec-kit), drift-anything (several tools). Every candidate needs an npm and GitHub check.
Ideas Claude drew from those words, unranked: **plumbline** (a builder's line that shows what is true), **tripwire** (a fact trips when the code
moves), **honestdocs**, **groundtruth**, **tether**, **specshelf** (the working name).

# Research pass 1c: Reddit (threads Paul pasted, 7 Dec 2026)

Our research agents cannot reach Reddit or X, and Paul thinks Reddit is the best source; he pasted six threads (r/ClaudeCode, r/ClaudeAI),
plus the "related threads" sidebars. Paraphrased with short quotes; usernames left out.

## Threads read
1. "Claude is amazing for coding… but things start drifting as projects grow" (r/ClaudeCode)
2. "How do you keep decisions from drifting across Claude Projects sessions?" (r/ClaudeAI)
3. "Claude Code drift issues" (invented timestamps despite an explicit CLAUDE.md rule; r/ClaudeCode, Nov 2026)
4. "How do you prevent Claude Projects from drifting during a large document-standardization project?" (r/ClaudeAI)
5. "Cutting my CLAUDE.md down to 25 lines and using /clear way more often fixed almost all my context drift" (r/ClaudeCode, Dec 2026)
6. "[SOLVED] No more drifting. Documentation that helps Claude stay on track!" (a templates-and-slash-commands repo; 0 comments)

## What they confirm
- **"Drift" is the word.** Every thread uses it: context drift, decision drift, instruction drift, architecture drift, "the docs stopped lying".
- **Decisions are the hard part, not context.** Thread 2: "Not context — context is mostly fine… But decisions." A choice made two sessions
  ago "gets quietly resurfaced"; "settled tradeoffs get reopened". The best reply: "progress notes tell Claude what happened; a decision record
  tells Claude what's no longer up for debate", and "give each decision a status and a reason… when it gets superseded the old one is marked
  superseded rather than just edited over". That is specdoc's model almost word for word, arrived at independently.
- **…but a decision record doesn't bind the model.** Same thread: "it does not enforce 'stop relitigating' any more than your .md does";
  "the decisions.md by itself is just text in context; it doesn't bind the model". specdoc's answer is the facts: a removed feature's page
  holds the old code's text and the test run fails/warns if it comes back. Nobody in these threads has that.
- **"Verified" and "done" from the model are wishes.** Thread 4: "Claims of verified or complete are nearly useless… I treat them as a
  wish, not a status." Thread 3: the agent "substituted an invented value for a verifiable fact". specdoc rule 3 (built means proved by facts).
- **Intentional exceptions get sanded off.** Thread 4: the model removes deliberate differences "because they look like inconsistency";
  the fix people use is "a short exception list… the model is not allowed to normalize" plus a dumb count check. That is a decision page with
  facts: a deliberate difference with a check that it is still there.
- **Bloat kills rule-following.** Thread 5: a 200-line CLAUDE.md got ignored; 25 lines plus hard checks fixed it. A reply: MEMORY.md
  silently loads only the first 200 lines / 25 KB; "288 of 397 memories never loaded… Nothing warns you when that happens."
- **Docs that rot into a change log** (sidebar: "Keeping claude.md clean: it keeps degrading into a useless change log"). specdoc rule 9.

## The big lesson: instructions are not enforcement
Thread 3 and thread 5's replies, and several sidebar titles ("CLAUDE.md is context, not enforced config. What have you moved into hooks?",
"Stop expecting CLAUDE.md prose to hold under pressure: hooks + local MCP after 2,100+ sessions") all say the same thing:
- "Any rule that has to hold 100% of the time … doesn't belong in CLAUDE.md, since prose rules get followed most of the time."
- "Don't try to make it understand the rule better. Make breaking the rule impossible or automatically caught."
- Choke points over checkpoints; fail closed (missing evidence = failure); handoffs carry pointers, not claims; an independent cold
  reviewer that never saw the agent's claims.
**This cuts against specdoc's own rules block.** Rules 1, 2, 3, 6 and 10 are prose in CLAUDE.md: exactly what these threads say gets
followed "most of the time". The facts and the test are enforcement; the rules about *when* to write pages are not.

## Ideas this gives us (candidates, not agreed)
1. **Enforce the rules with hooks, not prose** (`init --hooks`): a Claude Code `PostToolUse` hook on Edit/Write that runs `specdoc check`
   scoped to pages claiming the edited file (cheap, local) and prints failing facts / stale pages back to the agent; a `Stop` hook that
   blocks finishing while there are fact errors or new code no page claims; a git pre-commit option. Keep the CLAUDE.md block to the few
   lines a hook can't enforce (decisions get pages the same session).
2. **Load the right page when the agent touches the code.** Claude Code loads `.claude/rules/*.md` with `paths:` globs only when a matching
   file is read (thread 5 reply). specdoc already knows which pages claim which files: generate one tiny path-scoped rule per area
   ("before editing these files read pages X, Y; their facts are checked") instead of growing CLAUDE.md. Progressive disclosure for free.
3. **Warn on rules-file bloat:** `check` warns when a file in `"rules"` (CLAUDE.md, AGENTS.md, MEMORY.md) passes a size budget (e.g. 200 lines
   / 25 KB, configurable), since nothing else warns and the model silently stops reading.
4. **`stale --diff` as the hand-off to an agent**: the output is already the brief "re-read these pages against these hunks". Position it as
   the job for a cold reviewer, not an auto-rewriter.
5. **Start small.** The skeptic threads ("Over-engineering CLAUDE.md… slows you down", 114 upvotes; "600 pages by hand starting to look
   competitive") are a warning: 236 pages is a lot of ceremony. Lead the README with the smallest useful adoption: 5 decision pages with facts
   and the test.

## Reasons NOT to do some things
- **AI auto-rewriting docs from diffs** (one reply's npm tool "watches git diffs after each commit and auto-updates the relevant skill
  files"): keeps docs fresh but lets the model write the record it is later judged by. specdoc should keep detection deterministic (stamps,
  facts) and leave the rewrite to a re-read that `stale --diff` makes cheap.
- **Architecture/layer drift** (circular deps, blurred boundaries; "Built a tool to detect architecture drift"): real, but that's
  dependency-cruiser / ArchUnit territory. Say plainly specdoc doesn't do it.
- **Big master prompts and long rule files**: the threads agree they fail; don't ship a longer rules block.

## Threads worth reading next (titles from the sidebars)
- "Claude Code's docs say CLAUDE.md is context, not enforced config. What have you moved into hooks because Claude kept skipping it?"
- "Stop expecting CLAUDE.md prose to hold under pressure — here is the .claude/settings.json hook + local MCP architecture…" (MIT)
- "I made a skill that backtests your CLAUDE.md against your real session history, built on 60+ studies of why agents ignore instructions"
- "Claude ignores its own plans, memory, and guardrails — 22 documented failures in 19 days"
- "Does anyone else have to keep re-explaining decisions to Claude across sessions?"; "What keeps long-running Claude projects coherent?"
- "My CLAUDE.md and handover notes got huge, how do you keep them lean?"; "How do you decide which rules to delete from CLAUDE.md?"
- "I built a tool that learns your codebase's unwritten rules - no AI, just AST parsing"

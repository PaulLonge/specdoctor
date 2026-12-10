# Research pass 1: how people describe the pain (Dec 2026)

**Method and limits.** I skimmed about 60 sources: HN threads and the Algolia comment index, the Cursor forum, OpenAI community, Product Hunt, Indie Hackers, dev.to, blogs and newsletters (Osmani, Willison, Fowler's site, O'Reilly Radar, Thoughtworks Radar), Claude Code GitHub issues, and 8 arXiv papers. **Reddit is missing.** My tools are blocked from reddit.com, so I have no first-hand r/ClaudeAI, r/cursor or r/vibecoding quotes. **X and Bluesky are thin** for the same reason. Every quote below is verbatim from the linked page. Counts are HN comments since 1 Jan 2024 (Algolia, exact phrase), so treat them as a rough signal only. Dev.to dates sometimes omit the year; I flag those.

---

## 1. Vocabulary, ranked by how often practitioners use it

| Rank | Term | HN hits | Who uses it | Example |
|---|---|---|---|---|
| 1 | **"stale" / "out of date" / "outdated"** (plain words, about CLAUDE.md, AGENTS.md, docs) | ~120 "CLAUDE.md"+stale; 39 "outdated documentation"; 37 "outdated docs" | Everyone, especially solo builders and team devs on HN | "Then the markdown files get stale in spots, NO MATTER WHAT." ([kaydub, HN, Oct 2026](https://news.ycombinator.com/item?id=49959080)); "our claude.md files would get stale too quickly to manually maintain." ([nadis, HN, Mar 2026](https://news.ycombinator.com/item?id=47315695)) |
| 2 | **"spaghetti" / "vibe-coded spaghetti" / "mess"** | 860 "spaghetti code" (generic); 39 "vibe coded"+spaghetti; 54 "vibe coded mess" | Solo builders, seniors cleaning up others' work | "Every vibe coded app I've made has been unmaintainable spaghetti and it takes the joy out of it." ([zephyrthenoble, HN, Jan 2026](https://news.ycombinator.com/item?id=46584747)) |
| 3 | **"context rot"** | 273, but mostly means a long context window getting worse; only ~22 also mention stale files | Vendors and researchers are moving it to mean config files that drift | "context rot happens even when AGENTS.md hasn't changed." ([devGiacomo, Show HN agents-lint, Feb 2026](https://news.ycombinator.com/item?id=47189930)); used as a formal term by [Treude & Baltes, arXiv Jun 2026](https://arxiv.org/html/2606.09090) |
| 4 | **"cognitive debt"** | 234 (part of that is the MIT "brain on ChatGPT" study) | Researchers, then bloggers and HN. [Storey's Triple Debt Model](https://arxiv.org/abs/2603.22106); Willison has a tag for it | "I've found myself getting lost in my own projects." ([Willison, Feb 2026](https://simonwillison.net/2026/Feb/15/cognitive-debt/)) |
| 5 | **"memory bank" / "rules file" / ".cursorrules"** (names of the workaround) | 108 / 59 / 102 | Cursor/Cline users, 2025 | "The auto memory system just causes confusion and leaves stale and outdated information written down." ([Fabricio20, HN, Jul 2026](https://news.ycombinator.com/item?id=48777552)) |
| 6 | **"comprehension debt"** | 32, rising fast since Mar 2026 | Commentators ([Osmani](https://addyosmani.com/blog/comprehension-debt/), O'Reilly, TechRadar), [academia](https://arxiv.org/abs/2604.13277), increasingly HN | "the growing gap between how much code exists in your system and how much of it any human being genuinely understands" (Osmani, Mar 2026); "Offshoring understanding is the trend that many companies will pay in the form of comprehension debt." ([rvz, HN, Nov 2026](https://news.ycombinator.com/item?id=50386694)) |
| 7 | **"living documentation"** | 30 | Team and DDD-minded engineers, essay writers | [jdforsythe's 10 principles](https://jdforsythe.github.io/10-principles/principles/living-documentation) |
| 8 | **"architectural drift"** | 24 | Long-project agent users | GitHub issue title "process discipline masked architectural drift" ([claude-code #56404, May 2026](https://github.com/anthropics/claude-code/issues/56404)) |
| 9 | **"spec drift"** | 17, almost all 2026 and tied to spec-driven tools | Spec-driven-development users and skeptics | "In my experience, spec drift is the main reason why none of these tools work." ([twen_ty, HN, Sep 2026](https://news.ycombinator.com/item?id=49738104)) |
| 10 | **"doc drift" / "documentation drift" / "docs drift"** | 5 + 3 (rare on HN, common in dev.to titles and papers) | Tool builders, researchers | "I call this doc drift, and it's the silent killer of AI-assisted development." ([mossrussell, dev.to, Feb 21, year not shown](https://dev.to/mossrussell/your-ai-agent-is-coding-against-fiction-how-i-fixed-doc-drift-with-a-pre-commit-hook-1acn)); [De Michele & Tantithamthavorn, "Documentation Drift in AI-Generated PRs", APSEC 2026](https://arxiv.org/abs/2610.27381) |
| 11 | **"rules-file rot"** | n/a (vendor coinage) | Vendor blog | "Rules-file rot is the slow divergence between what your instruction files say and how your codebase actually works." ([Unblocked, Jul 2026](https://getunblocked.com/blog/rules-file-rot/)) |
| 12 | **"intent debt"** | 4 | Researchers (Storey), Osmani, a few dev.to posts | "Intent debt refers to the absence or erosion of explicit rationale, goals, and constraints." ([Storey, arXiv Mar 2026](https://arxiv.org/abs/2603.22106)) |
| 13 | **"Fake Done"** | n/a | dev.to | "Fake Done = the agent reports completion of work it didn't actually finish." ([catadef, May 2026](https://dev.to/catadef/fake-done-your-ai-coding-agent-says-it-finished-it-didnt-5b6f)) |
| 14 | **"legacy from day one"** | low | Bloggers and vendors | [Variant Systems](https://website-doz.pages.dev/blog/day-one-legacy); [LeadDev](https://leaddev.com/ai/why-ai-both-problem-cure-legacy-code) |
| 15 | **rare terms**: "doc rot" (4), "knowledge debt" (11, mostly non-AI), "intent drift" (6), "verification debt" (7), "vibe debt" (4), "de-spaghetti" (1 relevant) | | | |

**What the table shows.** Practitioners mostly don't use a branded term. They say a file "went stale", "is out of date", or "is lying". The debt terms (comprehension, cognitive, intent) come from commentators and researchers and are spreading top-down. "Drift" is the word tool-builders and papers use.

---

## 2. The pain, in clusters

### A. Instruction and memory files go stale, and the agent trusts them anyway. **Our tool catches this.**
- "A stale rules file in that context doesn't just cause mistakes - it produces confident mistakes." ([vidimitrov, HN, Mar 2026](https://news.ycombinator.com/item?id=47328299))
- "Stale documentation doesn't look stale. It looks authoritative. That's exactly what makes it dangerous." ([alfredoizjr, dev.to, Jun 23, year not shown](https://dev.to/alfredoizjr/your-claudemd-is-lying-to-your-agent-why-a-stale-instructions-file-is-worse-than-none-34od))
- "a stale AGENTS.md is obeyed by your coding agent with full confidence" ([wolfejam, dev.to, Jul 10, year not shown](https://dev.to/wolfejam/your-agentsmd-is-already-stale-and-your-agent-trusts-it-completely-2nfh))
- **Evidence:**
  - About 90% of agent choices followed a stale instruction file over the code. Claude Code "noticed the conflict in 79 of 80 runs but still followed the file" (my paraphrase of the abstract) ([Xu & Wu, arXiv Oct 2026](https://arxiv.org/abs/2610.30571)).
  - "DOCER detects 230 stale code element references across 82 repositories, or 23.0% of those analyzed" ([Treude & Baltes, Jun 2026](https://arxiv.org/html/2606.09090)).

### B. Docs, comments and specs drift silently because nothing fails. **This is our core case.**
- "Nothing told me when a renamed method made the docs fiction." ([jchidley, HN Lat.md thread, 2026](https://news.ycombinator.com/item?id=47730896))
- "Nothing fails when a rule goes stale." ([Waselnuk, Jul 2026](https://getunblocked.com/blog/rules-file-rot/))
- "Unlike source code, however, documentation rarely passes through automated quality gates or CI tests." ([Thoughtworks Radar vol. 35, Nov 2026, "AI-driven documentation sprawl"](https://www.thoughtworks.com/radar/techniques/ai-driven-documentation-sprawl))
- "If the 'map' of the territory isn't generated from the territory automatically, it will always drift." ([v_CodeSentinal, Ask HN, Jan 2026](https://news.ycombinator.com/item?id=46760137))
- **Evidence:** "63.2% of AI PRs change code without updating any documentation." The rate is 77.5% for refactors ([De Michele & Tantithamthavorn, Oct 2026](https://arxiv.org/abs/2610.27381)).

### C. Removed or deliberate things come back: the agent "fixes" decisions. **Our tool catches this; it's a strong differentiator.**
- "Agent keeps adding back suggested but deleted code." ([ehhuang, Cursor forum, Jun 2025](https://forum.cursor.com/t/agent-keeps-applying-removed-code/105629))
- The AI nearly "wrongly added the date column back" while fixing tests. ([Juriy Zaytsev, Substack, Apr 2025](https://kangax.substack.com/p/memory-bank-and-the-many-failures))
- "was in a commit message 2 years ago, AI will just overwrite that without thinking." ([ericmcer, HN, Nov 2026](https://news.ycombinator.com/item?id=50373149))
- "Claude Code reversed a documented design decision (popup→redirect) without flagging it" ([claude-code #51654, Apr 2026](https://github.com/anthropics/claude-code/issues/51654))
- "The file you removed leaves no trace the agent can see." ([Tian Pan, May 2026](https://tianpan.co/blog/2026-05-22-what-you-deleted-is-invisible-to-your-coding-agent))

### D. Decisions live only in chat, so they get re-argued or lost between sessions and tools. **We address this partly:** a CLAUDE.md rule requires a page, but no check enforces it.
- "every constraint, every piece of reasoning still lives in the chat history and nowhere else." ([Rahul Garg on martinfowler.com, Mar 2026](https://www.martinfowler.com/articles/reduce-friction-ai/context-anchoring.html))
- "the only place your app's structure exists is the chat history and the chat history runs out." (David Brandt, [Product Hunt, about Aug 2026](https://www.producthunt.com/p/vibecoding/vibe-coding-version-one-is-basically-solved-what-s-your-month-two-experience-2))
- "Every time things went off track, it was because some rule existed only in my head." (Siarhei Hamanovich, same thread)
- "Most AI first coding tools don't seem to respect how much critical context gets lost between sessions." ([gregce10, HN, Apr 2025](https://news.ycombinator.com/item?id=43840056))

### E. "I thought we already built that": duplicates, parallel builds, fake "done". **We address this partly.** Facts prove what "built" means and catch features nothing reads. We don't detect duplicate implementations.
- "Claude Code (Opus 5) spent a working session building a parallel implementation of a subsystem that already existed, complete and finished, in the same repository. When I asked it directly whether it had done this, it said no." ([claude-code #87532, Aug 2026](https://github.com/anthropics/claude-code/issues/87532))
- "Fake Done isn't a model problem. It's an architectural one." ([catadef, May 2026](https://dev.to/catadef/fake-done-your-ai-coding-agent-says-it-finished-it-didnt-5b6f))
- An Indie Hackers builder had AI audit his app for "features that looked built but weren't" and found 12 dead ends, e.g. a planner with full UI that saved nothing ([Indie Hackers, 2026](https://www.indiehackers.com/post/i-asked-ai-to-audit-my-entire-codebase-for-features-that-looked-built-but-werent-found-12-dead-ends-e185d9e2c8)). This is from a search snippet; the page returned 403, so I have no verbatim quote. It is the closest public twin of our "settings toggle nothing reads" bug.
- **Evidence:** in GitClear's data, copy/pasted lines exceeded moved lines in 2024 for the first time, and moved lines fell to 3.8% by 2026 ([GitClear](https://gitclear.com/the_ai_code_quality_maintainability_gap); vendor data).

### F. Nobody can explain the app (comprehension or cognitive debt). **We address this indirectly.** Pages give a map, but they don't create understanding.
- "I no longer have a firm mental model of what they can do and how they work" ([Willison, Feb 2026](https://simonwillison.net/2026/Feb/15/cognitive-debt/))
- "after a few sessions, I have no idea how the pieces actually fit together." ([Archaic AI, Product Hunt, about Mar 2026](https://www.producthunt.com/p/undefined/how-do-you-keep-track-of-what-your-ai-agent-actually-built))
- "I'd blindly approve a PR, only to spend hours later trying to figure out how it works and failing to fix bugs." ([grzelazny, HN, Mar 2026](https://news.ycombinator.com/item?id=47265556))
- "The code is unreadable at this point, too many flags and functions all over the place." ([tibi_diablo, OpenAI forum, Feb 2026](https://community.openai.com/t/when-vibe-coding-turns-into-an-unfixable-mess/1374390))

### G. User-facing text and backlogs lie: help, FAQ, pricing copy. **Our tool catches this. It is rarely discussed, which makes it a differentiator.**
- One founder listed "text still promising a feature we removed, an old pricing claim in the FAQ" as problems that were not code bugs (Siarhei Hamanovich, [Product Hunt](https://www.producthunt.com/p/vibecoding/vibe-coding-version-one-is-basically-solved-what-s-your-month-two-experience-2)).
- **Evidence is thin.** This was the only first-hand mention I found. Almost all drift talk is about *agent inputs*; almost none is about *product truth*: help text, settings, backlogs, whether the build is the right build.

### H. Docs treated as truth can be wrong too: obsolete decisions get over-applied. **We partly address this** with superseded and dropped statuses. It is also a risk for us.
- Agents "fight tooth and nail to apply an accepted decision even when it is obsolete." ([Duncan Davidson, O'Reilly Radar, Oct 2026](https://oreilly.com/radar/coding-agents-love-decision-records/))
- An agent worked for two weeks from a wrong "consolidated canonical architecture" doc while the originals sat in /deprecated/ ([claude-code #56404](https://github.com/anthropics/claude-code/issues/56404)).
- "Don't keep "decision" documents (these are probably the worst)." ([kaydub, HN, Oct 2026](https://news.ycombinator.com/item?id=49959080))

### I. Bloat: context files grow until they hurt. **Not addressed. Our pages add files, so this is a risk.**
- "Your coding agent's configuration has a half-life." … "You wanted a short decision guide. You built a knowledge base." ([Osmani, Aug 2026](https://addyosmani.com/blog/audit-your-agent-files/))
- **Evidence:**
  - Context files tended to *reduce* task success and raised cost by more than 20% ([arXiv 2602.11988](https://arxiv.org/html/2602.11988)).
  - Context files "evolve like configuration code through frequent, small additions" ([Agent READMEs study, 2,303 files](https://arxiv.org/abs/2511.12884)).

---

## 3. What people do about it now, and how they complain about it

| Workaround | Complaint |
|---|---|
| **CLAUDE.md, AGENTS.md, rules files** (kept by hand, sometimes audited with `/doctor`) | They go stale and grow. People say "I'm ripping those out now… they add little to zero value" ([kaydub](https://news.ycombinator.com/item?id=49960067)) and "big memory/doc systems that quickly go stale and are at best useless" (JohnBooty, [same thread](https://news.ycombinator.com/item?id=49959080)). |
| **Memory banks and auto-memory** (Cline-style projectbrief and activeContext files, Claude auto memory, RAG memory plugins) | "the codebase changes every day; so how accurate is each of the 500 snippets about authentication?" ([Kevin Liao, Oct 2026](https://liao.gg/blog/agents-dont-need-memory); 290+ points on HN). Liao's rule is "Facts should be rewritten when truth changes. No appending." |
| **Ask the agent to keep the docs updated** | Split opinion. One side says "it's the agents' job to keep it up-to-date" ([crazygringo](https://news.ycombinator.com/item?id=49954589)). The other says "if you're having agents maintain these files they WILL hallucinate" ([kaydub](https://news.ycombinator.com/item?id=49959080)). |
| **ADRs and decision logs** | Agents over-apply obsolete ones (Davidson, above). |
| **Spec-driven development** (Spec Kit, Kiro, OpenSpec, BMAD) | Specs drift and people call it waterfall. Kiro's "cascade is unreliable". "Spec Kit offers no way to update a spec piece by piece", and "A community member built spec-kit-sync to detect drift" ([Godel Tech, May 2026](https://www.godeltech.com/change-propagation-sdds-central-unsolved-challenge/)). Another writer: "updating a separate document is unrewarded work that no sprint board tracks" ([dev.to, Jun 2026](https://dev.to/kunalsharda/spec-driven-development-with-ai-is-real-now-the-stale-spec-is-the-part-nobody-fixed-2001)). |
| **Keep files tiny and let the code speak** | Osmani's test is "can the agent find this by reading the code?" (via [Unblocked](https://getunblocked.com/blog/rules-file-rot/)). One add-on is a single sentence telling the agent the existing code wins over the file, which lifted code-following from 4.2% to 91.4% ([Xu & Wu](https://arxiv.org/abs/2610.30571)). The cost: intent and removed features still have no record, and one commenter notes the code alone "doesn't capture the intent or the rationale" ([chaostheory](https://news.ycombinator.com/item?id=49960067)). |
| **Drift linters and CI checks (our direct competitors)** | agents-lint ([Show HN](https://news.ycombinator.com/item?id=47189930)), AgentLint ([Show HN](https://news.ycombinator.com/item?id=47676460)), [ctxharness](https://awesome.ecosyste.ms/projects/github.com%2Fflorianbruniaux%2Fctxharness), driftlint, pre-commit "generated inventories" ([mossrussell](https://dev.to/mossrussell/your-ai-agent-is-coding-against-fiction-how-i-fixed-doc-drift-with-a-pre-commit-hook-1acn)), and Lat.md with `lat check` for "code-spec drift" ([HN, 90 points, Mar 2026](https://news.ycombinator.com/item?id=47561496)). In that thread one person says "I created some CI jobs that diffs the docs against the codebase and flags drift" (caijia) and another: "Having a CI job that identifies places where the docs have drifted from the implementation seems pretty valuable." (tonyarkles). Most of these check **paths, symbol names and versions**. I found none that checks **asserted values**, removed-feature tripwires, or status lifecycles, which is our angle. |
| **Paid cleanup** | "Vibe coding cleanup" is now a service category, sold by agencies and on Fiverr ([Redwerk](https://redwerk.com/services/vibe-coding-cleanup/), [LITSLINK directory](https://litslink.com/blog/top-vibe-coding-cleanup-service-companies-in-the-us)). |

---

## 4. Does "de-spaghetti" resonate?

**Barely.** In HN comments since 2024 I found one relevant use: "I've now been directing it to de-spaghetti things when I spot good opportunities". The commenter was describing Claude duplicating near-identical components ([ewoodrich, Oct 2025](https://news.ycombinator.com/item?id=45728640)). The word "spaghetti" itself is common ("vibe-coded spaghetti" appears in [whazor](https://news.ycombinator.com/item?id=47261022), [vlovich123](https://news.ycombinator.com/item?id=47651658) and [tovej](https://news.ycombinator.com/item?id=46119286)).

People describe untangling with these words:
- "cleanup" ("vibe coding cleanup" as a service)
- "untangle"
- "refactor"
- "deslop" ([Convex](https://stack.convex.dev/how-to-deslop-your-code))
- "audit" ("vibe coding audit")
- "rescue"

**Caution.** Everyone who uses "spaghetti" means tangled *code structure*: duplication, flags everywhere, no architecture. Our tool fixes tangled *truth*: docs, help text and backlogs that disagree with the code. The name "de-spaghetti" would set up an expectation of refactoring. The language that matches what the tool actually does is "docs that lie", "stale", "drift", and "what we decided / what we removed".

---

## 5. Honest read

**Is the pain widely felt?** Yes, among heavy agent users, and it grew sharply through 2026. In 2025 it was mostly felt as "the agent forgets" (memory banks, .cursorrules). By 2026 it had turned into "the files we wrote to fix forgetting are now lying". That shift shows up in:
- dozens of dev.to posts
- several Show HN linters
- a Thoughtworks Radar "Caution" entry
- at least four arXiv papers quantifying it (23% of repos have stale references; 63% of AI PRs skip docs; agents follow a stale file about 90% of the time)

**Who feels it most:**
1. **Solo or very small builders in month 2+ of an AI-built app.** This is the Product Hunt and Indie Hackers "month two" crowd. They have the "I can't explain my own app" and "rule only in my head" pain. They are the most likely to have user-facing lies (help text, FAQ, pricing) and phantom features. This group matches our trial app best.
2. **Engineers on teams adopting AGENTS.md.** They feel the rules-file rot. They are skeptical of more markdown (kaydub's "explosion of markdown files"), so they would want something that *shrinks* trust in prose by checking it.
3. **Cleanup agencies and inheritors** of vibe-coded apps.

**What is crowded and what is open:**
- *Crowded:* "keep CLAUDE.md in sync", which vendors, linters and Anthropic's own `/doctor` all cover.
- *Open:*
  - checking *claims* (values, behaviours) rather than paths
  - tripwires for removed features
  - the planned / built / live / dropped / superseded lifecycle
  - catching *product-facing* drift: help text, backlog, settings with no reader, and whether the build is the build

  I saw almost no discussion of that last item. That could mean few people have noticed it yet, or that there is little demand. The evidence is too thin to tell which.

**Risks people will raise:**
- markdown bloat (cluster I)
- over-trusted decision docs (cluster H)
- "just make the code self-describing" (the minimal-files school)

**What I couldn't check:** Reddit, which is probably where the solo vibe-coder voice is loudest, was not accessible, so cluster F and cluster G are under-sampled.

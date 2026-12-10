# Landscape pass 1: what the category is called, and what sits near it

Researched 2026-12-07. GitHub star counts and last-push dates come from the GitHub API on that date. "Thin" means the evidence is only a package page, a README or a vendor's own claims.

## TL;DR

- **No single established name.** The closest academic and practice term is **spec-anchored** development ([Böckeler, martinfowler.com, Oct 2025](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html)), which is a sub-type of *spec-driven development*. Underneath it sit Martraire's **living documentation** and the requirements-management idea of **suspect links** ([Doorstop](https://github.com/doorstop-dev/doorstop/blob/main/docs/cli/validation.md)). The tool is a spec-anchored, living-documentation tool with traceability-style suspect links.
- **What a developer would type is "drift".** In 2026 almost every new neighbour has "drift" in its name or tagline: docdrift, spec-drift, driftlint, driftwatch, Doc-Sentinel, menard ("Stop doc drift"), Elastic's "Docs Drift" workflow. For agent files, the phrases are "context rot" and "your CLAUDE.md is lying". This is evidence from tool naming only. I found no search-volume data.
- **The nearest neighbours are all from 2026 and tiny:** [axiom-graph](https://github.com/ddpoe/axiom-graph) (hash-based staleness over a code/doc graph), [grund](https://github.com/agent-grounds/grund) (cited spec IDs plus *checked values*), [menard](https://pypi.org/project/menard/) (code-to-doc-section links plus protected literals), [archgate](https://github.com/archgate/cli) (ADRs with executable rules), and [driftlint](https://github.com/alifurkangokce/driftlint) (CLAUDE.md/AGENTS.md claim linter). None has more than about 80 stars.
- **Facts checked against code constants:** grund is the only project I found designing this, as a post-1.0, still-open ticket. **Tombstones that warn if removed code returns:** I found no docs tool that does this. The closest analogues are banned-API analyzers and project-specific "tombstone tests" (which some projects explicitly ban).

---

## 1. Terms of art

| Term | Definition (short) | Where it's used | Fit to this tool |
|---|---|---|---|
| **Spec-driven development (SDD)** | Write a spec before coding with AI, and make it the source of truth for both human and agent. Böckeler splits it into **spec-first** (spec for one task), **spec-anchored** (spec kept and maintained alongside the feature), and **spec-as-source** (humans edit only the spec) ([Böckeler](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html)) | spec-kit, OpenSpec, Kiro, Tessl, cc-sdd, Augment Intent | **Spec-anchored is the closest single label.** Böckeler judged Kiro and spec-kit to be effectively spec-first, and only Tessl to be aspiring to spec-anchored. |
| **Living documentation** | Documentation that stays in step with the code because it is derived from, or checked against, the code. Its four principles are *reliable, low-effort, collaborative, insightful*. "Knowledge augmentation" means putting missing knowledge into the code's own artifacts ([Pearson](https://www.pearson.com/en-us/subject-catalog/p/living-documentation-continuous-knowledge-sharing-by-design/P200000009531/9780134689326), [InfoQ review](https://www.infoq.com/articles/book-review-living-documentation/), [Hilton](https://hilton.org.uk/blog/knowledge-augmentation)) | DDD/BDD community, Concordion's tagline | Strong philosophical fit. Martraire prefers annotations in code over sidecar files, and this tool uses sidecar pages. |
| **Requirements traceability / suspect links** | Links between requirement items carry a fingerprint (hash) of the parent. When the parent changes, the link is flagged *suspect* until someone clears it ([Doorstop docs](https://github.com/doorstop-dev/doorstop/blob/main/docs/cli/validation.md)) | Doorstop, StrictDoc, sphinx-needs, MagicDraw ([fingerprint "track" stereotype](https://docs.nomagic.com/x/GxMmC)) | The "changed since stamped" content hash is exactly a **suspect link**, pointed at code rather than at another requirement. |
| **Docs-as-code** | Docs written in plain text, versioned in git, reviewed and built in CI like code ([Write the Docs](https://www.writethedocs.org/guide/docs-as-code/)) | Tech-writing community | Precondition, not the category |
| **Docs as tests** | Treat doc content as test cases run against the product ([Doc Detective](https://github.com/doc-detective/doc-detective), [FOSDEM 2025 talk](https://fosdem.org/2025/events/attachments/fosdem-2025-4928-no-more-broken-docs-keep-docs-accurate-with-doc-detective/slides/236843/Docs_as_T_Id5UDCU.pdf)) | Coined by Manny Silva | The "facts" feature is docs-as-tests aimed at source code rather than a running UI. |
| **Executable specifications / Specification by Example** | Requirements written as examples that run as tests ([Fowler bliki](https://martinfowler.com/bliki/SpecificationByExample.html)) | Cucumber, [Concordion](https://github.com/concordion/concordion) | Related in spirit. The tool's facts are structural checks, not behavioural examples. |
| **Doc tests** | Code examples inside documentation that are executed as tests ([Python doctest](https://docs.python.org/3/library/doctest.html), [Rust doc tests](https://doc.rust-lang.org/rustdoc/write-documentation/documentation-tests.html)) | Language toolchains | Narrower: covers examples only |
| **Documentation drift / outdated documentation detection** | Detecting docs that refer to code elements that no longer exist or have changed ([Tan, Wagner & Treude, EMSE 2023](https://arxiv.org/abs/2212.01479); [GitHub Action paper](https://arxiv.org/abs/2307.04291)) | Research, and most 2026 tools | **The most likely search term.** |
| **Architecture Decision Records (ADR)** | Short records of one decision each, with status ([Nygard 2011](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions)) | adr-tools, log4brains, MADR, archgate | The tool's pages with status superseded/dropped are ADR-shaped. |
| **Architectural fitness function** | "An objective integrity check" on an architectural characteristic, automated and continual ([Thoughtworks Radar](https://www.thoughtworks.com/radar/techniques/architectural-fitness-function), [Building Evolutionary Architectures ch. 2](https://oreilly.com/library/view/building-evolutionary-architectures/9781491986356/ch02.html)) | Thoughtworks, evolutionary architecture | The tool's facts are effectively small fitness functions declared inside docs. |
| **Architecture conformance / linting** | Rules about structure asserted as tests or lint ([ArchUnit](https://github.com/TNG/ArchUnit), [dependency-cruiser](https://github.com/sverweij/dependency-cruiser), [import-linter](https://github.com/import-linter/import-linter), [tach](https://github.com/tach-org/tach)) | Language ecosystems | Same check-in-CI posture, but those tools hold no prose. |
| **Design by contract** | Pre/postconditions and invariants in code ([Wikipedia](https://en.wikipedia.org/wiki/Design_by_contract)) | Eiffel, assertion libraries | Distant: the contract lives in code, not in docs |
| **Context engineering** | "Strategies for curating and maintaining the optimal set of tokens" during inference ([Anthropic](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)) | Agent builders, Tessl ("control plane for agent context") | Describes the slice-packing brief feature and the CLAUDE.md rules. This is the buyer-side vocabulary. |
| **Memory bank** | A fixed set of markdown files (projectbrief, activeContext, progress…) that the agent reads every session and updates on command ([Cline docs](https://docs.cline.bot/features/memory-bank)) | Cline, Roo, many forks | Same audience, but with no checking at all |
| **Context rot / context-file linting** | Agent instruction files decaying as the code moves ([driftlint](https://github.com/alifurkangokce/driftlint), [agents-lint](https://github.com/giacomo/agents-lint), [ctxlint](https://github.com/YawLabs/ctxlint)) | 2026 AGENTS.md tooling | The newest and fastest-growing label |
| **"Code-coupled documentation"** | Not an established term. A search found no tool or paper using the exact phrase. | none found | Avoid it as a headline term. |
| **Continuous documentation** | Swimm's original framing (2021 to 2023) ([The New Stack](https://thenewstack.io/swimm-helps-new-dev-hires-stay-afloat-with-continuous-documentation/)), now used by DeepDocs ([Show HN](https://hnews-reader.vercel.app/new/44582890), thin) | Vendors | A marketing term |

**Closest fit:** spec-anchored living documentation with suspect-link (hash) traceability and doc-embedded fitness checks. **What people search for:** "documentation drift" or "doc drift", "stale docs CI", "AGENTS.md / CLAUDE.md drift" or "context rot", and "spec-driven development".

---

## 2. Nearby products not already reviewed

The staleness signal is what each tool uses to decide that docs are stale.

| Tool | What it does | Staleness signal | OSS? | Traction | They do, this tool doesn't / This tool does, they don't |
|---|---|---|---|---|---|
| **[axiom-graph](https://github.com/ddpoe/axiom-graph)** (PyPI 3.2.0, Dec 2026) | Indexes code, docs and tests into one SQLite graph. Flags doc sections and tests whose linked functions changed. Has an MCP server and a dashboard. | **Hashes** per function body and docstring, propagated along links. "Editing is not verification": only `mark-clean` clears staleness ([staleness docs](https://axiom-graph.readthedocs.io/en/latest/guide/concepts/staleness.html)) | MIT | 1 star, pushed 2026-12-01 | Function-level granularity, transitive staleness, MCP / No value facts, tombstones, status lifecycle or coverage-of-undescribed-code. **The closest mechanism to "changed since stamped".** |
| **[grund](https://github.com/agent-grounds/grund)** (Rust) | Spec IDs (`§FS-login.format.1`) cited from code. `grund check` fails on bad citations. Layered kinds (GOAL/FS/AR/DF/DA). Writes a managed block into AGENTS.md. | **Links/citations** resolve or don't. **Values** in prose are checked against one declared value ([FS-values](https://github.com/agent-grounds/grund/blob/main/docs/functional-spec/FS-values.md)) | MIT | 4 stars, pushed 2026-12-06 | Code-to-spec citations, section-level addressing, a typed citation-rule schema / No content hashes or tombstones yet. **This is the closest overall concept.** |
| **[menard](https://pypi.org/project/menard/)** | A pre-commit hook. A `links.toml` maps code to doc *sections*, and it blocks commits where code changed but the linked section didn't. `donttouch` protects literals such as "Python 3.10+". It also reports coverage. | **git diff + explicit links**, section-aware | Apache-2.0 | 0 stars, pushed 2026-06-18 ([repo](https://github.com/nlebovits/menard)) | Commit-time blocking, embedding-based duplicate finder / Facts checked against *code values*, briefs, status lifecycle |
| **[archgate](https://github.com/archgate/cli)** | ADRs in `.archgate/adrs/` each with a companion `.rules.ts` executable check. Has Claude Code and Cursor plugins. | **Executable rules** per ADR (no hashing) | Apache-2.0 | 78 stars, pushed 2026-12-07 | Arbitrary TS rules, multi-registry distribution / Hash staleness, prose facts without code, briefs |
| **[driftlint](https://github.com/alifurkangokce/driftlint)** | Lints claims in CLAUDE.md, AGENTS.md, skills and Cursor rules: dead paths and commands, skill budget, CLAUDE↔AGENTS "twins" sync. Also audits Claude Code auto-memory and offers "Reviewed Memory" (propose → human approve → sync block). | Path and command **resolution**, mtime-vs-churn heuristic, optional **LLM** "narrative-claim" | MIT, zero deps | 62 stars, pushed 2026-10-13 | Load-budget checks, memory-dir audit, human approval queue / Design pages, hashes, facts, coverage |
| **[ctxlint](https://github.com/YawLabs/ctxlint)** | Lints context files and MCP configs against the codebase. Works as a CLI, CI step, pre-commit hook or MCP server. | Path, command and script **resolution** | MIT | 13 stars, pushed 2026-12-02 | MCP-config secrets, 16 agent formats / Everything design-side |
| **[agents-lint](https://github.com/giacomo/agents-lint)** | Stale paths, dead npm scripts, outdated framework patterns. Gives a score per file. | Resolution + pattern heuristics | MIT | 17 stars, pushed 2026-09-25 | Framework-deprecation hints / as above |
| **[driftwatch](https://github.com/abr4xas/driftwatch)** | "Dead context" finder | Thin: README not read | ? | 2 stars | — |
| **[docrot](https://github.com/dager23/docrot)** | Finds doc references to symbols, paths and commands that no longer resolve ([PyPI](https://pypi.org/project/docrot/)) | Resolution | ? | 2 stars | — |
| **[spec-drift](https://github.com/asmuelle/spec-drift)** (Rust) | README/AGENTS.md symbol claims, `cargo check` on examples, tests vs. documented capabilities, CI command refs ([docs.rs](https://docs.rs/crate/spec-drift/0.2.0)) | Deterministic rules, heuristics, opt-in **LLM** | ? | 0 stars | Checks examples compile; links tests to claims |
| **[docdrift/docwatcher](https://github.com/ayush698800/docwatcher)** | "AI-powered documentation rot detector" with a pre-commit hook | **LLM** | ? | 5 stars | — |
| **[Doc-Sentinel AI](https://github.com/reem-sab/doc-sentinel-ai)** | A GitHub Action that flags code/doc drift on each PR and posts corrected snippets (Gemini) | **LLM** | OSS | 24 stars | Auto-fix suggestions in PRs |
| **[Mintlify Autopilot](https://www.mintlify.com/blog/autopilot)** | Watches code repos and opens doc PRs, assigned to the code owner | **AI judgement** on diffs. Charges credits per PR ([docs](https://www.mintlify.com/docs/autopilot.md)) | Closed, Pro/Enterprise | Commercial | Writes the fix / No deterministic check |
| **DeepDocs** | GitHub app. `deepdocs.yml` lists the docs to keep synced, and it opens fix branches on commits ([DEV](https://dev.to/therealmrmumba/the-best-ai-powered-github-docs-tools-that-every-developer-should-know-aca)) | **AI** | Closed | Product Hunt listing ([PH](https://www.producthunt.com/products/deepdocs)). Thin: the site returned 403. | Writes the fix |
| **[Swimm](https://swimm.io/)** | Was code-coupled docs with Auto-sync. **Has now pivoted to "agentic modernization" of legacy and mainframe systems.** | Snippets, "smart tokens" and paths tracked through **git history**, with heuristics on change size. Unsyncable changes are flagged for humans ([2021 blog](https://swimm.io/blog/how-does-swimm-s-auto-sync-feature-work/), [docs](https://docs.swimm.io/features/keep-docs-updated-with-auto-sync)) | Closed | Commercial | Token-level references inside prose / Swimm says outright "we can't document a negative", so it has no tombstones. |
| **[Kiro](https://kiro.dev/)** specs and steering | requirements.md → design.md → tasks.md, plus steering files | **Manual** "Sync Files", or user-built hooks ([best practices](https://kiro.dev/docs/specs/best-practices/)) | Closed IDE | AWS | Generates specs / No code-side check |
| **[Tessl](https://tessl.io/)** | Started as spec-as-source (`GENERATED FROM SPEC - DO NOT EDIT`, specs 1:1 with files ([Böckeler](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html))). **Now** "control plane for agent context": skills, loops, registry, evals | Regeneration / evals | Closed | VC-funded | Library spec registry / Lightweight, local |
| **[Augment Intent](https://www.augmentcode.com/intent)** | "Living specs": agents write back to the spec when they finish, and an optional reviewer agent looks for spec/code divergence ([PH thread](https://www.producthunt.com/p/augment-code/intent-by-augment-code-is-spec-driven-multi-agent-development-the-next-step-after-the-ide)) | **Agent write-back + AI review** | Closed, macOS | Vendor claims only | Orchestration / Deterministic checks |
| **[Cline Memory Bank](https://docs.cline.bot/features/memory-bank)** | Fixed markdown files the agent reads every session and updates when told "update memory bank" | **None** | Prompt pattern | Widely copied | — / Every check this tool makes |
| **[GitHub Agentic Workflows](https://github.github.com/gh-aw/blog/2026-01-13-meet-the-workflows-documentation/)**: Daily Documentation Updater | A scheduled agent that opens doc PRs. GitHub reports 57 of 59 PRs merged. | **AI** | OSS workflows | GitHub Next | — |
| **[Elastic "Docs Drift"](https://elastic.github.io/ai-github-actions/workflows/gh-agent-workflows/docs-drift)** workflow | A scheduled agent that files issues for code changes that need docs | **AI** | OSS | Thin: the page 404'd on fetch, so this is from the search snippet only | — |
| **[DeepWiki](https://cognition.ai/blog/deepwiki)** / **[Google Code Wiki](https://developers.googleblog.com/pt-br/introducing-code-wiki-accelerating-your-code-understanding/)** | AI-generated, source-linked repo wikis with chat | **Regenerate** | Closed | Large | Zero authoring effort / The docs record *intent and decisions*, not just descriptions of the code |
| **[ruler](https://github.com/intellectronica/ruler)** / **[rulesync](https://github.com/dyoshikawa/rulesync)** | Write rules once and fan them out to every agent's config file | None (generation) | OSS | 3.0k / 1.7k stars | Multi-agent output formats / Checking |
| **[Packmind](https://github.com/PackmindHub/packmind)** | "Engineering playbook" turned into AI context and guardrails | Thin | OSS | 327 stars | Governance across repos |
| **[Context7](https://github.com/upstash/context7)** | Up-to-date *library* docs for agents | n/a | OSS | 66k stars | Third-party docs, not your own design |
| **[GitNexus](https://github.com/abhigyanpatwari/GitNexus)** | Code-intelligence knowledge graph | n/a (code only) | OSS | 49k stars | Graph queries / Prose intent |
| **[cog](https://github.com/nedbat/cog)**, **[MarkdownSnippets](https://github.com/SimonCropp/MarkdownSnippets)**, [embedme](https://github.com/zakhenry/embedme) | Generate doc fragments from code. `cog --check` fails CI if regenerating would change the file ([cog docs](https://cog.readthedocs.io/en/latest/running.html)) | **Regenerate and diff** | OSS | 409 / 251 / 237 stars | Doc text *derived* from code (so it can't drift) / Prose that *asserts* about code |
| **[Doc Detective](https://github.com/doc-detective/doc-detective)** | Runs doc procedures as tests against the live product | Execution | OSS | 140 stars | UI/API behaviour / Source-level facts |

Also noted, all thin: [kardo-core](https://docs.rs/kardo-core/0.5.0/src/kardo_core/git/coupling.rs.html) (doc-vs-code last-modified lag), [doc-sync-check](https://github.com/chetanbasuray/doc-sync-check) (JSDoc signature vs. markdown, AST-based), and [instruction-files](https://docs.rs/crate/instruction-files/0.3.0) (AGENTS/CLAUDE sync and staleness). **Sourcegraph Cody** is no longer a relevant individual tool: the Free and Pro tiers ended in July 2025 and Amp was spun out ([Sourcegraph blog](https://sourcegraph.com/blog/changes-to-cody-free-pro-and-enterprise-starter-plans), [spin-out](https://sourcegraph.com/blog/why-sourcegraph-and-amp-are-becoming-independent-companies)).

The tools already reviewed, one line each: **OpenSpec** (76.6k stars) and **spec-kit** (154k stars) are spec-first change workflows with no code-side checking. **Doorstop** and **StrictDoc** are traceability tools with fingerprinted suspect links. **sphinx-needs** is traceability inside Sphinx. **adr-tools** and **log4brains** handle ADR authoring and publishing. **repomix**, **gitingest**, **code2prompt** and **llms.txt** pack context with no notion of truth. **Backlog.md** is task markdown. **claude-plugin-sdd** is an SDD prompt pack.

**Patterns across the neighbours:**
1. The deterministic linters (driftlint, ctxlint, agents-lint, docrot) only check that *references resolve*: a path, command or symbol still exists. None checks that a *value* is still true.
2. The hash and link trackers (axiom-graph, menard, Doorstop) check that something changed, not what is true.
3. The AI bots (Mintlify, DeepDocs, gh-aw, Doc-Sentinel, Intent) judge and rewrite. They cost per run and are non-deterministic.

This tool combines (2) with typed facts. Grund is the only other project heading there.

---

## 3. Facts checked against code constants, and removed-feature tombstones

**Facts checked against code constants on every test run.** I searched hard: an extended search, PyPI, crates.io and GitHub code search.
- **[grund](https://github.com/agent-grounds/grund/issues/1131)** has an open, explicitly *post-1.0, not-yet-implemented* design: "A spec states a number the code defines, and `grund check` fails when the two disagree". The example is `MAX_RETRIES = 5` declared in Rust while the doc says `3`. What ships today is checking prose values against JSON/YAML "value sources" ([FS-values](https://github.com/agent-grounds/grund/blob/main/docs/functional-spec/FS-values.md)). **This is the only reusable tool I found that targets this exact feature.**
- **[menard](https://pypi.org/project/menard/) `donttouch`** protects literal text *in docs* (warning on "Python 3.10+" → "3.9+"), but does not compare it with code.
- Many **one-off project scripts** do this, for example [PaperCircuits #34](https://github.com/zacharyelston/PaperCircuits/issues/34) (a pytest that names any mismatched constant) and [triage-iq PR #205](https://github.com/gaurav-gandhi-2411/triage-iq/pull/205) (README numbers re-read from their sources). These show the need exists, but nobody has packaged it.
- **cog / MarkdownSnippets** solve the same problem the other way round: they *generate* the number into the doc so it can't disagree. That is a real alternative design to mention in positioning.
- LLM "narrative claim" checks exist (driftlint `--llm`, spec-drift opt-in), but they are not deterministic.

**Removed-feature tombstones that warn if the old code comes back.** **I did not find this in any documentation or spec tool.** The nearest things:
- **Banned-API analyzers**, for example Roslyn's [BannedApiAnalyzers / RS0030](https://github.com/dotnet/roslyn-analyzers/blob/main/src/Microsoft.CodeAnalysis.BannedApiAnalyzers/Microsoft.CodeAnalysis.BannedApiAnalyzers.md). SSW's guidance is literally titled "[use BannedApiAnalyzers to prevent unwanted APIs creeping back in](https://www.ssw.com.au/rules/use-banned-api-analyzers)". ESLint `no-restricted-syntax`/`-imports` and archgate rules can do the same job, but they hold no "why" record tied to a decision page.
- **Compile-time API tombstones** for removed exports: [Sanity PR #16525](https://github.com/sanity-io/sanity/pull/16525), which adds a CI check that no removal ships without one, and [Runic SDK PR #710](https://github.com/Runic-Artifex/runic-sdk/pull/710).
- **Counter-evidence:** some agent-heavy repos *ban* "tombstone tests" or "reintroduction guards" as noise ([arthexis PR #76](https://github.com/arthexis/arthexis/pull/76), [onton PR #422](https://github.com/flowglad/onton/pull/422)). This objection should be addressed directly, for example by keeping tombstones as warnings tied to a dropped page rather than as failing tests.
- Swimm states the gap itself: "we can't document a negative" ([blog](https://swimm.io/blog/how-does-swimm-s-auto-sync-feature-work/)).

The combination of a status lifecycle (dropped/superseded), the old code's text kept on the page, and a warning when it reappears looks unclaimed, as far as these searches could find.

---

## 4. Taglines from the nearest tools

1. "Your CLAUDE.md is lying to your agent." [driftlint](https://github.com/alifurkangokce/driftlint)
2. "Finds the claims in your CLAUDE.md / AGENTS.md / skills that your code no longer supports. Zero-config, no API key." [driftlint repo](https://github.com/alifurkangokce/driftlint)
3. "Your AGENTS.md is probably lying." [agents-lint](https://github.com/giacomo/agents-lint)
4. "Lint your AI agent context files (CLAUDE.md, AGENTS.md, etc.) against your codebase" [ctxlint](https://github.com/YawLabs/ctxlint)
5. "knip finds dead code. driftwatch finds dead context." [driftwatch](https://github.com/abr4xas/driftwatch)
6. "Stop doc drift." [menard](https://github.com/nlebovits/menard)
7. "Keep code and documentation in sync with centralized linking and section-aware staleness detection" [menard PyPI](https://pypi.org/project/menard/)
8. "Keep your agents grounded — docs, values, and code as one knowledge graph, checked on every commit." [grund](https://github.com/agent-grounds/grund)
9. "Project knowledge indexer for AI agents — scans code, tracks documentation staleness, and serves a knowledge graph to AI agents via MCP" [axiom-graph](https://github.com/ddpoe/axiom-graph)
10. "Enforce Architecture Decision Records as executable rules — for both humans and AI agents" [archgate](https://github.com/archgate/cli)
11. "Deterministic doc-to-code drift checker" [docrot](https://pypi.org/project/docrot/)
12. "Semantic coherence analysis between specification and implementation for Rust projects." [spec-drift](https://docs.rs/crate/spec-drift/0.2.0)
13. "Detect and fix stale documentation before it reaches your next commit." [docdrift](https://pypi.org/project/docdrift/)
14. "Autopilot: Always-on agent for self-updating docs" [Mintlify](https://www.mintlify.com/blog/autopilot)
15. "Fix your outdated docs on autopilot" (DeepDocs, from the Product Hunt listing; thin) [PH](https://www.producthunt.com/products/deepdocs)
16. "Spec-driven development (SDD) for AI coding assistants." [OpenSpec](https://github.com/Fission-AI/OpenSpec)
17. "Toolkit to help you get started with SDD or any other process!" [spec-kit](https://github.com/github/spec-kit)
18. "Ship quality software" / "Set your intent and provide context." [Kiro](https://kiro.dev/)
19. "Build your software factory, one skill at a time" / "Your control plane for agent context" [Tessl](https://tessl.io/)
20. "Agentic modernization, delivered" (Swimm, post-pivot) [swimm.io](https://swimm.io/)
21. "AGENTS.md — a simple, open format for guiding coding agents" [agents.md](https://github.com/agentsmd/agents.md)
22. "Ruler — apply the same rules to all coding agents" [ruler](https://github.com/intellectronica/ruler)
23. "Packmind seamlessly captures your engineering playbook and turns it into AI context, guardrails, and governance." [Packmind](https://github.com/PackmindHub/packmind)
24. "Up-to-date docs for AI agents" [Context7](https://github.com/upstash/context7)
25. "Requirements management using version control." [Doorstop](https://github.com/doorstop-dev/doorstop)
26. "A Java architecture test library, to specify and assert architecture rules in plain Java" [ArchUnit](https://github.com/TNG/ArchUnit)
27. "Lint your Python architecture." [import-linter](https://github.com/import-linter/import-linter)

**Phrasing trends:** the agent-file linters lead with *"lying"*, the 2026 deterministic tools lead with *"drift"* and *"grounded"*, the AI bots with *"autopilot / self-updating"*, and the SDD tools with *"spec-driven"*. Nobody leads with "living documentation" or "traceability", even though those are the closest older terms.

## Evidence caveats
- Most close neighbours are under a year old with fewer than 100 stars. Their behaviour is taken from READMEs, not from running them.
- I could not fetch DeepDocs' site (403) or Elastic's Docs Drift page (404). Those rows rely on third-party listings or search snippets.
- driftlint cites an "ETH Zurich evaluation" ([arXiv 2601.20404](https://arxiv.org/abs/2601.20404)) as showing that auto-generated context files reduce success. The abstract I fetched reports something different: AGENTS.md presence was associated with lower runtime. Don't reuse that citation without reading the paper.

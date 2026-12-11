---
id: decision-use-before-posting
title: "Decision: use it on my own projects before posting; the thesis is keeping docs accurate as you go"
status: live
summary: Paul holds off the Reddit post and runs specdoctor's hooks in his own repos first. The thesis is upkeep, not "docs help"; the public trials measured stale vs accurate docs, not upkeep.
type: decision
---
> "I think my thesis is accurate docs make agents more accurate and faster and cost fewer tokens then stale docs. I don't think
> that needs data backed validation." ... "My thesis is that specdoctor does this for you ongoing rather than all at the end. And
> it does so in a way that doesn't cost you much more tokens or time. I think if the hooks cost more in time they might be worth
> loosening to turning off" (Paul, 11 Dec 2026, in chat)

> "I think I'll try and use it and hold off on the Reddit post and that also means our test with fastify and X were measuring the
> wrong things" (Paul, 11 Dec 2026, in chat)

What follows:
- No posting yet. Hooks go on in Paul's own repos (level `block`; loosen to `warn` or `observe` if they cost more than they catch).
- What to watch: slower session starts; how often the agent is sent back to re-read pages; whether those re-reads catch real drift.
- The trials in `docs/trial/` stay as evidence for half 1 (accurate vs stale docs). They do not test upkeep. A test that would:
  replay months of real commits with pages kept by specdoctor vs pages left alone, then ask the same questions of both.
- Named risks: an AI review after each commit may do the job as well; the page shape may not be the best way to organise docs.

Claude's view, asked for (same day):
- Stale docs mostly cost correctness, not tokens (x-algorithm: same tokens, wrong answers). Token savings come from short pages.
- Upkeep as you go also pays for code that gets thrown away: keep pages for settled parts, light or none for experiments.
- Weakest part: stamps record that an agent said it re-read a page, and can become a ritual. Facts and boundaries can't. Watch
  whether re-reads ever change a page; if rarely, that's the ritual.
- Best long-term shape is likely both: specdoctor picks which pages an AI review should look at.

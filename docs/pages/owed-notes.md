---
id: owed-notes
title: "Owed notes: the change and the lines it touches; unlikely pages stamped at stop"
status: built
summary: An edit that leaves a page owed sends the changed lines and only the page lines that mention them; Stop blocks only for likely or unknown pages and stamps unlikely ones.
area: agent
links: [decision-owed-that-means-something@6ccd55df, owed-relevance@1eb5e702, hooks@6308a1fb]
code: [lib/hooks.mjs#owedNote@1e2cd4b8, lib/hooks.mjs#owedNow@debf49de, lib/relevance.mjs#hunkLines@919866c3, lib/relevance.mjs#pageLinesFor@69d36fd7]
---
At PostToolUse an edit leaves a page owed only when a stamp of the page on that file no longer matches (a comment or formatting
edit leaves nothing owed). The note follows the verdict of [[owed-relevance]]:

- `likely`: the changed lines as `- old` / `+ new` (up to 20), then only the page lines that name the overlapping terms (file line
  numbers, at most 8), then "if these lines are still true, `specdoc stamp <id>`; if not, fix them first", and suggested facts
  ([[prose-to-facts]]). The whole page is not sent.
- `unlikely`: one line; the page is stamped at stop if its facts pass.
- `unknown`: re-read the page (as before).

A note is sent once per page, verdict and terms in a session.

At Stop (levels `warn` and `block`, see [[hooks]]): `unlikely` pages are stamped (trail `stamp` events with `auto: true`, see
[[stamp-events]]) and listed in one line; a page whose facts fail is a `fail` item, never stamped. Only `likely`, `unknown` and
failing pages, new unclaimed files and open comments send the agent back. With nothing else to report, the line is a message to
the person. At `observe` nothing is stamped.

```facts
lib/relevance.mjs: HUNK_LINES = 20
lib/relevance.mjs#pageLinesFor: has "max = 8"
lib/hooks.mjs#stop: has "const auto = level === 'observe' ? [] : owed.filter((o) => o.verdict === 'unlikely').map((o) => o.page);"
lib/hooks.mjs#stop: has "stamped automatically (the change names nothing they state)"
lib/hooks.mjs#fileNotes: has "const key = `note:${page.id}:${v.verdict}:${v.terms.join(',')}`;"
```

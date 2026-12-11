---
id: decision-cheap-rereads
title: "Decision: make \"owed a re-read\" rare, specific and cheap"
status: live
summary: Paul approved (11 Dec 2026) code-aware stamps, a relevance verdict per owed page, targeted hook notes, auto-stamp of unlikely pages at stop, stamp events that say whether the page changed, and a sketch status.
type: decision
---
> Goal approved by Paul to build on 11 Dec 2026 (relayed in the task brief): make "this page is owed a re-read" rare, specific
> and cheap, so agents don't learn to re-stamp without reading (a ritual) and don't burn tokens re-reading whole pages.

It answers the weakest part named in [[decision-use-before-posting]]: stamps can become a ritual. What follows:

- Comment and formatting edits never make a page owed ([[code-stamps]]); old stamps stay fresh on upgrade.
- Each owed page gets a verdict, `likely`, `unlikely` or `unknown`, from what changed and what the page states ([[owed-relevance]]).
- The hooks send a short note (the change and only the page lines it touches), block at stop only for `likely`/`unknown`, and
  stamp `unlikely` pages themselves when their facts pass ([[owed-notes]]); a stated number or name that changed comes with a
  suggested fact ([[prose-to-facts]]).
- Stamp events record whether the page body changed, so "re-reads that never change a page" can be counted ([[stamp-events]]).
- `status: sketch` for code still churning: claimed, never owed ([[sketch-status]]).

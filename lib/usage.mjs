// specdoctor: which pages earn their keep. `usage` reports the counters lib/trail.mjs keeps in .specdoctor/usage.json; `prune`
// suggests pages to drop (never delivered nor owed for N days) and pages to merge (small, same area, read together or side by side).
// Read-only: nothing here changes a page.

import path from 'node:path';
import { ACTIVE, GONE, countWords, stripHistory, stripFacts, splitAnchor } from '../specdoc.mjs';
import { areaOf } from './project.mjs';
import { readUsage } from './usage-counts.mjs';

const DAY = 86400000;
export const PRUNE_DAYS = 42; // default --days: six weeks without a delivery or an owed edit
export const SMALL_WORDS = 150; // a page this short is a merge candidate; two together stay under MERGED_WORDS
export const MERGED_WORDS = 300;
export const RITUAL_MIN = 10; // overview names unchanged re-stamps once there are this many known stamps...
export const RITUAL_SHARE = 0.6; // ...and at least this share of them changed nothing

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const days = (from, now) => Math.floor((now - Date.parse(from)) / DAY);
const files = (p) => p.code.map((c) => splitAnchor(c).file.replace(/\/$/, ''));
export const pageWords = (p) => countWords(stripFacts(stripHistory(p.body)));

// The page's area: its `area:` header, else the area of the first file it claims.
function pageArea(p, model) {
  if (typeof p.fields?.area === 'string' && p.fields.area) return p.fields.area;
  for (const f of files(p)) { const a = areaOf(f, model.areas); if (a) return a.name; }
  return null;
}

// Totals over the counters: { since, days, sessions, stamps, known, unchanged, changed, auto }.
export function usageSummary(u, now = Date.now()) {
  const all = Object.values(u.pages);
  const sum = (k) => all.reduce((n, p) => n + (p[k] || 0), 0);
  const unchanged = sum('unchanged'), changed = sum('changed');
  return { since: u.since, days: u.since ? days(u.since, now) : 0, events: u.events, sessions: Object.keys(u.sessions).length, stamps: sum('stamps'), known: unchanged + changed, unchanged, changed, auto: sum('auto') };
}

// The honest line: "re-stamps that changed nothing: 31 of 40", or why there is no number yet.
export function stampLine(s) {
  if (!s.stamps) return 'no stamps counted yet.';
  if (!s.known) return `${plural(s.stamps, 'stamp')} counted, none recorded whether the page changed.`;
  return `re-stamps that changed nothing: ${s.unchanged} of ${s.known}${s.known < s.stamps ? ` (${s.stamps - s.known} more did not record it)` : ''}${s.auto ? `; ${s.auto} automatic` : ''}.`;
}

// One row per page that claims code or has counts, most delivered first.
export function usageRows(model, u) {
  const rows = [];
  for (const p of model.pages.filter((q) => q.complete && q.id)) {
    const c = u.pages[p.id];
    if (!c && (!p.code.length || GONE.includes(p.status))) continue;
    rows.push({ id: p.id, status: p.status, delivered: 0, lastDelivered: null, owed: 0, lastOwed: null, stamps: 0, unchanged: 0, changed: 0, auto: 0, ...(c || {}) });
  }
  return rows.sort((a, b) => b.delivered - a.delivered || b.owed - a.owed || a.id.localeCompare(b.id));
}

// Prune suggestions: { days, counted (days of counters), enough, noCode, idle: [{ id, words, lastDelivered, lastOwed }],
// merge: [{ a, b, area, words, why, strength }] }.
export function pruneSuggestions(model, u = readUsage(model.projectRoot), { days: window = PRUNE_DAYS, now = Date.now(), max = 10 } = {}) {
  const live = model.pages.filter((p) => p.complete && p.id && ACTIVE.includes(p.status));
  const counted = u.since ? days(u.since, now) : 0;
  const enough = counted >= window;
  const cutoff = now - window * DAY;
  const recent = (t) => t && Date.parse(t) >= cutoff;
  const rootRel = path.relative(model.projectRoot, model.root).replace(/\\/g, '/');
  const pageChanged = (p) => { const t = model.pageTimes.get(rootRel ? `${rootRel}/${p.file}` : p.file); return t && t * 1000 >= cutoff; };
  const idle = !enough ? [] : live.filter((p) => p.code.length && p.type !== 'decision').filter((p) => {
    const c = u.pages[p.id] || {};
    return !recent(c.lastDelivered) && !recent(c.lastOwed) && !pageChanged(p);
  }).map((p) => ({ id: p.id, words: pageWords(p), lastDelivered: u.pages[p.id]?.lastDelivered || null, lastOwed: u.pages[p.id]?.lastOwed || null }));

  // merge: small pages in one area, strongest reason first. Anchors in one big file are separate things on purpose: only the
  // same claim, or whole files side by side in one folder, count without co-reads.
  const small = live.filter((p) => p.type !== 'decision' && p.type !== 'area').map((p) => ({ p, words: pageWords(p), area: pageArea(p, model), files: files(p), whole: p.code.length > 0 && p.code.every((c) => !splitAnchor(c).anchor) }))
    .filter((x) => x.area && x.words < SMALL_WORDS);
  const merge = [];
  for (let i = 0; i < small.length; i++) {
    for (let j = i + 1; j < small.length; j++) {
      const x = small[i], y = small[j];
      if (x.area !== y.area || x.words + y.words >= MERGED_WORDS) continue;
      const key = x.p.id < y.p.id ? `${x.p.id}|${y.p.id}` : `${y.p.id}|${x.p.id}`;
      const both = u.pairs[key] || 0;
      const fewer = Math.min(u.pages[x.p.id]?.delivered || 0, u.pages[y.p.id]?.delivered || 0);
      let why = null, strength = 0;
      if (both >= 3 && fewer && both / fewer >= 0.6) { why = `delivered together in ${both} of ${fewer} sessions`; strength = 3; }
      else if (x.p.code.some((c) => y.p.code.includes(c))) { why = `both claim ${x.p.code.find((c) => y.p.code.includes(c))}`; strength = 2; }
      else if (x.whole && y.whole) {
        const dirs = new Set([...x.files, ...y.files].map((f) => path.posix.dirname(f)));
        if (dirs.size === 1) { why = `both claim files in ${[...dirs][0]}/`; strength = 1; }
      }
      if (why) merge.push({ a: x.p.id, b: y.p.id, area: x.area, words: x.words + y.words, why, strength });
    }
  }
  merge.sort((m, n) => n.strength - m.strength || m.words - n.words || m.a.localeCompare(n.a));
  return { days: window, counted, enough, noCode: live.filter((p) => !p.code.length).length, idle, merge: merge.slice(0, max), mergeCount: merge.length };
}

// The overview's one line, or '' when nothing matters: idle pages (once the counters are old enough) and a high unchanged share.
export function usageLine(model, tool = 'specdoc', now = Date.now()) {
  try {
    const u = readUsage(model.projectRoot);
    if (!u.since) return '';
    const parts = [];
    const pr = pruneSuggestions(model, u, { now });
    if (pr.idle.length) parts.push(`${plural(pr.idle.length, 'page')} not delivered or owed in ${pr.days} days (\`${tool} prune\`)`);
    const s = usageSummary(u, now);
    if (s.known >= RITUAL_MIN && s.unchanged / s.known >= RITUAL_SHARE) parts.push(`re-stamps that changed nothing: ${s.unchanged} of ${s.known} (\`${tool} usage\`)`);
    return parts.length ? `Usage: ${parts.join('; ')}.` : '';
  } catch { return ''; }
}

const when = (t, now) => (t ? `${days(t, now)}d ago` : '-');

// `usage` as text lines.
export function usageText(model, u, now = Date.now()) {
  const s = usageSummary(u, now);
  if (!u.since) return ['No usage counted yet: the counters fill as the Claude Code hooks run (init --hooks) and pages are stamped.'];
  const rows = usageRows(model, u);
  const head = ['page', 'delivered', 'last', 'owed', 'stamps', 'unchanged', 'auto'];
  const cells = rows.map((r) => [r.id, String(r.delivered), when(r.lastDelivered, now), String(r.owed), String(r.stamps), String(r.unchanged), String(r.auto)]);
  const w = head.map((h, i) => Math.max(h.length, ...cells.map((c) => c[i].length)));
  const line = (c) => c.map((v, i) => (i ? v.padStart(w[i]) : v.padEnd(w[i]))).join('  ');
  return [line(head), ...cells.map(line), '',
    `Counted since ${s.since.slice(0, 10)} (${plural(s.days, 'day')}, ${plural(s.events, 'event')}; ${plural(s.sessions, 'recent session')} remembered). ${stampLine(s)}`];
}

// `prune` as text lines.
export function pruneText(r, tool = 'specdoc') {
  const out = [];
  if (!r.enough) out.push(`Idle pages: not judged. The counters have run ${plural(r.counted, 'day')}; prune needs ${r.days} (--days N to change). Hooks on (\`${tool} init --hooks\`) fill them.`);
  else if (!r.idle.length) out.push(`Idle pages: none. Every page that claims code was delivered, owed or edited in the last ${r.days} days.`);
  else {
    out.push(`Idle pages (${r.idle.length}): built or live, claim code, not delivered, owed or edited in ${r.days} days. Drop, merge or keep on purpose:`);
    for (const x of r.idle) out.push(`  ${x.id}  ${x.words} words, last delivered ${x.lastDelivered ? x.lastDelivered.slice(0, 10) : 'never'}`);
  }
  if (r.noCode) out.push(`(${plural(r.noCode, 'page')} ${r.noCode === 1 ? 'claims' : 'claim'} no code, so the hooks never deliver them: not judged.)`);
  out.push('');
  if (!r.merge.length) out.push('Merge candidates: none.');
  else {
    out.push(`Merge candidates (${r.merge.length}${r.mergeCount > r.merge.length ? ` of ${r.mergeCount}` : ''}): small pages in one area; one page may read better.`);
    for (const m of r.merge) out.push(`  ${m.a} + ${m.b}  (${m.area}, ${m.words} words together): ${m.why}`);
  }
  out.push('', 'Suggestions only: nothing was changed.');
  return out;
}

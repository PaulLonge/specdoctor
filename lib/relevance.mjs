// specdoctor: is a change relevant to the page that claims it? For an entry changed since stamped, the code as it was when
// stamped (from git) is compared with the code now; the names and numbers on the changed lines are matched against what the
// page states. Verdict per page: likely (overlap, with the terms), unlikely (no overlap) or unknown (no git, no base, too big).
// Deterministic, no model call. Node built-ins only.

import fs from 'node:fs';
import path from 'node:path';
import { git, splitAnchor, anchorExtent, textStamps, readText, factLines, parseFact, evalFact, stripHistory, stripFacts, isFileRef, slash } from '../specdoc.mjs';
import { scanCode } from './codetext.mjs';

export const MAX_LINES = 400; // changed lines read per entry, each side
export const MAX_BYTES = 1024 * 1024; // a file bigger than this is not diffed: unknown
export const MAX_ENTRIES = 40; // entries analysed per run; the rest are unknown
export const HUNK_LINES = 20; // changed lines shown in a hook note
const RANK = { likely: 2, unknown: 1, unlikely: 0 };
const KEYWORDS = new Set(('const let var function return class export import from default async await new this true false null undefined ' +
  'if else for while do switch case break continue try catch finally throw typeof instanceof void delete yield static public private ' +
  'protected def self None True False and not lambda pass elif with fn pub mut impl struct enum use mod crate let match type interface ' +
  'package func range defer go string int bool char long double float the and for are was').split(' '));

// Names (3+ chars, not keywords) and numbers (not 0 or 1) in a stretch of text, as a Set.
export function terms(text) {
  const out = new Set();
  for (const m of String(text).matchAll(/[A-Za-z_$][\w$]*|\d[\d_,]*(?:\.\d+)?/g)) {
    let t = m[0];
    if (/^\d/.test(t)) { t = t.replace(/[_,]/g, ''); if (t !== '0' && t !== '1') out.add(t); }
    else if (t.length >= 3 && !KEYWORDS.has(t)) out.add(t);
  }
  return out;
}

// A name that looks like code in prose: snake_case, camelCase, CONSTANT, dotted.name or name( .
const CODEY = /\b[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+\b|\b[A-Za-z$]*_[\w$]*\b|\b[a-z]+[A-Z][\w$]*\b|\b[A-Z][A-Z0-9_]{2,}\b|\b[A-Za-z_$][\w$]*(?=\()/g;

// What a page states: { prose: Set (backticked terms, code-looking names and numbers in its summary and body), facts: Set }.
export function pageTerms(p) {
  const body = stripHistory(p.body || '');
  const prose = new Set(), facts = new Set();
  const text = `${p.summary || ''}\n${stripFacts(body)}`.replace(/\[\[[^\]]*\]\]/g, ' ').replace(/\]\([^)]*\)/g, ']');
  let fenced = false;
  for (const line of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) { fenced = !fenced; continue; }
    if (fenced) { for (const t of terms(line)) prose.add(t); continue; }
    for (const m of line.matchAll(/(`+)([^`\n]*?)\1/g)) for (const t of terms(m[2])) prose.add(t);
    const plain = line.replace(/(`+)[^`\n]*?\1/g, ' ');
    for (const m of plain.matchAll(CODEY)) for (const t of terms(m[0])) prose.add(t);
    for (const m of plain.matchAll(/\b\d[\d,_]*(?:\.\d+)?\b/g)) for (const t of terms(m[0])) prose.add(t);
  }
  for (const line of factLines(body)) for (const t of terms(line.replace(/^[^\s:]+:\s/, ''))) facts.add(t);
  return { prose, facts };
}

// The commit holding the code as it was when an entry was stamped (verified by its stamp when it can be), or null without git.
// Tried in turn: the page's last commit, the commit that wrote `target@stamp` into the page, HEAD. Verified bases are cached in
// .specdoctor/stamp-bases.json (a stamp in a page names one state of the code, so the answer never changes).
function baseFor(ctx, pageRel, e) {
  const key = `${pageRel}|${e.target}@${e.stamp}`;
  if (ctx.cache[key]) { const text = showAt(ctx, ctx.cache[key], e.target); if (text !== null) return { sha: ctx.cache[key], text, verified: true }; }
  // each candidate is asked for only when the ones before it did not verify (the pickaxe search is the slow one)
  const candidates = [
    () => ctx.memo(`last:${pageRel}`, () => git(ctx.projectRoot, 'log', '-1', '--format=%H', '--', pageRel)),
    () => git(ctx.projectRoot, 'log', '-1', '--format=%H', '-S', `${e.target}@${e.stamp}`, '--', pageRel),
    () => ctx.memo('head', () => git(ctx.projectRoot, 'rev-parse', 'HEAD')),
  ];
  const seen = new Set();
  let first = null;
  for (const ask of candidates) {
    const sha = ask()?.trim();
    if (!sha || seen.has(sha)) continue;
    seen.add(sha);
    const text = showAt(ctx, sha, e.target);
    if (text === null) continue;
    if (stampsOfText(text, e.target).includes(e.stamp)) { ctx.cache[key] = sha; ctx.dirty = true; return { sha, text, verified: true }; }
    first = first || { sha, text, verified: false };
  }
  return first;
}
const showAt = (ctx, sha, target) => ctx.memo(`show:${sha}:${splitAnchor(target).file}`, () => {
  const out = git(ctx.projectRoot, 'show', `${sha}:./${splitAnchor(target).file}`);
  return out === null || out.length > MAX_BYTES ? null : out.replace(/^﻿/, '').replace(/\r\n/g, '\n');
});
// The text an entry hashes: the whole file, or the anchor's extent. null when the anchor is not there.
function slice(text, target) {
  const { file, anchor } = splitAnchor(target);
  if (!anchor) return text;
  try { const x = anchorExtent(text, file, anchor); return x?.text ?? null; } catch { return null; }
}
const stampsOfText = (text, target) => { const s = slice(text, target); return s === null ? [] : textStamps(s, splitAnchor(target).file); };

// Lines of a text as [{ norm, raw }]: norm is the code on the line (comments gone, whitespace normalised) for code files, the
// trimmed line otherwise. Blank results are dropped.
function codeRows(text, file) {
  const raw = text.split('\n');
  const scan = scanCode(text, file);
  const norm = scan ? scan.lines : raw.map((l) => l.trim().replace(/\s+/g, ' '));
  return raw.map((r, i) => ({ norm: norm[i] || '', raw: r })).filter((x) => x.norm);
}

// The lines removed and added between two texts: common head and tail trimmed, then lines found on both sides dropped.
export function changedRows(before, after) {
  let a = 0;
  while (a < before.length && a < after.length && before[a].norm === after[a].norm) a++;
  let b = 0;
  while (b < before.length - a && b < after.length - a && before[before.length - 1 - b].norm === after[after.length - 1 - b].norm) b++;
  const old = before.slice(a, before.length - b), now = after.slice(a, after.length - b);
  const count = (rows) => { const m = new Map(); for (const r of rows) m.set(r.norm, (m.get(r.norm) || 0) + 1); return m; };
  const inOld = count(old), inNow = count(now);
  const keep = (rows, other) => rows.filter((r) => { const n = other.get(r.norm) || 0; if (n) { other.set(r.norm, n - 1); return false; } return true; });
  return { removed: keep(old, inNow).slice(0, MAX_LINES), added: keep(now, inOld).slice(0, MAX_LINES) };
}

// What the change is about: names and numbers on one side more often than on the other (`60` -> `100`, a name added to a
// list), plus the name each changed line declares or assigns (`MAX_REQUESTS` in `const MAX_REQUESTS = 100`).
export function changedTerms(removed, added) {
  const count = (rows) => { const m = new Map(); for (const r of rows) for (const t of terms(r.norm)) m.set(t, (m.get(t) || 0) + 1); return m; };
  const a = count(removed), b = count(added);
  const out = new Set([...a.keys(), ...b.keys()].filter((t) => a.get(t) !== b.get(t)));
  if (!out.size) return new Set([...a.keys(), ...b.keys()]); // only operators or punctuation changed (`<` -> `<=`): the line's names
  for (const r of [...removed, ...added]) {
    const m = /^(?:(?:export|pub|public|private|protected|static|final|async|default)\s+)*(?:const|let|var|function\*?|def|class|fn|func|type|interface|enum|struct)\s+([A-Za-z_$][\w$]*)/.exec(r.norm.trim())
      || /^([A-Za-z_$][\w$.]*)\s*(?::[^=]*)?(?:[+\-*/|&]?=(?!=)|:(?!:))/.exec(r.norm.trim());
    if (m) for (const t of terms(m[1].split('.').at(-1))) out.add(t);
  }
  return out;
}

// The verdict for one stale entry: { target, verdict, terms, removed, added, base? }.
function entryVerdict(ctx, p, e) {
  const unknown = (why) => ({ target: e.target, verdict: 'unknown', why, terms: [], removed: [], added: [] });
  if (e.key !== 'code' && !isFileRef(e.target)) return unknown('a linked page changed');
  if (!ctx.git) return unknown('no git');
  if (ctx.done >= MAX_ENTRIES) return unknown('too many changed entries');
  ctx.done++;
  const { file } = splitAnchor(e.target);
  const abs = path.resolve(ctx.projectRoot, file);
  let removed, added, sha = null;
  try {
    if (fs.statSync(abs).isDirectory()) {
      const ref = git(ctx.projectRoot, 'log', '-1', '--format=%H', '--', p.rel);
      const diff = ref && git(ctx.projectRoot, 'diff', '--no-color', '-U0', ref.trim(), '--', file);
      if (!diff) return unknown('no diff');
      sha = ref.trim();
      const rows = (sign) => diff.split('\n').filter((l) => l[0] === sign && !l.startsWith(sign.repeat(3))).map((l) => ({ norm: l.slice(1).trim(), raw: l.slice(1) })).filter((r) => r.norm);
      removed = rows('-').slice(0, MAX_LINES); added = rows('+').slice(0, MAX_LINES);
    } else {
      if (fs.statSync(abs).size > MAX_BYTES) return unknown('file too big');
      const base = baseFor(ctx, p.rel, e);
      if (!base) return unknown('not in git');
      sha = base.sha;
      const was = slice(base.text, e.target), now = slice(readText(abs), e.target);
      if (was === null || now === null) return unknown('anchor not found in the base');
      ({ removed, added } = changedRows(codeRows(was, file), codeRows(now, file)));
    }
  } catch { return unknown('unreadable'); }
  if (!removed.length && !added.length) return unknown('no changed lines found');
  const changed = changedTerms(removed, added);
  const pt = ctx.termsOf(p);
  const hits = [...changed].filter((t) => pt.prose.has(t) || pt.facts.has(t)).sort();
  return { target: e.target, verdict: hits.length ? 'likely' : 'unlikely', terms: hits, removed, added, base: sha };
}

// A context for verdicts in one run: git checked once, bases read from the disk cache. ctx.save() writes new ones (the hooks
// do; check and stale only read, so check never writes).
export function relevanceContext(projectRoot) {
  const cacheFile = path.join(projectRoot, '.specdoctor', 'stamp-bases.json');
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); } catch { /* none yet */ }
  const pageTermCache = new Map(), memo = new Map();
  const ctx = {
    memo: (key, fn) => { if (!memo.has(key)) memo.set(key, fn()); return memo.get(key); }, // git answers within one run
    projectRoot, cache, dirty: false, done: 0, git: git(projectRoot, 'rev-parse', '--show-prefix') !== null,
    termsOf: (p) => { if (!pageTermCache.has(p.id)) pageTermCache.set(p.id, pageTerms(p)); return pageTermCache.get(p.id); },
    save: () => {
      if (!ctx.dirty) return;
      try { fs.mkdirSync(path.dirname(cacheFile), { recursive: true }); fs.writeFileSync(cacheFile, JSON.stringify(cache)); } catch { /* best effort */ }
      ctx.dirty = false;
    },
  };
  return ctx;
}

// The verdict for a page's stale entries ({ key, target, stamp }): { verdict, terms, entries: [entry verdicts] }; the page's
// verdict is the strongest of its entries (likely, then unknown, then unlikely).
export function pageVerdict(ctx, p, stale) {
  const page = { ...p, rel: slash(path.relative(ctx.projectRoot, p.abs)) };
  const entries = stale.map((e) => entryVerdict(ctx, page, e));
  const verdict = entries.reduce((v, e) => (RANK[e.verdict] > RANK[v] ? e.verdict : v), 'unlikely');
  return { verdict, terms: [...new Set(entries.flatMap((e) => e.terms))].sort(), entries };
}

// The short note for a verdict in a message: "likely: A, B" / "unlikely" / "" (unknown says nothing new: go and look).
export const verdictNote = (v) => (v.verdict === 'likely' ? `likely: ${v.terms.slice(0, 6).join(', ')}${v.terms.length > 6 ? ', ...' : ''}` : v.verdict === 'unlikely' ? 'unlikely' : '');

// The changed lines of a verdict's entries, as `- old` / `+ new`, at most `max` lines.
export function hunkLines(v, max = HUNK_LINES) {
  const out = [];
  for (const e of v.entries) {
    if (!e.removed.length && !e.added.length) continue;
    if (v.entries.length > 1) out.push(`${e.target}:`);
    for (const r of e.removed) out.push(`- ${r.raw.trim()}`);
    for (const r of e.added) out.push(`+ ${r.raw.trim()}`);
  }
  return out.length > max ? [...out.slice(0, max), `(${out.length - max} more changed lines)`] : out;
}

// The page's own lines (file line numbers) that mention any of the terms: [{ n, text }], at most `max`.
export function pageLinesFor(p, words, max = 8) {
  if (!words.length) return [];
  const res = words.map((w) => new RegExp(`(^|[^\\w$])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w$])`));
  const out = [];
  let lines;
  try { lines = fs.readFileSync(p.abs, 'utf8').split(/\r?\n/); } catch { return []; }
  let header = 0;
  for (let i = 0; i < lines.length && out.length < max; i++) {
    if (lines[i].trim() === '---' && header < 2) { header++; continue; }
    if (header === 1 && !/^(summary|title)\s*:/.test(lines[i])) continue; // header: only title and summary state anything
    if (res.some((re) => re.test(lines[i]))) out.push({ n: i + 1, text: lines[i].length > 200 ? lines[i].slice(0, 197) + '...' : lines[i] });
  }
  return out;
}

// Fact lines to suggest for terms the page states in prose (not in a fact) that changed: `target: has "..."` quoting the new
// code line, kept only when the fact holds now. At most `max`.
export function suggestFacts(ctx, p, v, model = null, max = 2) {
  const pt = ctx.termsOf(p);
  const out = [];
  for (const e of v.entries) {
    for (const t of e.terms.filter((x) => pt.prose.has(x) && !pt.facts.has(x))) {
      if (out.length >= max) return out;
      const has = (r) => terms(r.norm).has(t);
      let row = e.added.find(has);
      if (!row) { const k = e.removed.findIndex(has); row = k >= 0 ? e.added[Math.min(k, e.added.length - 1)] : null; }
      if (!row) continue;
      const snippet = snippetOf(row.raw, t);
      if (!snippet) continue;
      const line = `${e.target}: has "${snippet.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
      const f = parseFact(line);
      let ok = false;
      try { ok = !!f && evalFact(f, ctx.projectRoot, model).ok; } catch { /* not provable */ }
      if (ok && !out.includes(line)) out.push(line);
    }
  }
  return out;
}

// A short piece of a code line around a term (the whole trimmed line when short): what a `has` fact can quote.
function snippetOf(raw, t) {
  let s = raw.trim().replace(/[;,{]\s*$/, '').trim();
  if (s.length <= 60) return s || null;
  const at = s.search(new RegExp(`(^|[^\\w$])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  if (at < 0) return null;
  let from = Math.max(0, at - 20), to = Math.min(s.length, at + t.length + 30);
  while (from > 0 && /\S/.test(s[from - 1]) && at - from < 30) from--;
  while (to < s.length && /\S/.test(s[to]) && to - at < 60) to++;
  return s.slice(from, to).trim() || null;
}

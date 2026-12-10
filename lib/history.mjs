// specdoctor: history samples (for the map's time slider) and "what this change touched" (changes since a base).
// Node built-ins only. Everything returns null outside git.

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseHeader, git, slash } from '../specdoc.mjs';
import { areaOf, codeFiles, claimsOf } from './project.mjs';

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69cd5ce8c3a2';
const PACK_MARK = '<!-- specdoc pack';
const hiddenPath = (rel) => rel.split('/').some((s) => s.startsWith('.') || s === 'node_modules');
const rootRelOf = (model) => slash(path.relative(model.projectRoot, model.root));
const inGit = (cwd) => git(cwd, 'rev-parse', '--is-inside-work-tree') !== null && git(cwd, 'rev-parse', '--verify', '-q', 'HEAD') !== null;

// ---------- history ----------

// Up to `n` commits spread evenly in time over `commits` ([{ sha, t }], oldest first); always the first and the last.
function pick(commits, n) {
  if (commits.length <= n) return commits;
  const t0 = commits[0].t, t1 = commits.at(-1).t;
  const chosen = new Set([0, commits.length - 1]);
  for (let k = 1; k < n - 1; k++) {
    const frac = k / (n - 1);
    if (t1 > t0) {
      const want = t0 + (t1 - t0) * frac;
      let i = 0; // the latest commit at or before the wanted time
      for (let j = 0; j < commits.length; j++) if (commits[j].t <= want) i = j;
      chosen.add(i);
    } else chosen.add(Math.round((commits.length - 1) * frac));
  }
  return [...chosen].sort((a, b) => a - b).map((i) => commits[i]);
}

// One `git cat-file --batch` for all blobs: Map sha -> text.
function readBlobs(cwd, shas) {
  const out = new Map();
  if (!shas.length) return out;
  const r = spawnSync('git', ['cat-file', '--batch'], { cwd, input: shas.join('\n') + '\n', windowsHide: true, maxBuffer: 512 * 1024 * 1024 });
  if (r.error || r.status !== 0) return out;
  const buf = r.stdout;
  let pos = 0;
  while (pos < buf.length) {
    const nl = buf.indexOf(10, pos);
    if (nl < 0) break;
    const [sha, type, size] = buf.toString('utf8', pos, nl).split(' ');
    if (type === 'missing' || size === undefined) { pos = nl + 1; continue; }
    const start = nl + 1, end = start + Number(size);
    if (type === 'blob') out.set(sha, buf.toString('utf8', start, end));
    pos = end + 1;
  }
  return out;
}

// The page header of a file's text: { id, status } or null (not a page: no header, no id, a saved pack).
function pageHeader(text) {
  if (text.replace(/^﻿/, '').startsWith(PACK_MARK)) return null;
  const res = parseHeader(text);
  const f = res.fields;
  return !res.error && typeof f.id === 'string' && f.id ? { id: f.id, status: typeof f.status === 'string' ? f.status : '' } : null;
}

// { samples: [{ sha, date, pages: { id: status }, areaFiles: { area: n }, pagesCount }], first, last } or null.
export function historySamples(model, { max = 24, budgetMs = 2500 } = {}) {
  const started = Date.now();
  const { projectRoot, areas, config } = model;
  if (!inGit(projectRoot)) return null;
  const rootRel = rootRelOf(model) || '.';
  const first = (git(projectRoot, 'log', '--reverse', '--format=%H', '--', rootRel) || '').split('\n').find(Boolean);
  if (!first) return null;
  const all = (git(projectRoot, 'log', '--reverse', '--format=%H %ct') || '').split('\n').filter(Boolean).map((l) => { const [sha, t] = l.split(' '); return { sha, t: Number(t) }; });
  const from = all.findIndex((c) => c.sha === first);
  const commits = from < 0 ? [] : all.slice(from);
  if (commits.length < 2) return null;
  const ignore = (config.mapIgnore || []).map((s) => s.replace(/\/?$/, '/'));

  // one ls-tree per sample (stop at the budget), then every page blob in one cat-file
  const trees = [];
  for (const c of pick(commits, max)) {
    if (trees.length >= 2 && Date.now() - started > budgetMs) break;
    const out = git(projectRoot, 'ls-tree', '-r', '-z', c.sha);
    if (out === null) continue;
    const files = [], pageBlobs = [];
    for (const e of out.split('\0').filter(Boolean)) {
      const tab = e.indexOf('\t');
      const [, type, blob] = e.slice(0, tab).split(' ');
      const rel = e.slice(tab + 1);
      if (type !== 'blob') continue;
      files.push(rel);
      if (rootRel === '.' || rel.startsWith(rootRel + '/')) {
        const inRoot = rootRel === '.' ? rel : rel.slice(rootRel.length + 1);
        if (inRoot.endsWith('.md') && !hiddenPath(inRoot) && inRoot !== 'INDEX.md' && !inRoot.startsWith('briefs/')) pageBlobs.push(blob);
      }
    }
    trees.push({ c, files, pageBlobs });
  }
  const text = readBlobs(projectRoot, [...new Set(trees.flatMap((t) => t.pageBlobs))]);
  const header = new Map();
  const samples = trees.map(({ c, files, pageBlobs }) => {
    const pages = {};
    for (const blob of pageBlobs) {
      if (!header.has(blob)) header.set(blob, text.has(blob) ? pageHeader(text.get(blob)) : null);
      const h = header.get(blob);
      if (h && !(h.id in pages)) pages[h.id] = h.status;
    }
    const areaFiles = Object.fromEntries(areas.map((a) => [a.name, 0]));
    for (const f of codeFiles(files)) {
      if (hiddenPath(f) || ignore.some((s) => f.startsWith(s))) continue;
      const a = areaOf(f, areas);
      if (a) areaFiles[a.name]++;
    }
    return { sha: c.sha.slice(0, 7), date: new Date(c.t * 1000).toISOString(), pages, areaFiles, pagesCount: Object.keys(pages).length };
  });
  if (samples.length < 2) return null;
  return { samples, first: samples[0].sha, last: samples.at(-1).sha };
}

// ---------- changes since a base ----------

const STATUS = (c) => (c === 'A' || c === 'D' || c === 'R' ? c : c === 'C' ? 'A' : 'M');

// { base, baseSha, files: [{ path, status: 'A'|'M'|'D'|'R', uncommitted }], pages: [ids claiming those files], pageFiles: [ids whose own .md changed] } or null.
// The base is the merge-base with the default branch (origin/HEAD, main, master); on that branch's tip, the last 10 commits.
export function changesSince(projectRoot, model, base = null) {
  if (!inGit(projectRoot)) return null;
  const head = git(projectRoot, 'rev-parse', 'HEAD').trim();
  let label = null, baseSha = null;
  const mergeBase = (ref) => (git(projectRoot, 'rev-parse', '--verify', '-q', `${ref}^{commit}`) === null ? null : (git(projectRoot, 'merge-base', 'HEAD', ref) || '').trim() || null);
  for (const ref of base ? [base] : ['origin/HEAD', 'main', 'master']) {
    const mb = mergeBase(ref);
    if (mb && (mb !== head || base)) { label = ref; baseSha = mb; break; }
  }
  if (!baseSha) { // on the default branch's tip (or none found): the last 10 commits
    label = 'last 10 commits';
    const n = Number((git(projectRoot, 'rev-list', '--count', 'HEAD') || '1').trim());
    baseSha = n > 1 ? (git(projectRoot, 'rev-parse', `HEAD~${Math.min(10, n - 1)}`) || '').trim() : null;
  }

  const files = new Map();
  const parts = (git(projectRoot, 'diff', '--name-status', '-z', '-M', '--relative', baseSha || EMPTY_TREE, 'HEAD') || '').split('\0').filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const code = parts[i][0];
    if (code === 'R' || code === 'C') { files.set(parts[i + 2], { path: parts[i + 2], status: STATUS(code), uncommitted: false }); i += 2; }
    else { files.set(parts[i + 1], { path: parts[i + 1], status: STATUS(code), uncommitted: false }); i += 1; }
  }

  const prefix = (git(projectRoot, 'rev-parse', '--show-prefix') || '').trim();
  const st = (git(projectRoot, 'status', '--porcelain', '-z', '--untracked-files=all') || '').split('\0').filter(Boolean);
  for (let i = 0; i < st.length; i++) {
    const xy = st[i].slice(0, 2);
    let p = st[i].slice(3);
    if (xy[0] === 'R' || xy[0] === 'C') i++; // the next entry is the old name
    if (!p.startsWith(prefix)) continue;
    p = p.slice(prefix.length);
    const code = xy === '??' ? 'A' : xy.includes('D') ? 'D' : xy.includes('R') ? 'R' : xy.includes('A') ? 'A' : 'M';
    const had = files.get(p);
    if (!had) files.set(p, { path: p, status: code, uncommitted: true });
    else {
      had.uncommitted = true;
      if (code === 'D') had.status = 'D';
      else if (had.status === 'D') had.status = 'M'; // deleted in a commit, back on disk
    }
  }
  const list = [...files.values()].filter((f) => !f.path.startsWith('.specdoctor/')).sort((a, b) => a.path.localeCompare(b.path));

  const pages = new Set(), pageFiles = new Set();
  const rootRel = rootRelOf(model);
  const changed = new Set(list.map((f) => f.path));
  for (const f of list) for (const c of claimsOf(f.path, model.claims)) pages.add(c.page.id);
  for (const p of model.pages) if (p.id && changed.has(rootRel ? `${rootRel}/${p.file}` : p.file)) pageFiles.add(p.id);
  return { base: label, baseSha: baseSha ? baseSha.slice(0, 7) : null, files: list, pages: [...pages].filter(Boolean).sort(), pageFiles: [...pageFiles].sort() };
}

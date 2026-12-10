// specdoctor v7: what changed on this branch. Files changed against the merge-base with a base ref, plus what is uncommitted,
// the pages claiming those files, and the pages that were themselves edited. Used by `serve` (GET /api/changes).

import path from 'node:path';
import { git, slash } from '../specdoc.mjs';
import { claimsOf, claimList } from './project.mjs';

const SAFE_REF = /^[\w][\w./@^~{}+-]*$/; // no leading "-" (would read as an option), no spaces

// The ref to compare against: `base` when it resolves, else origin/HEAD, main, master. null when none does.
export function baseRef(projectRoot, base = null) {
  const ok = (r) => r && SAFE_REF.test(r) && git(projectRoot, 'rev-parse', '--verify', '--quiet', `${r}^{commit}`) !== null;
  if (base) return ok(base) ? base : null;
  return ['origin/HEAD', 'main', 'master'].find(ok) || null;
}

// Files changed against `mergeBase` (committed or not) with their change letter, and which of them are not committed yet.
// Paths are relative to the project root. Renames show as a delete and an add.
function diffFiles(projectRoot, mergeBase) {
  const files = new Map();
  const nameStatus = git(projectRoot, 'diff', '--name-status', '-z', '--no-renames', '--relative', mergeBase, '--') || '';
  const parts = nameStatus.split('\0').filter(Boolean);
  for (let i = 0; i + 1 < parts.length; i += 2) files.set(parts[i + 1], { path: parts[i + 1], status: parts[i][0], uncommitted: false });
  const dirty = (git(projectRoot, 'diff', '--name-only', '-z', '--relative', 'HEAD', '--') || '').split('\0').filter(Boolean);
  for (const f of dirty) if (files.has(f)) files.get(f).uncommitted = true;
  const fresh = (git(projectRoot, 'ls-files', '-z', '--others', '--exclude-standard') || '').split('\0').filter(Boolean);
  for (const f of fresh) files.set(f, { path: f, status: 'A', uncommitted: true });
  return [...files.values()].filter((f) => !f.path.split('/').some((s) => s.startsWith('.specdoctor'))).sort((a, b) => (a.path < b.path ? -1 : 1));
}

// { base, mergeBase, head, files: [{ path, status: A|M|D|T, uncommitted }], claiming: [{ id, files: [paths] }],
//   pagesEdited: [{ id, status }] , error? }
// `claiming`: pages whose code: claims cover a changed file. `pagesEdited`: pages whose own .md changed.
// With no git, or no base to compare with, everything is empty and `error` says why.
export function changesAgainst(model, base = null) {
  const { projectRoot, pages, root } = model;
  const empty = { base: null, mergeBase: null, head: null, files: [], claiming: [], pagesEdited: [] };
  if (git(projectRoot, 'rev-parse', '--show-prefix') === null) return { ...empty, error: 'not a git repository' };
  const head = (git(projectRoot, 'rev-parse', '--short', 'HEAD') || '').trim() || null;
  if (!head) return { ...empty, error: 'no commits yet' };
  const ref = baseRef(projectRoot, base);
  if (!ref) return { ...empty, head, error: base ? `unknown ref "${base}"` : 'no base branch found (origin/HEAD, main or master)' };
  const mb = (git(projectRoot, 'merge-base', ref, 'HEAD') || '').trim();
  const mergeBase = mb ? mb.slice(0, 7) : null;
  const files = diffFiles(projectRoot, mb || ref);
  const claims = claimList(pages, projectRoot);
  const by = new Map();
  for (const f of files) for (const c of claimsOf(f.path, claims)) { if (!by.has(c.page.id)) by.set(c.page.id, []); by.get(c.page.id).push(f.path); }
  const rootRel = slash(path.relative(projectRoot, root));
  const edited = files.filter((f) => f.path.startsWith(rootRel + '/') && f.path.endsWith('.md'))
    .map((f) => pages.find((p) => `${rootRel}/${p.file}` === f.path)).filter((p) => p && p.id)
    .map((p) => ({ id: p.id, status: p.status }));
  return { base: ref, mergeBase, head, files, claiming: [...by].map(([id, fs]) => ({ id, files: fs })), pagesEdited: edited };
}

// specdoctor v6: page health (progress and trust) and the overview, the one screen every session starts with.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { staleEntries, pageFacts, ACTIVE, GONE, slash, INDEX_ORDER, globRe } from '../specdoc.mjs';
import { areaOf, claimsOf, codeFiles, sourceFiles, placeLabel } from './project.mjs';

// One page's trust state: 'wrong' (a fact fails), 'changed' (an entry changed since stamped), 'owed' (claims code but nothing
// stamped or proved yet), 'confirmed'; null for planned and retired pages (nothing to trust yet). With the reasons.
export function pageTrust(p, byId, projectRoot, model) {
  if (!ACTIVE.includes(p.status)) return { state: null, stale: [], failing: [] };
  const stale = staleEntries(p, byId, projectRoot);
  const failing = (pageFacts(p, projectRoot, false, model) || []).filter((f) => !f.ok && !(f.missing && f.file?.startsWith('..')));
  const stamped = p.entries.code.some((e) => e.stamp);
  const facts = (pageFacts(p, projectRoot, false, model) || []).length > 0;
  const state = failing.length ? 'wrong' : stale.length ? 'changed' : p.code.length && !stamped && !facts ? 'owed' : 'confirmed';
  return { state, stale, failing };
}

// Health of the whole project: progress (how much of what is planned exists) and trust (how much of what exists is proved now).
export function health(pages, byId, projectRoot, model) {
  const current = pages.filter((p) => p.complete && !GONE.includes(p.status));
  const done = current.filter((p) => ACTIVE.includes(p.status));
  const trust = new Map(done.map((p) => [p.id, pageTrust(p, byId, projectRoot, model)]));
  const count = (s) => [...trust.values()].filter((t) => t.state === s).length;
  const byStatus = Object.fromEntries(INDEX_ORDER.map((s) => [s, pages.filter((p) => p.complete && p.status === s).length]));
  return {
    byStatus, trust,
    progress: { done: done.length, of: current.length },
    confirmed: count('confirmed'), changed: count('changed'), wrong: count('wrong'), owed: count('owed'),
  };
}

// The project's name and one-line description: specdoc.json `project`, else package.json, else the README's first paragraph.
export function projectAbout(projectRoot, config) {
  let pkg = {};
  try { pkg = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8')); } catch { /* none */ }
  let readme = '';
  for (const f of ['README.md', 'readme.md', 'README']) {
    try {
      const text = fs.readFileSync(path.join(projectRoot, f), 'utf8');
      readme = text.split(/\r?\n\s*\r?\n/).map((s) => s.trim()).find((s) => s && !/^(#|!\[|\[!\[|<|```|---|\|)/.test(s)) || '';
      break;
    } catch { /* none */ }
  }
  const about = (config.project.about || pkg.description || readme.replace(/\s+/g, ' ')).trim();
  return {
    name: config.project.name || (pkg.name && !pkg.name.startsWith('@') ? pkg.name : null) || repoName(projectRoot) || path.basename(projectRoot),
    about: about.length > 220 ? about.slice(0, 217).replace(/\s+\S*$/, '') + '...' : about,
  };
}

// The repository's name: the origin remote's last path part, else the folder of the main checkout (a worktree's own folder
// name is usually a branch name). Null outside git.
export function repoName(projectRoot) {
  const run = (...a) => { const r = spawnSync('git', a, { cwd: projectRoot, encoding: 'utf8', windowsHide: true }); return !r.error && r.status === 0 ? r.stdout.trim() : ''; };
  const url = run('remote', 'get-url', 'origin');
  const m = /([^/:\\]+?)(?:\.git)?\/?$/.exec(url);
  if (m) return m[1];
  const common = run('rev-parse', '--path-format=absolute', '--git-common-dir');
  return common ? path.basename(path.dirname(common)) : null;
}

// Files the project says need no page: specdoc.json coverage.ignore globs, tests and a vendored copy of this tool (exempt).
export function needsPage(config, exempt = () => false) {
  const ignore = (config.coverage?.ignore || []).map(globRe);
  return (f) => !exempt(f) && !ignore.some((re) => re.test(f));
}

// Per area: { area, files, pages, byStatus, uses: [names], usedBy: [names] }, areas with code or pages, sorted by size.
export function areaSummaries(model) {
  const pages = model.pages.filter((p) => p.complete && p.id);
  const exempt = model.exempt;
  const files = sourceFiles(model.files).filter((f) => !exempt(f)); // files of unrecognised types count; tests and vendored tools do not
  const out = model.areas.map((a) => ({ area: a, files: [], pages: new Set(), uses: [], usedBy: [] }));
  const by = new Map(out.map((s) => [s.area.name, s]));
  for (const f of files) { const a = areaOf(f, model.areas); if (a) by.get(a.name).files.push(f); }
  for (const p of pages) {
    for (const c of p.code) {
      const at = slash(path.relative(model.projectRoot, path.resolve(model.projectRoot, c.split('#')[0]))).replace(/\/$/, '');
      const a = areaOf(at, model.areas) || model.areas.find((x) => x.folders.some((f) => f.startsWith(at + '/')));
      if (a) by.get(a.name).pages.add(p);
    }
    const tagged = p.fields.area;
    if (typeof tagged === 'string' && by.has(tagged)) by.get(tagged).pages.add(p);
  }
  return out.map((s) => {
    const list = [...s.pages];
    const uses = model.config.noGraph ? [] : [...(model.uses.get(s.area.name) || new Map()).keys()];
    return { ...s, pages: list, uses, byStatus: Object.fromEntries(INDEX_ORDER.map((st) => [st, list.filter((p) => p.status === st).length]).filter(([, n]) => n)) };
  }).map((s, _, all) => ({ ...s, usedBy: all.filter((o) => o.uses.includes(s.area.name)).map((o) => o.area.name) }))
    .filter((s) => s.files.length || s.pages.length).sort((a, b) => b.files.length - a.files.length || a.area.name.localeCompare(b.area.name));
}

// Code files no non-retired page claims.
export function unclaimed(model) {
  const claims = model.claims.filter((c) => !GONE.includes(c.page.status));
  const wanted = needsPage(model.config, model.exempt);
  return codeFiles(model.files).filter((f) => areaOf(f, model.areas) && wanted(f) && !claimsOf(f, claims).length);
}

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const statusLine = (byStatus) => Object.entries(byStatus).map(([s, n]) => `${n} ${s}`).join(', ');

// The overview text (~500 tokens): what the project is, its areas, what is owed, what is planned next.
export function overview(model, byId, { tool = 'specdoc', date = new Date(), max = { areas: 12, owed: 6, planned: 5 } } = {}) {
  const { pages, projectRoot, config } = model;
  const h = health(pages, byId, projectRoot, model);
  const about = projectAbout(projectRoot, config);
  const rel = slash(path.relative(projectRoot, model.root)) || '.';
  const out = [`# ${about.name}: overview (specdoctor, ${date.toISOString().slice(0, 10)})`];
  if (about.about) out.push(about.about);
  const st = statusLine(Object.fromEntries(Object.entries(h.byStatus).filter(([, n]) => n)));
  out.push('', `Pages: ${rel}/ (${st || 'none yet'}; index ${rel}/INDEX.md).`);
  if (h.progress.of) out.push(`Progress: ${h.progress.done} of ${h.progress.of} pages built or live. Trust: ${h.confirmed} of ${h.progress.done} confirmed${h.changed ? `, ${h.changed} changed since stamped` : ''}${h.wrong ? `, ${h.wrong} wrong (a fact fails)` : ''}${h.owed ? `, ${h.owed} never proved` : ''}.`);

  const areas = areaSummaries(model);
  out.push('', `## Areas (${areas.length})`);
  for (const s of areas.slice(0, max.areas)) {
    const where = s.area.folders.map((f) => placeLabel(f, model.files, 'root files')).join(', ');
    const pagesTxt = s.pages.length ? `${plural(s.pages.length, 'page')}: ${statusLine(s.byStatus)}` : 'no pages';
    const named = s.pages.filter((p) => !GONE.includes(p.status) && p.type !== 'area').slice(0, 3).map((p) => p.id);
    const purpose = s.area.purpose || (named.length ? `pages: ${named.join(', ')}` : '');
    const uses = s.uses.length ? ` Uses ${s.uses.join(', ')}.` : '';
    out.push(`- **${s.area.name}** (${where}, ${plural(s.files.length, 'file')}; ${pagesTxt})${purpose ? `: ${purpose}` : ''}.${uses}`.replace(/\.\./g, '.'));
  }
  if (areas.length > max.areas) out.push(`- ...and ${areas.length - max.areas} more (${tool} map)`);
  const inAreas = new Set(areas.flatMap((s) => s.pages.map((p) => p.id)));
  const loosePages = pages.filter((p) => p.complete && !inAreas.has(p.id));
  if (loosePages.length) out.push(`- (${plural(loosePages.length, 'page')} in no area: ${loosePages.some((p) => p.code.length) ? 'they claim no code here or only code outside the areas' : 'they claim no code (decisions, ideas, rules)'}; ${statusLine(Object.fromEntries(INDEX_ORDER.map((s) => [s, loosePages.filter((p) => p.status === s).length]).filter(([, n]) => n)))})`);

  const owed = [];
  for (const [id, t] of h.trust) {
    if (t.state === 'wrong') owed.push(`fix ${id}: ${t.failing[0].line} (${t.failing[0].note})`);
    else if (t.state === 'changed') owed.push(`re-read ${id} against ${t.stale.map((e) => e.target).slice(0, 2).join(', ')}, then stamp`);
  }
  for (const [id, t] of h.trust) if (t.state === 'owed') owed.push(`prove ${id}: add facts or stamp it`);
  const drafts = pages.filter((p) => p.complete && /^\(survey draft/.test(p.summary)).map((p) => p.id);
  if (drafts.length) owed.unshift(`write the purpose of ${plural(drafts.length, 'survey draft')} (${drafts.slice(0, 4).join(', ')}${drafts.length > 4 ? ', ...' : ''}): read the code, replace the "(survey draft: ...)" summary and the <!-- survey --> comment`);
  const loose = pages.length ? unclaimed(model) : [];
  out.push('', '## Owed');
  if (!owed.length && !loose.length) out.push('- nothing: every built page is confirmed.');
  for (const o of owed.slice(0, max.owed)) out.push(`- ${o}`);
  if (owed.length > max.owed) out.push(`- ...and ${owed.length - max.owed} more (${tool} check)`);
  if (loose.length) out.push(`- ${plural(loose.length, 'code file')} no page claims${pages.length ? '' : ` (no pages yet: \`${tool} survey\`)`}, e.g. ${loose.slice(0, 3).join(', ')}${config.coverage ? ` (${tool} coverage)` : ''}`);

  const planned = pages.filter((p) => p.complete && p.status === 'planned');
  if (planned.length) {
    out.push('', `## Planned (${planned.length})`);
    for (const p of planned.slice(0, max.planned)) out.push(`- ${p.id}: ${p.summary}`);
    if (planned.length > max.planned) out.push(`- ...and ${planned.length - max.planned} more (${tool} list --status planned)`);
  }
  out.push('', `Before editing a file, read the pages that claim it (they arrive with the file when hooks are on). Find: \`${tool} list\`; read: open ${rel}/<id>.md.`);
  return { text: out.join('\n') + '\n', health: h, areas, unclaimed: loose };
}

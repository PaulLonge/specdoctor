// specdoctor v6: page health (progress and trust) and the overview, the one screen every session starts with.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { staleEntries, pageFacts, ACTIVE, GONE, slash, INDEX_ORDER, globRe, UsageError } from '../specdoc.mjs';
import { areaOf, claimsOf, codeFiles, sourceFiles, placeLabel, RECENT_DAYS } from './project.mjs';
import { usageLine } from './usage.mjs';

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

// What the import graph could not read, for one area (or the whole project with name null): { imports: { resolved, external,
// unresolved, dynamic }, unparsed: { count, byExt }, unresolved: [{ file, line, spec }] }. A boundary that "holds" holds over
// the imports that were read; this is what was not.
export function importCounts(model, name = null) {
  const s = name === null ? model.importStats.total : model.importStats.get(name);
  const byExt = {};
  for (const u of s?.unparsed || []) byExt[u.reason] = (byExt[u.reason] || 0) + 1;
  return {
    imports: { resolved: s?.resolved || 0, external: s?.external || 0, unresolved: s?.unresolved || 0, dynamic: s?.dynamic || 0 },
    unparsed: { count: s?.unparsed.length || 0, byExt, files: s?.unparsed || [] },
    unresolved: s?.unresolvedList || [],
  };
}

// The per-area JSON of what was not read (areas --json, the MCP areas tool, the map): the unresolved list always, the unparsed file
// list only when asked (it can be long).
export function importsJson(model, name, files = false) {
  const c = importCounts(model, name);
  return { imports: c.imports, unparsed: { count: c.unparsed.count, byExt: c.unparsed.byExt, ...(files ? { files: c.unparsed.files } : {}) }, unresolved: c.unresolved };
}

// One line of an area's imports for areas text and the MCP tool; '' when the area has none and nothing unparsed.
export function importsText(c) {
  const { resolved, external, unresolved, dynamic } = c.imports;
  if (!resolved && !external && !unresolved && !c.unparsed.count) return '';
  const ext = Object.entries(c.unparsed.byExt).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ');
  return `imports: ${resolved} resolved, ${external} external, ${unresolved} unresolved${dynamic ? `, ${dynamic} dynamic (not followed)` : ''}${c.unparsed.count ? `; ${plural(c.unparsed.count, 'file')} not parsed (${ext})` : ''}`;
}

// "3 unresolved imports, 2 files not parsed" for the map and check notes; '' when both are zero.
export function blindSpots(c) {
  const parts = [];
  if (c.imports.unresolved) parts.push(`${plural(c.imports.unresolved, 'import')} could not be resolved`);
  if (c.unparsed.count) parts.push(`${plural(c.unparsed.count, 'file')} not parsed`);
  return parts.join(', ');
}

// The overview's one line about what the graph could not see; '' unless it matters (at least 2% of the project's own imports are
// unresolved, or 5% of its code files are not parsed). `tool` names the command that lists them.
export function importsLine(model, tool = 'specdoc') {
  if (model.config.noGraph) return '';
  const t = importCounts(model);
  const own = t.imports.resolved + t.imports.unresolved;
  const codeFiles = model.importStats.total.codeFiles;
  const unresolvedMatters = t.imports.unresolved >= 2 && t.imports.unresolved / own >= 0.02;
  const unparsedMatters = t.unparsed.count >= 3 && t.unparsed.count / codeFiles >= 0.05;
  if (!unresolvedMatters && !unparsedMatters) return '';
  const parts = [];
  if (t.imports.unresolved) parts.push(`${Math.round((100 * t.imports.resolved) / own)}% of project imports resolved; ${t.imports.unresolved} unresolved`);
  if (t.unparsed.count) parts.push(`${plural(t.unparsed.count, 'file')} not parsed`);
  return `Imports: ${parts.join(', ')} (see \`${tool} areas --unresolved\`). Boundaries are checked over what was read.`;
}

// Code files no non-retired page claims.
export function unclaimed(model) {
  const claims = model.claims.filter((c) => !GONE.includes(c.page.status));
  const wanted = needsPage(model.config, model.exempt);
  return codeFiles(model.files).filter((f) => areaOf(f, model.areas) && wanted(f) && !claimsOf(f, claims).length);
}

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const statusLine = (byStatus) => Object.entries(byStatus).map(([s, n]) => `${n} ${s}`).join(', ');

// The overview text at one set of limits: what the project is, its areas, what is owed, what is planned next. overview() picks
// the limits that keep it inside the budget; `cache` carries what is costly (health, areas) from one try to the next.
export function overviewAt(model, byId, { tool = 'specdoc', date = new Date(), max = { ...OVERVIEW_MAX }, cache = {} } = {}) {
  const { pages, projectRoot, config } = model;
  const h = (cache.health ||= health(pages, byId, projectRoot, model));
  const about = (cache.about ||= projectAbout(projectRoot, config));
  const rel = slash(path.relative(projectRoot, model.root)) || '.';
  const out = [`# ${about.name}: overview (specdoctor, ${date.toISOString().slice(0, 10)})`];
  if (about.about) out.push(about.about);
  const st = statusLine(Object.fromEntries(Object.entries(h.byStatus).filter(([, n]) => n)));
  out.push('', `Pages: ${rel}/ (${st || 'none yet'}; index ${rel}/INDEX.md).`);
  if (h.progress.of) out.push(`Progress: ${h.progress.done} of ${h.progress.of} pages built or live. Trust: ${h.confirmed} of ${h.progress.done} confirmed${h.changed ? `, ${h.changed} changed since stamped` : ''}${h.wrong ? `, ${h.wrong} wrong (a fact fails)` : ''}${h.owed ? `, ${h.owed} never proved` : ''}.`);
  const areaPages = areaPagesLine(model);
  if (areaPages) out.push(areaPages);

  const areas = (cache.areas ||= areaSummaries(model));
  out.push('', `## Areas (${areas.length})`);
  out.push(...areaLines(model, areas, h, { tool, max, now: areasNow(model, areas, h, date, cache) }));
  const blind = importsLine(model, tool);
  if (blind) out.push(blind);
  const used = (cache.used ??= usageLine(model, tool, date.getTime())); // idle pages, ritual re-stamps: only when it matters
  if (used) out.push(used);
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
  // drafts come after real owed work, and are written as work reaches them, not all at once ([[cold-start]])
  if (drafts.length) owed.push(`${plural(drafts.length, 'survey draft')} (${drafts.slice(0, 4).join(', ')}${drafts.length > 4 ? ', ...' : ''}): when your work reaches one, write its purpose in place of the "(survey draft: ...)" summary; not all at once`);
  const loose = (cache.loose ||= pages.length ? unclaimed(model) : []);
  out.push('', '## Owed');
  if (!owed.length && !loose.length) out.push('- nothing: every built page is confirmed.');
  for (const o of owed.slice(0, max.owed)) out.push(`- ${o}`);
  if (owed.length > max.owed) out.push(`- ...and ${owed.length - max.owed} more (${tool} check)`);
  if (loose.length) out.push(`- ${plural(loose.length, 'code file')} no page claims${pages.length ? '' : ` (no pages yet: \`${tool} survey\`)`}, e.g. ${loose.slice(0, 3).join(', ')}${config.coverage ? ` (${tool} coverage)` : ''}`);

  const planned = pages.filter((p) => p.complete && p.status === 'planned');
  if (planned.length) {
    out.push('', `## Planned (${planned.length})`);
    for (const p of planned.slice(0, max.planned)) out.push(`- ${p.id}: ${clip(p.summary, max.summaryWords)}`);
    if (planned.length > max.planned) out.push(`- ...and ${planned.length - max.planned} more (${tool} list --status planned)`);
  }
  out.push('', `Open an area: \`${tool} overview <area>\` (its folders, pages, owed work, wiring, recent changes).`);
  out.push(`Before editing a file, read the pages that claim it (they arrive with the file when hooks are on). Find: \`${tool} list\`; read: open ${rel}/<id>.md.`);
  return { text: out.join('\n') + '\n', health: h, areas, unclaimed: loose };
}

// Cold start ([[cold-start]]): a page whose summary is still survey's placeholder, and the overview's one line on how many area
// pages are written ('' when none is still a draft).
export const isSurveyDraft = (p) => /^\(survey draft/.test(p.summary || '');
export function areaPagesLine(model) {
  const area = model.pages.filter((p) => p.complete && p.type === 'area' && !GONE.includes(p.status));
  const drafts = area.filter(isSurveyDraft).length;
  return drafts ? `Area pages: ${area.length - drafts} of ${area.length} written (the rest are survey drafts, filled in as work reaches them).` : '';
}

// ---------- the layered overview: the project (layer 1, held to a budget) and one area (layer 2) ----------

export const OVERVIEW_BUDGET = 600; // tokens: the session-start overview, whatever the project's size
export const AREA_BUDGET = 500; // tokens: overview <area>
export const AREA_SHORT_BUDGET = 150; // tokens: the short card a hook can hand an agent entering an area
export { RECENT_DAYS }; // "recent change": files committed in the last 14 days (model.recent)
// Layer 1 limits. Up to `areas` areas print one line each, biggest first, as they always did; past that only the `detail` that
// matter now (owed work, recent change, most code) get a line and the rest are named on one line (`rest` names at most).
export const OVERVIEW_MAX = { areas: 12, detail: 8, owed: 6, planned: 5, uses: 5, where: 3, purposeWords: 0, summaryWords: 0, rest: 40 };

// The overview's own token estimate: words times 1.35 (as pack and the CLI report it).
export const estimateTokens = (text) => Math.round(String(text).split(/\s+/).filter(Boolean).length * 1.35);

// The first `words` words of s, with "..." when cut; s whole when words is 0.
const clip = (s, words) => {
  const w = String(s || '').split(/\s+/).filter(Boolean);
  return !words || w.length <= words ? String(s || '').trim() : w.slice(0, words).join(' ').replace(/[,;:.]+$/, '') + '...';
};
const sentence = (s) => (!s || /[.!?)]$/.test(s) ? s : `${s}.`);
const isDraft = (p) => /^\(survey draft/.test(p.summary);
const OWED_STATES = ['wrong', 'changed', 'owed'];

// Tried in order until the overview fits its budget: shorter purposes and summaries, fewer areas in detail, fewer owed and planned.
const SHRINK = [
  (m) => ({ ...m, uses: 3, where: 2, summaryWords: 20 }),
  (m) => ({ ...m, purposeWords: 14, summaryWords: 14 }),
  (m) => ({ ...m, areas: 6, detail: 6, planned: 4 }),
  (m) => ({ ...m, purposeWords: 12, summaryWords: 14, owed: 4 }),
  (m) => ({ ...m, areas: 4, detail: 4, planned: 3, rest: 25 }),
  (m) => ({ ...m, areas: 3, detail: 3, owed: 3, purposeWords: 8, summaryWords: 10, uses: 2 }),
  (m) => ({ ...m, planned: 2, rest: 15, where: 1 }),
];

// Layer 1, the session-start overview: overviewAt at the widest limits that fit `budget` tokens (OVERVIEW_BUDGET). Returns
// { text, health, areas, unclaimed, tokens, max }.
export function overview(model, byId, opts = {}) {
  const budget = opts.budget ?? OVERVIEW_BUDGET;
  const cache = {};
  let max = { ...OVERVIEW_MAX, ...(opts.max || {}) };
  let r = overviewAt(model, byId, { ...opts, max, cache });
  for (const step of SHRINK) {
    if (estimateTokens(r.text) <= budget) break;
    max = step(max);
    r = overviewAt(model, byId, { ...opts, max, cache });
  }
  return { ...r, tokens: estimateTokens(r.text), max };
}

// Per area, what makes it matter now: { owed: pages owed a fix, re-read or proof (and survey drafts), recent: files committed in
// the last RECENT_DAYS days (from model.recent) }. Map by area name.
export function areasNow(model, areas, h, date = new Date(), cache = {}) {
  if (cache.now) return cache.now;
  const cut = date.getTime() / 1000 - RECENT_DAYS * 86400;
  const hist = model.recent;
  const out = new Map();
  for (const s of areas) {
    // a survey draft is not owed work: drafts are filled in as work reaches an area ([[cold-start]]); after `setup` every
    // area has one, so counting them would rank areas by size and call it "matters now"
    const owed = s.pages.filter((p) => OWED_STATES.includes(h.trust.get(p.id)?.state)).length;
    const recent = s.files.filter((f) => (hist.get(f) || [])[0] >= cut).length;
    out.set(s.area.name, { owed, recent });
  }
  return (cache.now = out);
}

// Areas by how much they matter now: owed work first, then recent change, then size.
export function rankAreas(areas, now) {
  const n = (s) => now.get(s.area.name) || { owed: 0, recent: 0 };
  return [...areas].sort((a, b) => {
    const x = n(a), y = n(b);
    return y.owed - x.owed || y.recent - x.recent || b.files.length - a.files.length || a.area.name.localeCompare(b.area.name);
  });
}

// The page of `type: area` for an area (its purpose when specdoc.json gives none), or null.
export const areaPageOf = (model, name) => model.pages.find((p) => p.complete && p.type === 'area' && p.fields.area === name && !GONE.includes(p.status)) || null;

// An area's purpose: specdoc.json's, else its area page's summary (not a survey draft), else ''.
function purposeOf(model, area) {
  const page = areaPageOf(model, area.name);
  return area.purpose || (page && !isDraft(page) ? page.summary : '');
}

const listMore = (names, n) => names.slice(0, n).join(', ') + (names.length > n ? ` and ${names.length - n} more` : '');

function areaLine(model, s, now, max) {
  const where = listMore(s.area.folders.map((f) => placeLabel(f, model.files, 'root files')), max.where);
  const pagesTxt = s.pages.length ? `${plural(s.pages.length, 'page')}: ${statusLine(s.byStatus)}` : 'no pages';
  const nowTxt = [now.owed ? `${now.owed} owed` : '', now.recent ? `${now.recent} changed in ${RECENT_DAYS} days` : ''].filter(Boolean).join(', ');
  const named = s.pages.filter((p) => !GONE.includes(p.status) && p.type !== 'area').slice(0, 3).map((p) => p.id);
  const purpose = clip(purposeOf(model, s.area) || (named.length ? `pages: ${named.join(', ')}` : ''), max.purposeWords);
  const uses = s.uses.length ? ` Uses ${listMore(s.uses, max.uses)}.` : '';
  return `- **${s.area.name}** (${where}, ${plural(s.files.length, 'file')}; ${pagesTxt}${nowTxt ? `; ${nowTxt}` : ''})${purpose ? `: ${sentence(purpose)}` : '.'}${uses}`;
}

// The overview's area lines: every area when there are few (biggest first), else the ones that matter now and one line naming the rest.
function areaLines(model, areas, h, { tool, max, now }) {
  const line = (s) => areaLine(model, s, now.get(s.area.name), max);
  // a project of one to three areas says little by area: name the folders a big one splits into
  const parts = (s) => {
    if (areas.length > 3 || s.files.length < BIG_AREA) return '';
    const f = folderCounts(model, s.area, s.files).sort((a, b) => b.files - a.files)[0];
    const at = f?.inner || f;
    return at?.subs.length ? ` Inside ${at.folder}: ${listMore(at.subs.map((x) => `${x.folder.slice(at.folder === '(root)' ? 0 : at.folder.length)} ${x.files}`), 6)}.` : '';
  };
  if (areas.length <= max.areas) return areas.map((s) => line(s) + parts(s));
  const ranked = rankAreas(areas, now);
  const shown = ranked.slice(0, max.detail);
  const rest = ranked.slice(max.detail).sort((a, b) => b.files.length - a.files.length || a.area.name.localeCompare(b.area.name));
  const names = rest.slice(0, max.rest).map((s) => `${s.area.name} ${s.files.length}`);
  return [
    `The ${shown.length} that matter now (owed work, change in the last ${RECENT_DAYS} days, most code):`,
    ...shown.map(line),
    `- Other ${rest.length} (files): ${names.join(', ')}${rest.length > max.rest ? `, and ${rest.length - max.rest} more (\`${tool} areas\`)` : ''}.`,
  ];
}

// ---------- layer 2: one area ----------

// Edit distance, for "did you mean".
function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

// Area names close to `want` (a substring either way, or a few letters off), closest first.
export function closeNames(want, names, n = 5) {
  const w = want.toLowerCase();
  if (!w) return [];
  return names.map((name) => ({ name, d: distance(w, name.toLowerCase()), sub: name.toLowerCase().includes(w) || w.includes(name.toLowerCase()) }))
    .filter((x) => x.sub || x.d <= Math.max(2, Math.floor(Math.max(w.length, x.name.length) / 3)))
    .sort((a, b) => b.sub - a.sub || a.d - b.d || a.name.localeCompare(b.name)).slice(0, n).map((x) => x.name);
}

// The area a word means: its name (any case), one of its folders, or a file or folder inside it. Else a UsageError naming the
// closest areas and the rest.
export function findArea(model, name) {
  const areas = model.areas;
  const want = String(name || '').trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/$/, '');
  const hit = areas.find((a) => a.name === want) || areas.find((a) => a.name.toLowerCase() === want.toLowerCase())
    || areas.find((a) => a.folders.includes(want)) || (want.includes('/') || want.includes('.') ? areaOf(want, areas) : null);
  if (hit) return hit;
  const all = areas.map((a) => a.name).sort();
  const close = closeNames(want, all);
  const e = new UsageError(`no area "${name}"${close.length ? `; did you mean ${close.join(', ')}?` : '.'} Areas (${all.length}): ${listMore(all, 30)}.`);
  e.quiet = true; // the message is the help; no usage text after it
  throw e;
}

// The files under folder f split one level down: { here: files directly in f, subs: [{ folder: 'f/x/', files }] biggest first }.
function splitFolder(f, files) {
  const by = new Map();
  let here = 0;
  for (const x of files) {
    const rest = f === '' ? x : x.slice(f.length + 1);
    if (!rest.includes('/')) { here++; continue; }
    const seg = `${f ? `${f}/` : ''}${rest.split('/')[0]}/`;
    by.set(seg, (by.get(seg) || 0) + 1);
  }
  return { here, subs: [...by].map(([folder, n]) => ({ folder, files: n })).sort((a, b) => b.files - a.files || a.folder.localeCompare(b.folder)) };
}

// An area's folders with file counts; when the area is big (BIG_AREA files or more), each folder's sub-folders one level down,
// biggest first, with the files directly in it. When one sub-folder holds most of the files (80%), `inner` is the folder where
// they finally split (app/src/ under a wrapper folder), with its own sub-folders: the real parts of a wrapped project.
const BIG_AREA = 30;
function folderCounts(model, area, files) {
  return area.folders.map((f) => {
    const isFile = f !== '' && model.files.includes(f);
    const mine = isFile ? files.filter((x) => x === f) : files.filter((x) => (f === '' ? !x.includes('/') : x.startsWith(f + '/')));
    const row = { folder: placeLabel(f, model.files, '(root)'), files: mine.length, subs: [], here: 0, inner: null };
    if (isFile || files.length < BIG_AREA) return row;
    Object.assign(row, splitFolder(f, mine));
    let at = row, list = mine;
    while (at.subs.length && at.subs[0].files >= 0.8 * list.length && at.subs[0].files >= BIG_AREA) {
      const base = at.subs[0].folder.slice(0, -1);
      list = list.filter((x) => x.startsWith(base + '/'));
      at = { folder: `${base}/`, files: list.length, ...splitFolder(base, list) };
      row.inner = at;
    }
    return row;
  });
}

// The body's first paragraph of prose (no headings, facts, lists or comments), on one line.
function stripLead(body) {
  const paras = String(body).replace(/<!--[\s\S]*?-->/g, '').replace(/```[\s\S]*?```/g, '').split(/\r?\n\s*\r?\n/).map((x) => x.trim());
  const first = paras.find((x) => x && !/^(#|[-*|>]|\d+\.)/.test(x)) || '';
  return first.replace(/\s+/g, ' ').replace(/\*\*/g, '').replace(/\[\[([^\]@]+)(@[^\]]*)?\]\]/g, '$1');
}

// Everything layer 2 says about one area, as data: { name, title, purpose, lead, page, files, folders, pages, gone, owed,
// unclaimed, planned, uses, usedBy, recent }. `name` may be an area name, one of its folders, or a path inside it.
export function areaData(model, name, { byId, date = new Date(), cache = {} } = {}) {
  const area = findArea(model, name);
  byId ||= new Map(model.pages.filter((p) => p.id).map((p) => [p.id, p]));
  const h = (cache.health ||= health(model.pages, byId, model.projectRoot, model));
  const s = (cache.areas ||= areaSummaries(model)).find((x) => x.area.name === area.name) || { area, files: [], pages: [], uses: [], usedBy: [], byStatus: {} };
  const page = areaPageOf(model, area.name);
  const lead = page && !isDraft(page) ? stripLead(page.body) : ''; // a draft's first paragraph is survey's boilerplate
  // pages in the order that says what is going on: owed first, then those whose code changed most recently, then by status
  const rank = (p) => (OWED_STATES.includes(h.trust.get(p.id)?.state) ? 0 : 1);
  const inArea = new Set(s.files);
  const recentFiles = [...model.recent].filter(([f]) => inArea.has(f));
  const touched = new Map(s.pages.map((p) => {
    const at = p.code.map((c) => slash(path.relative(model.projectRoot, path.resolve(model.projectRoot, c.split('#')[0]))).replace(/\/$/, ''));
    return [p, Math.max(0, ...recentFiles.filter(([f]) => at.some((a) => f === a || f.startsWith(a + '/'))).map(([, t]) => t[0]))];
  }));
  const listed = s.pages.filter((p) => !GONE.includes(p.status) && p.status !== 'planned' && p !== page)
    .sort((a, b) => rank(a) - rank(b) || touched.get(b) - touched.get(a) || INDEX_ORDER.indexOf(a.status) - INDEX_ORDER.indexOf(b.status) || a.id.localeCompare(b.id));
  const owed = [];
  for (const p of s.pages) {
    const t = h.trust.get(p.id);
    if (t?.state === 'wrong') owed.push({ id: p.id, what: `fix ${p.id}: ${t.failing[0].line} (${t.failing[0].note})` });
    else if (t?.state === 'changed') owed.push({ id: p.id, what: `re-read ${p.id} against ${t.stale.map((e) => e.target).slice(0, 2).join(', ')}, then stamp` });
    else if (t?.state === 'owed') owed.push({ id: p.id, what: `prove ${p.id}: add facts or stamp it` });
    else if (isDraft(p)) owed.push({ id: p.id, what: `${p.id} is a survey draft: when your work here is done, write 2-3 lines on what the area is for` });
  }
  const loose = (cache.loose ||= model.pages.length ? unclaimed(model) : []).filter((f) => areaOf(f, model.areas) === area);
  const nowS = date.getTime() / 1000, cut = nowS - RECENT_DAYS * 86400;
  const recent = s.files.map((f) => ({ file: f, times: (model.recent.get(f) || []).filter((t) => t >= cut && t <= nowS) })).filter((r) => r.times.length)
    .sort((a, b) => b.times.length - a.times.length || b.times[0] - a.times[0] || a.file.localeCompare(b.file))
    .map((r) => ({ file: r.file, commits: r.times.length, daysAgo: Math.max(0, Math.floor((nowS - r.times[0]) / 86400)) }));
  const edges = (from, to) => (model.config.noGraph ? 0 : (model.uses.get(from)?.get(to) || []).length);
  const card = (p) => ({ id: p.id, status: p.status, type: p.type || '', summary: p.summary, trust: h.trust.get(p.id)?.state || null,
    codeChanged: touched.get(p) ? Math.max(0, Math.floor((nowS - touched.get(p)) / 86400)) : null }); // days since its code's last commit (14 days at most)
  return {
    name: area.name, title: area.title || '', purpose: purposeOf(model, area), lead, page: page ? page.id : null,
    files: s.files.length, folders: folderCounts(model, area, s.files),
    pages: listed.map(card), gone: s.pages.filter((p) => GONE.includes(p.status)).length,
    owed, unclaimed: loose, planned: s.pages.filter((p) => p.status === 'planned').map(card),
    uses: s.uses.map((u) => ({ area: u, imports: edges(area.name, u) })).sort((a, b) => b.imports - a.imports),
    usedBy: s.usedBy.map((u) => ({ area: u, imports: edges(u, area.name) })).sort((a, b) => b.imports - a.imports),
    recent,
  };
}

export const AREA_MAX = { pages: 10, summaryWords: 16, subs: 10, recent: 5, leadWords: 60, owed: 5, planned: 5, uses: 8, loose: 3 };
const AREA_SHRINK = [
  (m) => ({ ...m, summaryWords: 12, subs: 8, leadWords: 45 }),
  (m) => ({ ...m, pages: 7, planned: 4, recent: 4 }),
  (m) => ({ ...m, summaryWords: 9, subs: 6, leadWords: 30, uses: 5, owed: 4 }),
  (m) => ({ ...m, pages: 5, planned: 3, recent: 3 }),
  (m) => ({ ...m, summaryWords: 0, idsOnly: true, subs: 4, leadWords: 20, owed: 3 }),
];
// The short card (a hook's note when an agent first enters an area): purpose, what is owed, pages by id, wiring.
export const AREA_SHORT_MAX = { pages: 8, idsOnly: true, subs: 0, recent: 0, leadWords: 30, owed: 3, planned: 4, uses: 5, loose: 0, short: true };

function areaText(d, max, { tool, rel }) {
  const out = [];
  const all = [...d.pages, ...d.planned];
  const st = statusLine(Object.fromEntries(INDEX_ORDER.map((x) => [x, all.filter((p) => p.status === x).length]).filter(([, n]) => n)));
  out.push(`# Area ${d.name}${d.title ? `: ${d.title}` : ''} (${plural(d.files, 'file')}; ${all.length ? `${plural(all.length, 'page')}: ${st}` : 'no pages'}${d.gone ? `; ${d.gone} dropped or superseded` : ''})`);
  const purpose = [d.purpose, d.lead && d.lead !== d.purpose ? d.lead : ''].filter(Boolean).join(' ');
  out.push(purpose ? clip(purpose, max.leadWords) : d.page ? `No purpose written yet: ${d.page} is a survey draft.` : `No purpose written yet: give it one in specdoc.json \`areas\`, or write a page with \`type: area\` and \`area: ${d.name}\`.`);
  if (max.subs !== 0) {
    const split = (f, n) => {
      const subs = f.subs.slice(0, n).map((x) => `${x.folder.slice(f.folder === '(root)' ? 0 : f.folder.length)} ${x.files}`);
      const more = f.subs.length > n ? `, ${f.subs.length - n} more folders` : '';
      const here = f.subs.length && f.here ? `, ${f.here} directly in it` : '';
      return subs.length ? ` (${subs.join(', ')}${more}${here})` : '';
    };
    const parts = d.folders.map((f) => `${f.folder} ${f.files}${split(f, f.inner ? Math.min(4, max.subs) : max.subs)}${f.inner ? `; inside ${f.inner.folder} ${f.inner.files}${split(f.inner, max.subs)}` : ''}`);
    out.push(`Folders (files): ${parts.slice(0, 12).join('; ')}${parts.length > 12 ? `; and ${parts.length - 12} more` : ''}.`);
  }
  const owed = d.owed.map((o) => o.what);
  if (d.unclaimed.length) owed.push(`${plural(d.unclaimed.length, 'code file')} no page claims${max.loose ? `, e.g. ${d.unclaimed.slice(0, max.loose).join(', ')}` : ''}`);
  if (owed.length) {
    out.push('', '## Owed here');
    for (const o of owed.slice(0, max.owed)) out.push(`- ${o}`);
    if (owed.length > max.owed) out.push(`- ...and ${owed.length - max.owed} more (\`${tool} check\`)`);
  }
  const pageList = (list, n, heading) => {
    if (!list.length) return;
    out.push('', `## ${heading} (${list.length})`);
    if (max.idsOnly) out.push(list.slice(0, n).map((p) => `${p.id} (${p.status})`).join(', ') + (list.length > n ? `, and ${list.length - n} more` : ''));
    else {
      for (const p of list.slice(0, n)) out.push(`- ${p.id} (${p.status}${p.trust && p.trust !== 'confirmed' ? `, ${p.trust}` : ''}${p.codeChanged !== null ? `; code changed ${p.codeChanged ? `${p.codeChanged}d ago` : 'today'}` : ''}): ${clip(p.summary, max.summaryWords)}`);
      if (list.length > n) out.push(`- and ${list.length - n} more: ${listMore(list.slice(n).map((p) => p.id), 15)}`);
    }
  };
  pageList(d.pages, max.pages, 'Pages');
  pageList(d.planned, max.planned, 'Planned here');
  const wiring = [];
  if (d.uses.length) wiring.push(`Uses ${listMore(d.uses.map((u) => `${u.area} (${u.imports})`), max.uses)}.`);
  if (d.usedBy.length) wiring.push(`Used by ${listMore(d.usedBy.map((u) => `${u.area} (${u.imports})`), max.uses)}.`);
  if (wiring.length) out.push('', `${wiring.join(' ')}${max.short ? '' : ' (imports)'}`);
  if (max.recent) {
    out.push(d.recent.length
      ? `Changed in the last ${RECENT_DAYS} days: ${plural(d.recent.length, 'file')}; most: ${d.recent.slice(0, max.recent).map((r) => `${r.file} (${plural(r.commits, 'commit')}, ${r.daysAgo ? `${r.daysAgo}d ago` : 'today'})`).join(', ')}.`
      : `No commits here in the last ${RECENT_DAYS} days.`);
  }
  out.push('', max.short
    ? `More: \`${tool} overview ${d.name}\`.`
    : `Read a page: open ${rel}/<id>.md. Pages for a file: \`${tool} which <file>\`. Back to the project: \`${tool} overview\`.`);
  return out.join('\n') + '\n';
}

// Layer 2, one area (about AREA_BUDGET tokens; with `short`, about AREA_SHORT_BUDGET, for a hook's note): its purpose, folders
// with file counts (sub-folders for a big area), pages with status and summary, what is owed and planned there, what it uses
// and what uses it, recent changes. Returns the text (areaData gives the same as data). Throws a UsageError for an unknown area.
export function areaCard(model, name, { byId, tool = 'specdoc', date = new Date(), short = false, budget, cache = {} } = {}) {
  const d = areaData(model, name, { byId, date, cache });
  const rel = slash(path.relative(model.projectRoot, model.root)) || '.';
  const limit = budget ?? (short ? AREA_SHORT_BUDGET : AREA_BUDGET);
  let max = short ? { ...AREA_SHORT_MAX } : { ...AREA_MAX };
  let text = areaText(d, max, { tool, rel });
  for (const step of short ? [] : AREA_SHRINK) {
    if (estimateTokens(text) <= limit) break;
    max = step(max);
    text = areaText(d, max, { tool, rel });
  }
  if (short && estimateTokens(text) > limit) text = areaText(d, { ...max, pages: 4, planned: 2, leadWords: 18, owed: 2, uses: 3 }, { tool, rel });
  return text;
}

// specdoctor v6: the map (7). One self-contained HTML file, phone-first, built from the same model as everything else.
// Four lenses: Explore, Investigate, Plan, Prune. Two skins (paper, night), CSS only; status always has a symbol and a word, never colour alone.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripHistory, bodyRefs, factLines, ACTIVE, GONE, git, slash } from '../specdoc.mjs';
import { areaOf, claimsOf, codeFiles, parseBoundary, evalBoundary } from './project.mjs';
import { historySamples, changesSince } from './history.mjs';
import { pruneSuggestions } from './usage.mjs';
import { health,projectAbout, areaSummaries, importCounts } from './overview.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SKINS = {
  paper: 'Paper: warm light, ink and pencil',
  night: 'Night: dark slate, quiet colour',
};
const DAY = 86400;
const ENTRY = /(^|\/)(index|main|app|server|cli|__main__|setup|manage|worker|lib|build|vite\.config|next\.config|[\w-]+\.config)\.[^/]+$|\.html?$|(^|\/)(scripts?|bin|tools|benches|examples)\//i;
const TESTISH = /(^|\/)(__tests__|tests?|spec|fixtures?|__mocks__)\/|\.(test|spec)\.[^/]+$|(^|\/)test_[^/]+\.py$|_test\.py$/i;
// Files whose importers the graph knows file by file (so "nothing imports it" means something): JS/TS, Python, Rust. Go and JVM
// packages see each other without imports, C sources are compiled rather than included: those are read for line counts only.
const GRAPH = /\.(m?[jt]sx?|c[jt]s|mts|py|vue|svelte|astro|rs)$/i;
const READ = /\.(m?[jt]sx?|c[jt]s|mts|py|vue|svelte|astro|rs|java|scala|kts?|go|c|h|cc|cpp|cxx|hpp|hh|hxx|cu|cuh)$/i;

// Files run directly (never imported): package.json main/bin/scripts, configured `entries` globs, a #! line or `if __name__`.
function entryPoints(model) {
  const out = new Set();
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(model.projectRoot, 'package.json'), 'utf8'));
    const refs = [pkg.main, pkg.module, ...(typeof pkg.bin === 'string' ? [pkg.bin] : Object.values(pkg.bin || {})), ...Object.values(pkg.scripts || {})].filter((v) => typeof v === 'string');
    for (const r of refs) for (const m of r.matchAll(/[\w./-]+\.(m?[jt]sx?|py|c[jt]s)/g)) out.add(path.posix.normalize(m[0].replace(/^\.\//, '')));
  } catch { /* no package.json */ }
  return out;
}
const globRe = (g) => new RegExp(`^${g.split('**').map((s) => s.split('*').map((t) => t.replace(/[.+^${}()|[\]\\?]/g, '\\$&')).join('[^/]*')).join('.*')}$`);

const readHead = (abs) => { try { const t = fs.readFileSync(abs, 'utf8'); return t.length > 1 << 20 ? null : t; } catch { return null; } };

// Everything the map shows, as plain JSON.
export function mapData(model, byId, { tool = 'specdoc', now = Date.now() / 1000 } = {}) {
  const { projectRoot, pages: all, config } = model;
  const pages = all.filter((p) => p.complete && p.id);
  const h = health(all, byId, projectRoot, model);
  const about = projectAbout(projectRoot, config);
  const code = codeFiles(model.files).filter((f) => areaOf(f, model.areas));
  const by = model.importedBy;
  const hist = model.history;
  const pageTimes = model.pageTimes;
  const rootRel = slash(path.relative(projectRoot, model.root));
  const claims = model.claims;
  const entries = entryPoints(model);
  const entryRes = config.entries.map(globRe);

  // files
  const files = code.map((f) => {
    const text = READ.test(f) ? readHead(path.join(projectRoot, f)) : null;
    const lines = text ? text.split('\n').length : null;
    const imports = [...new Set((model.graph.edges.get(f) || []).map((e) => e.to).filter(Boolean))];
    const importers = by.get(f) || [];
    const isEntry = entries.has(f) || entryRes.some((re) => re.test(f)) || ENTRY.test(f) || TESTISH.test(f) || (text && (/^#!/.test(text) || /if\s+__name__\s*==\s*['"]__main__['"]/.test(text)));
    const times = hist.get(f) || [];
    return {
      path: f, area: areaOf(f, model.areas)?.name || null, lines,
      pages: claimsOf(f, claims).map((c) => c.page.id),
      imports, importedBy: importers, churn: times.length, last: times[0] || null,
      unused: GRAPH.test(f) && !importers.length && !isEntry,
    };
  });
  const fileByPath = new Map(files.map((f) => [f.path, f]));

  // pages
  const trust = h.trust;
  const decisionsFor = new Map();
  for (const p of pages.filter((q) => q.type === 'decision')) {
    for (const t of new Set([...p.links, ...p.about, ...p.replaces, ...bodyRefs(p.body)])) decisionsFor.set(t, [...(decisionsFor.get(t) || []), p.id]);
  }
  const pageData = pages.map((p) => {
    const t = trust.get(p.id);
    const refs = bodyRefs(stripHistory(p.body));
    const out = new Set(), inn = new Set();
    for (const c of claims.filter((x) => x.page === p)) {
      for (const f of files.filter((x) => x.path === c.at || x.path.startsWith(c.at + '/'))) {
        for (const i of f.imports) for (const q of fileByPath.get(i)?.pages || []) if (q !== p.id) out.add(q);
        for (const i of f.importedBy) for (const q of fileByPath.get(i)?.pages || []) if (q !== p.id) inn.add(q);
      }
    }
    const pAreas = new Set([p.fields.area].filter((a) => typeof a === 'string' && a));
    for (const c of p.code) { const a = areaOf(c.split('#')[0].replace(/\/$/, ''), model.areas); if (a) pAreas.add(a.name); }
    const facts = t ? [...t.failing.map((f) => ({ line: f.line, ok: false })), ...factLines(p.body).filter((l) => !t.failing.some((f) => f.line === l)).map((line) => ({ line, ok: true }))]
      : factLines(p.body).map((line) => ({ line, ok: null }));
    const decisions = new Set([...(decisionsFor.get(p.id) || [])]);
    for (const r of [...p.links, ...p.about, ...refs]) if (byId.get(r)?.type === 'decision') decisions.add(r);
    decisions.delete(p.id);
    return {
      id: p.id, title: p.title, status: p.status, type: p.type || '', summary: p.summary, areas: [...pAreas],
      body: stripHistory(p.body).replace(/^\s*\n/, ''), file: `${rootRel}/${p.file}`,
      links: p.links.filter((l) => byId.has(l)), about: p.about.filter((l) => byId.has(l)), replaces: p.replaces.filter((l) => byId.has(l)),
      refs: refs.filter((r) => byId.has(r)), supersededBy: p.superseded_by || '',
      code: p.code, facts, recheck: !!t && t.state !== 'confirmed', changed: pageTimes.get(`${rootRel}/${p.file}`) || null,
      uses: [...out].sort(), usedBy: [...inn].sort(), decisions: [...decisions].sort(),
    };
  });

  // areas
  const areas = areaSummaries(model).map((s) => ({
    name: s.area.name, title: s.area.title || '', purpose: s.area.purpose || '', folders: s.area.folders, files: s.files.length,
    lines: s.files.reduce((n, f) => n + (fileByPath.get(f)?.lines || 0), 0),
    pages: s.pages.map((p) => p.id), byStatus: s.byStatus,
    uses: Object.fromEntries((s.uses || []).map((u) => [u, (model.uses.get(s.area.name)?.get(u) || []).length])), usedBy: s.usedBy,
    churn: s.files.reduce((n, f) => n + (fileByPath.get(f)?.churn || 0), 0),
    unresolved: importCounts(model, s.area.name).imports.unresolved, unparsed: importCounts(model, s.area.name).unparsed.count,
  }));

  // boundaries
  const boundaries = [];
  for (const p of pages) {
    for (const line of factLines(p.body).filter((l) => /^area\s/.test(l))) {
      const fail = trust.get(p.id)?.failing.find((f) => f.line === line);
      const b = parseBoundary(line);
      const r = b && fail ? evalBoundary(b, { areas: model.areas, uses: model.uses }) : null;
      const edges = [...new Set((r?.breaks || []).map((e) => `${b.from}>${areaOf(e.to.replace(/\/$/, '/x'), model.areas)?.name}`))].map((k) => k.split('>'));
      boundaries.push({ line, page: p.id, ok: fail ? false : ACTIVE.includes(p.status) ? true : null, note: fail?.note || '', edges });
    }
  }

  // this week
  const weekAgo = now - 7 * DAY;
  const week = {
    pages: pageData.filter((p) => p.changed && p.changed >= weekAgo).map((p) => p.id),
    files: files.filter((f) => f.last && f.last >= weekAgo).sort((a, b) => b.last - a.last).map((f) => f.path),
  };

  // plan
  const plan = pageData.filter((p) => p.status === 'planned').map((p) => {
    const needs = [...new Set([...p.links, ...p.refs])].filter((id) => { const q = byId.get(id); return q && !ACTIVE.includes(q.status) && !GONE.includes(q.status); });
    const touches = p.code.map((c) => c.split('#')[0]);
    return { id: p.id, needs, touches, idleDays: p.changed ? Math.floor((now - p.changed) / DAY) : null };
  });

  // prune
  const droppedLeft = pageData.filter((p) => GONE.includes(p.status)).map((p) => ({
    page: p.id, files: p.code.map((c) => c.split('#')[0].replace(/\/$/, '')).filter((f) => fs.existsSync(path.join(projectRoot, f))),
    holding: p.facts.filter((f) => f.ok !== false && !/absent$/.test(f.line)).length,
  })).filter((d) => d.files.length);
  const prune = {
    unused: files.filter((f) => f.unused).map((f) => f.path),
    droppedLeft,
    thin: areas.filter((a) => a.files >= 8 && a.pages.length * 15 < a.files).map((a) => ({ area: a.name, files: a.files, pages: a.pages.length })),
    hot: files.filter((f) => f.churn >= 3).sort((a, b) => b.churn - a.churn).slice(0, 15).map((f) => ({ file: f.path, churn: f.churn })),
    core: files.filter((f) => f.importedBy.length >= 2).sort((a, b) => b.importedBy.length - a.importedBy.length).slice(0, 15).map((f) => ({ file: f.path, importers: f.importedBy.length })),
  };
  // from the usage counters (specdoc prune): pages never delivered nor owed, small pages to merge
  const usage = pruneSuggestions(model, undefined, { now: now * 1000 });
  Object.assign(prune, { idle: usage.idle, merge: usage.merge, usage: { days: usage.days, counted: usage.counted, enough: usage.enough } });

  const head = git(projectRoot, 'rev-parse', '--short', 'HEAD');
  // history (time slider) and changes (what this change touched): null outside git; history off with "map": { "history": false }
  const historyBlock = config.map?.history === false ? null : historySamples(model);
  const changesBlock = changesSince(projectRoot, model);
  return {
    history: historyBlock, changes: changesBlock,
    project: { name: about.name, about: about.about, generated: new Date(now * 1000).toISOString(), commit: head ? head.trim() : null, parser: model.graph.parser, tool, pagesRoot: rootRel },
    health: { progress: h.progress, confirmed: h.confirmed, changed: h.changed, wrong: h.wrong, owed: h.owed, byStatus: h.byStatus },
    areas, pages: pageData, files, boundaries, week, plan, prune,
  };
}

// The HTML file: the client (lib/map.css, lib/map.js) and the data, inlined. No network, no install.
export function renderMap(data, { skin = 'paper' } = {}) {
  const css = fs.readFileSync(path.join(HERE, 'map.css'), 'utf8');
  const js = fs.readFileSync(path.join(HERE, 'map-place.js'), 'utf8') + '\n' + fs.readFileSync(path.join(HERE, 'map.js'), 'utf8');
  const json = JSON.stringify({ ...data, skins: SKINS, skin }).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<!DOCTYPE html>
<html lang="en" data-skin="${esc(skin)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>${esc(data.project.name)}: map</title>
<style>
${css}
</style>
</head>
<body>
<div id="app" aria-live="polite"><noscript>This map needs JavaScript.</noscript></div>
<script type="application/json" id="data">${json}</script>
<script>
${js}
</script>
</body>
</html>
`;
}

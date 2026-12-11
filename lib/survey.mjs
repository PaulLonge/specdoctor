// specdoctor v6: survey (5). Drafts areas, page skeletons and suggested facts for an existing project in seconds, with the
// cheap heuristic (file + symbol + current value). The model (or the agent) writes only purpose and why. Also `suggest`.

import fs from 'node:fs';
import path from 'node:path';
import { parseFact, evalFact, anchorIssue, slash, GONE, factLines, CONFIG_FILE, readText } from '../specdoc.mjs';
import { areaOf, claimsOf, codeFiles, regexSymbols, rankFiles } from './project.mjs';

const TESTISH = /(^|\/)(__tests__|tests?|spec|fixtures?|__mocks__)\/|\.(test|spec)\.[^/]+$|(^|\/)test_[^/]+\.py$|_test\.py$/i;
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'page';
const words = (s) => s.replace(/[-_.]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
const title = (s) => { const w = words(s); return w.charAt(0).toUpperCase() + w.slice(1); };
const stemOf = (f) => path.posix.basename(f).replace(/\.[^.]+$/, '').replace(/^index$/, path.posix.basename(path.posix.dirname(f)));
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

// The symbol a file is about: one named like the file, else its one exported function or class; null for the whole file.
export function mainSymbol(file, symbols, projectRoot) {
  const pub = symbols.filter((s) => s.exported && s.kind !== 'const');
  const named = pub.filter((s) => norm(s.name) === norm(stemOf(file)));
  const pick = named.length === 1 ? named[0] : pub.length === 1 ? pub[0] : null;
  if (!pick || anchorIssue(projectRoot, `${file}#${pick.name}`)) return null;
  return pick.name;
}

// Facts the code proves today: constants with a literal value (NAME = value), up to n, each checked to hold.
export function constantFacts(file, symbols, projectRoot, n = 4) {
  const out = [];
  for (const s of symbols) {
    if (out.length >= n) break;
    if (s.kind !== 'const' || s.value == null || !/^[A-Z][A-Z0-9_]{2,}$/.test(s.name)) continue;
    const line = `${file}: ${s.name} = ${s.value}`;
    const f = parseFact(line);
    if (f && evalFact(f, projectRoot).ok) out.push(line);
  }
  return out;
}

// The survey plan: { areas: [{ name, folders, files, uses }], pages: [{ id, title, area, type, code, facts, summary, body }] }.
// Files some page already claims are skipped; ids never collide with existing pages.
export function surveyPlan(model, byId, { perArea = 5, max = 40 } = {}) {
  const { projectRoot } = model;
  const claims = model.claims.filter((c) => !GONE.includes(c.page.status));
  const by = model.importedBy;
  const taken = new Set(byId.keys());
  const id = (base) => { let s = slug(base), i = 2; while (taken.has(s)) s = `${slug(base)}-${i++}`; taken.add(s); return s; };
  const areas = [];
  const pages = [];
  const titles = new Set([...byId.values()].map((p) => p.title.toLowerCase()));
  const uniqueTitle = (t, area) => { const u = titles.has(t.toLowerCase()) ? `${t} (${area})` : t; titles.add(u.toLowerCase()); return u; };
  for (const a of model.areas) {
    const files = codeFiles(model.files).filter((f) => !model.exempt(f) && areaOf(f, model.areas) === a);
    if (!files.length) continue;
    const uses = [...(model.uses.get(a.name) || new Map()).keys()].sort();
    areas.push({ name: a.name, folders: a.folders, files: files.length, uses, purpose: a.purpose || '' });
    const open = files.filter((f) => !TESTISH.test(f) && !claimsOf(f, claims).length);
    const changing = new Set(rankFiles(model, open).filter((r) => r.changing).map((r) => r.file)); // still changing: settled files first
    const ranked = open.map((f) => {
      const syms = model.graph.symbols.get(f) || [];
      return { f, syms, changing: changing.has(f), score: (by.get(f)?.length || 0) * 3 + syms.filter((s) => s.exported).length + (/\.html?$/.test(f) ? 2 : 0) };
    }).filter((x) => x.score > 0).sort((x, y) => x.changing - y.changing || y.score - x.score || x.f.localeCompare(y.f)).slice(0, perArea);
    const featureIds = [];
    const aid = id(`area-${a.name}`);
    for (const { f, syms, changing: busy } of ranked) {
      if (pages.length >= max) break;
      const sym = mainSymbol(f, syms, projectRoot);
      const pid = id(stemOf(f) === a.name ? `${a.name}-${path.posix.basename(f)}` : stemOf(f));
      featureIds.push(pid);
      const importers = by.get(f) || [];
      const exported = syms.filter((s) => s.exported).map((s) => s.name);
      pages.push({
        id: pid, title: uniqueTitle(title(sym || stemOf(f)), a.name), area: a.name, type: '', ...(busy ? { changing: true } : {}), code: [sym ? `${f}#${sym}` : f], facts: constantFacts(f, syms, projectRoot),
        summary: `(survey draft: what ${sym || path.posix.basename(f)} is for)`,
        body: [`Part of [[${aid}]]. ${importers.length ? `Used by ${importers.length} file${importers.length > 1 ? 's' : ''} (${importers.slice(0, 3).join(', ')}${importers.length > 3 ? ', ...' : ''}).` : 'Nothing in the project imports it (an entry point, or unused).'}`,
          exported.length ? `Defines: ${exported.slice(0, 8).join(', ')}${exported.length > 8 ? ', ...' : ''}.` : '',
          '', '<!-- survey: write why it is this way: the choices, the limits, what it must never do. -->'].filter((l, i) => l || i > 1).join('\n'),
      });
    }
    const boundary = `area ${a.name} uses ${uses.length ? `only ${uses.join(', ')}` : 'nothing'}`;
    pages.push({
      id: aid, title: `${title(a.name)} (area)`, area: a.name, type: 'area', code: [], facts: [boundary],
      summary: `(survey draft: what the ${a.name} area is for)`,
      body: [`Folders: ${a.folders.map((x) => (x ? `${x}/` : 'root files')).join(', ')} (${files.length} code files).${uses.length ? ` Uses ${uses.join(', ')} (from its imports).` : ''}`,
        featureIds.length ? `Main parts: ${featureIds.map((x) => `[[${x}]]`).join(', ')}.` : '',
        'The boundary fact below is how the area is wired today; keep it, tighten it, or delete it if it is an accident.',
        '', '<!-- survey: write what this area is for and what belongs in it. -->'].filter(Boolean).join('\n'),
      _first: true,
    });
  }
  // area pages first, then their parts
  pages.sort((x, y) => (y._first ? 1 : 0) - (x._first ? 1 : 0));
  for (const p of pages) delete p._first;
  return { areas, pages };
}

// A page file's text from a plan entry.
export function pageText(p, status = 'built') {
  const head = ['---', `id: ${p.id}`, `title: ${p.title}`, `status: ${status}`, `summary: ${p.summary}`];
  if (p.type) head.push(`type: ${p.type}`);
  head.push(`area: ${p.area}`);
  if (p.code.length) head.push(`code: [${p.code.join(', ')}]`);
  head.push('---');
  const facts = p.facts.length ? ['', '```facts', ...p.facts, '```'] : [];
  return [...head, p.body, ...facts, ''].join('\n');
}

// Writes the plan: specdoc.json areas (when none are configured) and page files (never overwriting). Returns lines.
export function writeSurvey(plan, root, config) {
  const out = [];
  const cfgPath = path.join(root, CONFIG_FILE);
  fs.mkdirSync(root, { recursive: true });
  if (!config.areas) {
    let data = {};
    try { data = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); } catch { /* new */ }
    data.areas = Object.fromEntries(plan.areas.map((a) => [a.name, a.purpose ? { folders: a.folders, purpose: a.purpose } : a.folders.length === 1 ? a.folders[0] : a.folders]));
    fs.writeFileSync(cfgPath, JSON.stringify(data, null, 2) + '\n');
    out.push(`wrote ${plan.areas.length} areas to ${CONFIG_FILE}`);
  }
  let n = 0;
  for (const p of plan.pages) {
    const file = path.join(root, p.type === 'area' ? '' : slug(p.area), `${p.id}.md`);
    if (fs.existsSync(file)) { out.push(`left alone ${slash(path.relative(root, file))} (exists)`); continue; }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, pageText(p));
    n++;
  }
  out.push(`wrote ${n} page drafts`);
  return out;
}

// What the agent does next (the llm "agent" route, and the default): fill purpose and why, then stamp.
export function surveyBrief(plan, { tool = 'specdoc', rootRel = 'docs/pages' } = {}) {
  return [
    `specdoctor survey: ${plan.areas.length} areas, ${plan.pages.length} page drafts in ${rootRel}/. The code facts are proved; the words are not written yet.`,
    'For each draft: read the files it claims, then replace the "(survey draft: ...)" summary with one line on what it is for, and the',
    '<!-- survey: ... --> comment with a few lines on why it is this way. Rename or merge pages that are the same thing; delete ones not worth a page.',
    `Area pages: the "area X uses only ..." fact is today's wiring; keep, tighten or delete it. Purposes can also go in ${rootRel}/specdoc.json "areas".`,
    `Then: ${tool} stamp --all, ${tool} index, ${tool} check.`,
  ].join('\n');
}

// Suggested facts for a page (the mex heuristic): constants in the files it claims whose current value its text states.
export function suggestFacts(p, model) {
  const { projectRoot } = model;
  const have = new Set(factLines(p.body));
  const text = `${p.summary}\n${p.body}`;
  const out = [];
  const files = new Set(p.code.map((c) => c.split('#')[0]).filter((f) => { try { return fs.statSync(path.join(projectRoot, f)).isFile(); } catch { return false; } }));
  for (const m of text.matchAll(/[\w./-]+\.(?:m?[jt]sx?|py|json|go|rs|rb)/g)) { try { if (fs.statSync(path.join(projectRoot, m[0])).isFile()) files.add(m[0]); } catch { /* not a file */ } }
  for (const f of files) {
    const syms = model.graph.symbols.get(f) || regexSymbols(readText(path.join(projectRoot, f)), f);
    for (const s of syms) {
      if (s.kind !== 'const' || s.value == null) continue;
      const bare = s.value.replace(/^(['"`])(.*)\1$/, '$2').replace(/_/g, '');
      const named = new RegExp(`\\b${s.name}\\b`).test(text);
      const valued = bare.length > 0 && new RegExp(`(^|[^\\w.])${bare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\w]|$)`).test(text);
      if (!named && !(valued && /^[A-Z][A-Z0-9_]+$/.test(s.name) && !/^[01]$/.test(bare))) continue;
      const line = `${f}: ${s.name} = ${s.value}`;
      const fact = parseFact(line);
      if (!have.has(line) && fact && evalFact(fact, projectRoot).ok) out.push({ line, why: named ? `the page names ${s.name}` : `the page states ${bare}` });
    }
  }
  return out;
}

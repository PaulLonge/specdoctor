// SARIF 2.1.0 output for `check --sarif` and the GitHub Action: findings in GitHub's code scanning tab.
// Input is the `check --json` shape ({ errors, warnings, known?, fixed? }), so the CLI and the action share one writer.
//
// Locations: a finding is a disagreement between a page and the code, and the page is where it is fixed, so the PRIMARY
// location is always the page file (line 1: findings carry no page line). Code is a relatedLocation, with a line when the
// finding names one (a boundary break `src/ui/banner.js:2`) and line 1 for the claimed file of a stale entry.
import path from 'node:path';
import { classify, keyOf, KIND_INFO } from './baseline.mjs';

export const SARIF_SCHEMA = 'https://json.schemastore.org/sarif-2.1.0.json';
const LEVEL = { error: 'error', warning: 'warning', info: 'note' };

// opts: { pagesDir } the pages folder relative to the repository root (uris are repo-relative), { codeBase } the project folder
// relative to the repository root ('' when they are the same), { version }.
export function toSarif(data, opts = {}) {
  const pagesDir = (opts.pagesDir || 'docs/pages').replace(/\\/g, '/').replace(/\/+$/, '');
  const base = (opts.codeBase || '').replace(/\\/g, '/').replace(/\/+$/, '');
  const inRepo = (p) => (base ? `${base}/${p}` : p);
  const uriOf = (f) => (f.file && f.file.endsWith('.md') ? `${pagesDir}/${f.file}` : f.file || pagesDir);
  const loc = (uri, line) => ({ physicalLocation: { artifactLocation: { uri }, region: { startLine: line || 1 } } });

  const all = [
    ...(data.errors || []).map((f) => ({ ...f, level: 'error' })),
    ...(data.warnings || []).map((f) => ({ ...f, level: 'warning' })),
    ...(data.known || []).map((f) => ({ ...f, known: true })),
  ];
  const used = new Set();
  const results = all.map((f) => {
    const { kind, target } = classify(f);
    used.add(kind);
    const result = {
      ruleId: `specdoctor/${kind}`,
      level: f.known ? 'note' : LEVEL[f.level] || 'warning',
      message: { text: f.id ? `${f.id}: ${f.message}` : f.message },
      locations: [loc(uriOf(f))],
      partialFingerprints: { 'specdoctorKey/v1': keyOf(f) },
    };
    const related = [];
    const brk = /([^\s"()]+):(\d+) imports "/.exec(f.message);
    if (brk) related.push(loc(inRepo(brk[1]), Number(brk[2])));
    else if (kind === 'stale' && target && !/\s/.test(target)) related.push(loc(inRepo(target.split('#')[0].replace(/\/$/, ''))));
    if (related.length) result.relatedLocations = related.map((l, id) => ({ id, ...l }));
    if (f.known) { result.baselineState = 'unchanged'; result.suppressions = [{ kind: 'external', justification: 'known finding in specdoc-baseline.json' }]; }
    else if (data.known || data.fixed) result.baselineState = 'new';
    return result;
  });
  const rules = [...used].sort().map((kind) => ({
    id: `specdoctor/${kind}`,
    name: kind,
    shortDescription: { text: KIND_INFO[kind] || KIND_INFO.other },
    helpUri: 'https://github.com/PaulLonge/specdoctor',
    defaultConfiguration: { level: 'warning' },
  }));
  return {
    $schema: SARIF_SCHEMA,
    version: '2.1.0',
    runs: [{
      tool: { driver: { name: 'specdoctor', informationUri: 'https://github.com/PaulLonge/specdoctor', ...(opts.version ? { version: opts.version } : {}), rules } },
      results,
    }],
  };
}

export const sarifText = (data, opts) => JSON.stringify(toSarif(data, opts), null, 2) + '\n';

// The project folder relative to the repository root, for code uris (the repository root is GITHUB_WORKSPACE or the git root).
export const relBase = (repoRoot, projectRoot) => path.relative(repoRoot, projectRoot).split(path.sep).join('/');

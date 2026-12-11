// CI glue for the GitHub Action (action.yml): runs `check --json`, turns the findings into workflow annotations and a markdown
// job summary, and decides the exit code from `fail-on`. Pure functions are exported for tests; main() does the I/O.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sarifText, relBase } from './sarif.mjs';

export const FAIL_ON = ['error', 'warning', 'none'];

// Workflow-command escaping (message and property values).
const escData = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escProp = (s) => escData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');
const escCell = (s) => String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

const isStale = (f) => /changed since stamped$/.test(f.message);

// The problem text: a stale entry is a request to re-read, the rest as reported.
const problemOf = (f) => (isStale(f) ? `${f.message} (re-read the page, then stamp)` : f.message);

// raw: { status, stdout, stderr } from running `check --json`. Returns { annotations, summary, failed, counts }.
// opts: { pagesDir } where the pages live relative to the workspace (annotation paths), { failOn }.
export function report(raw, opts = {}) {
  const failOn = opts.failOn || 'error';
  const pagesDir = (opts.pagesDir || 'docs/pages').replace(/\\/g, '/').replace(/\/+$/, '');
  let data = null;
  try { data = JSON.parse(raw.stdout); } catch { /* handled below */ }
  if (!data || !Array.isArray(data.errors) || !Array.isArray(data.warnings)) {
    const why = (raw.stderr || raw.stdout || `check exited ${raw.status}`).trim();
    const message = `specdoctor check could not run: ${why}`;
    return {
      annotations: [`::error title=specdoctor::${escData(message)}`],
      summary: `## specdoctor\n\n:x: ${message}\n`,
      failed: true,
      counts: { errors: 1, warnings: 0, stale: 0 },
    };
  }
  const rows = [...data.errors.map((f) => ({ ...f, level: 'error' })), ...data.warnings.map((f) => ({ ...f, level: 'warning' }))];
  const fileOf = (f) => (f.file && f.file.endsWith('.md') ? `${pagesDir}/${f.file}` : f.file ? f.file : pagesDir);
  const annotations = rows.map((f) => (
    `::${f.level} file=${escProp(fileOf(f))},line=1,title=${escProp(f.id ? `specdoctor: ${f.id}` : 'specdoctor')}::${escData(problemOf(f))}`));
  const stale = data.warnings.filter(isStale).length;
  const counts = { errors: data.errors.length, warnings: data.warnings.length, stale, known: (data.known || []).length, fixed: (data.fixed || []).length };
  const failed = failOn === 'none' ? false : failOn === 'warning' ? rows.length > 0 : data.errors.length > 0;

  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const lines = ['## specdoctor', ''];
  if (!rows.length) lines.push(':white_check_mark: Every page checks clean.', '');
  else {
    lines.push(`${failed ? ':x:' : ':warning:'} ${plural(counts.errors, 'error')}, ${plural(counts.warnings, 'warning')}` +
      (stale ? ` (${plural(stale, 'entry')} changed since stamped: please re-read the page, then \`specdoc stamp\`)` : '') + '.', '');
    lines.push('| Level | Page | Problem | File |', '| --- | --- | --- | --- |');
    for (const f of rows) lines.push(`| ${f.level === 'error' ? ':x: error' : ':warning: warning'} | ${escCell(f.id || '-')} | ${escCell(problemOf(f))} | \`${escCell(fileOf(f))}\` |`);
    lines.push('');
  }
  // baselined findings (docs/pages/specdoc-baseline.json) are not annotations, errors or failures: one line says how many
  if (counts.known) lines.push(`${plural(counts.known, 'known finding')} in the baseline (not counted).`, '');
  if (counts.fixed) lines.push(`${plural(counts.fixed, 'baselined finding')} fixed: run \`specdoc check --baseline-write\` to remove ${counts.fixed === 1 ? 'it' : 'them'} from the baseline.`, '');
  lines.push(`<sub>fail-on: ${failOn}</sub>`, '');
  return { annotations, summary: lines.join('\n'), failed, counts };
}

export function parseArgs(argv) {
  const o = { path: '.', pages: 'docs/pages', failOn: 'error' };
  const map = { '--path': 'path', '--pages': 'pages', '--fail-on': 'failOn', '--tool': 'tool', '--input': 'input', '--sarif': 'sarif' };
  for (let i = 0; i < argv.length; i += 2) {
    if (!map[argv[i]] || argv[i + 1] === undefined) throw new Error(`bad argument ${argv[i]}`);
    o[map[argv[i]]] = argv[i + 1];
  }
  if (!FAIL_ON.includes(o.failOn)) throw new Error(`fail-on must be one of: ${FAIL_ON.join(', ')}`);
  return o;
}

function main(argv) {
  const o = parseArgs(argv);
  const project = path.resolve(o.path);
  const pagesAbs = path.resolve(project, o.pages);
  let raw;
  if (o.input) raw = { status: 0, stdout: fs.readFileSync(o.input, 'utf8'), stderr: '' }; // replay saved check output
  else {
    const tool = o.tool || fileURLToPath(new URL('../specdoc.mjs', import.meta.url));
    const r = spawnSync(process.execPath, [tool, 'check', '--json', '--root', pagesAbs, '--project', project], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    raw = { status: r.status, stdout: r.stdout || '', stderr: r.stderr || (r.error ? String(r.error) : '') };
  }
  const rel = path.relative(process.env.GITHUB_WORKSPACE || process.cwd(), pagesAbs).split(path.sep).join('/');
  const out = report(raw, { pagesDir: rel, failOn: o.failOn });
  if (o.sarif) {
    let data = null;
    try { data = JSON.parse(raw.stdout); } catch { /* no check output: no SARIF */ }
    if (data) fs.writeFileSync(path.resolve(process.env.GITHUB_WORKSPACE || process.cwd(), o.sarif), sarifText(data, { pagesDir: rel, codeBase: relBase(process.env.GITHUB_WORKSPACE || process.cwd(), project) }));
  }
  for (const a of out.annotations) process.stdout.write(a + '\n');
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, out.summary);
  else process.stdout.write('\n' + out.summary);
  return out.failed ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { process.stderr.write(`specdoctor ci: ${e.message}\n`); process.exitCode = 2; }
}

// The baseline: today's findings recorded so an existing project adopts specdoctor without failing, and only new problems count.
// Also the finding kinds, shared with the SARIF output. A finding is "the same" next run when page + kind + target are the same;
// the message text is not (it carries numbers and notes that change: "file says 60", word counts, import line numbers).
import fs from 'node:fs';
import path from 'node:path';

export const BASELINE_FILE = 'specdoc-baseline.json';

// A message without its trailing "(note)": the note is how it fails today, not what fails.
function dropNote(s) {
  if (!s.endsWith(')')) return s;
  let depth = 0;
  for (let i = s.length - 1; i >= 0; i--) {
    if (s[i] === ')') depth++;
    else if (s[i] === '(' && --depth === 0) return i > 0 && s[i - 1] === ' ' ? s.slice(0, i - 1) : s;
  }
  return s;
}

// [kind, message pattern, target(match)]: the first pattern that matches names the kind; the target is what the finding is about
// (null: the message with its numbers blanked).
const KINDS = [
  ['fact-fails', /^fact fails: (.*)$/s, (m) => dropNote(m[1])],
  ['malformed-fact', /^malformed fact line: (.*)$/s, (m) => m[1]],
  ['retired-fact-holds', /^retired page's fact still holds: (.*)$/s, (m) => m[1]],
  ['stale', /^(.*) changed since stamped$/s, (m) => m[1]],
  ['no-stamps', /^no stamps\b/, () => ''],
  ['length', /^body is \d+ words/, () => ''],
  ['broken-link', /^(?:(links|replaces|about) entry "(.*)" names no (?:page|file)|\[\[(.*)\]\] in the body names no page)$/, (m) => (m[1] ? `${m[1]}:${m[2]}` : `[[${m[3]}]]`)],
  ['missing-code', /^(?:code path "(.*)" does not exist|sibling not found: (.*))$/, (m) => m[1] ?? m[2]],
  ['anchor', /^(?:anchor not found: (.*)|ambiguous anchor (\S+) )/, (m) => m[1] ?? m[2]],
  ['status', /^status "|^status is superseded|^superseded_by "/, null],
  ['stale-link', /page links to \w+ page "(.*)" \(use about/, (m) => m[1]],
  ['replaces', / replaces \S+, but /, null],
  ['duplicate', /^possible duplicate of (.*)$/, (m) => m[1]],
  ['switch', /^switch |^page says live but switch /, null],
  ['unknown-key', /^unknown (?:header )?key "(.*)"$/, (m) => m[1]],
  ['leftover-markers', /^leftover markers/, () => ''],
  ['terms', /^uses "|is not a number$/, null],
  ['index', /^(?:missing|out of date) \(run: specdoc index\)$/, () => ''],
  ['rules-block', /^(?:rules block in|no rules block in) /, null],
  ['history-block', /history>|history block/, null],
  ['pack-in-pages', /^pack output saved inside/, () => ''],
  ['brief', /^(?:no "## |depth must be|missing required field)/, null],
];

// Short descriptions per kind: the SARIF rules.
export const KIND_INFO = {
  'fact-fails': 'A fact on a page does not hold in the code.',
  'malformed-fact': 'A line in a facts block cannot be read.',
  'retired-fact-holds': 'A retired page states a fact the code still satisfies (old code still runs).',
  stale: 'Code a page claims changed since the page was stamped: re-read the page, then stamp it.',
  'no-stamps': 'An active page claims code but was never stamped.',
  length: 'A page body is at or near the word limit.',
  'broken-link': 'A link, replaces, about or [[id]] names no page or file.',
  'missing-code': 'A code path a page claims does not exist.',
  anchor: 'A claimed anchor (file#symbol) is missing or ambiguous.',
  status: 'A page status is invalid or inconsistent with superseded_by.',
  'stale-link': 'An active page links to a retired or planned page.',
  replaces: 'A replaces relation disagrees with the replaced page.',
  duplicate: 'Two pages look like duplicates (same title, or same code and type).',
  switch: 'A page status disagrees with its feature switch.',
  'unknown-key': 'An unknown header or configuration key.',
  'leftover-markers': 'TODO or TBD left in an active page.',
  terms: 'A teaches/uses term is untaught, out of order or the order is not a number.',
  index: 'INDEX.md is missing or out of date.',
  'rules-block': 'The agent rules block is missing or out of date in a rules file.',
  'history-block': 'A history block is unclosed or unopened.',
  'pack-in-pages': 'A saved pack sits inside the pages root.',
  brief: 'A brief has a missing or invalid field or section.',
  other: 'Another specdoctor finding.',
};

// A message with its numbers blanked.
const norm = (s) => s.replace(/\d+/g, '#').trim();

// What a finding is: { kind, target } from its message alone (findings carry no other detail).
export function classify(f) {
  const msg = String(f.message || '');
  for (const [kind, re, target] of KINDS) {
    const m = re.exec(msg);
    if (m) return { kind, target: target ? target(m) : norm(msg) };
  }
  return { kind: 'other', target: norm(msg) };
}

// The stable key of a finding: page id (or the file when it has no page) + kind + target.
export function keyOf(f) {
  const { kind, target } = classify(f);
  return `${f.id || f.file}|${kind}|${target}`;
}

// The keys of a finding. Usually one; a finding that aggregates parts (a broken boundary lists the imports breaking it) has one
// key per part, so a new part is never hidden by the known ones: `page|boundary|fact line|file->specifier` (no line number).
export function keysOf(f) {
  if (!Array.isArray(f.imports) || !f.imports.length) return [keyOf(f)];
  const { target } = classify(f);
  return f.imports.map((i) => `${f.id || f.file}|boundary|${target}|${i}`);
}

const baselinePath = (root) => path.join(root, BASELINE_FILE);

// The baseline of a pages root: { keys: Set } or null when there is none. A broken file throws a plain Error.
export function loadBaseline(root) {
  const file = baselinePath(root);
  if (!fs.existsSync(file)) return null;
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`${BASELINE_FILE}: invalid JSON (${e.message})`); }
  if (!data || !Array.isArray(data.findings) || !data.findings.every((x) => x && typeof x.key === 'string')) throw new Error(`${BASELINE_FILE}: must be { "version": 1, "findings": [{ "key": "..." }] }`);
  return { keys: new Set(data.findings.map((x) => x.key)) };
}

// Splits a check result by the baseline: new errors and warnings stay, known ones move to `known` (marked baselined), and
// baseline keys no finding matches any more are `fixed`. Info findings are never baselined.
export function applyBaseline(r, baseline) {
  const seen = new Set();
  const known = [];
  // known only when every key of the finding is in the baseline; otherwise it counts, and its message names the new parts
  const split = (list) => list.filter((f) => {
    const keys = keysOf(f);
    for (const k of keys) if (baseline.keys.has(k)) seen.add(k);
    if (!keys.every((k) => baseline.keys.has(k))) {
      if (f.imports) {
        const fresh = f.imports.filter((_, i) => !baseline.keys.has(keys[i]));
        if (fresh.length < f.imports.length && f.message.endsWith(')')) f.message = `${f.message.slice(0, -1)}; new: ${fresh.join(', ')})`; // inside the note, so the target stays the same
      }
      return true;
    }
    known.push({ ...f, baselined: true });
    return false;
  });
  const errors = split(r.errors);
  const warnings = split(r.warnings);
  const fixed = [...baseline.keys].filter((k) => !seen.has(k)).sort();
  return { ...r, errors, warnings, ok: errors.length === 0, known, fixed };
}

// The baseline file text for a check result run without a baseline: every current error and warning, sorted by key.
export function renderBaseline(r) {
  const byKey = new Map();
  for (const f of [...r.errors, ...r.warnings]) {
    const { kind, target } = classify(f);
    for (const key of keysOf(f)) byKey.set(key, { key, page: f.id || f.file, kind: f.imports ? 'boundary' : kind, target, level: f.level });
  }
  const findings = [...byKey.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return JSON.stringify({ version: 1, note: 'Findings known when written; check reports these as INFO. Rewrite: specdoc check --baseline-write', findings }, null, 2) + '\n';
}

export function writeBaseline(root, r) {
  const text = renderBaseline(r);
  fs.writeFileSync(baselinePath(root), text);
  return JSON.parse(text).findings.length;
}

#!/usr/bin/env node
// specdoc: keep a folder of short design pages honest, and pack any slice of them
// into one standalone markdown file for a reviewer. One file, Node built-ins only:
// to adopt it in another project, copy this file. See README.md next to it.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseBoundary, evalBoundary, projectModel, projectFiles, sourceFiles, exemptFilter, rankFiles, codeFiles, CHURN_DAYS } from './lib/project.mjs';
import { runV6, V6_COMMANDS, installHooks, installMcp } from './lib/cli.mjs';
import { trailAppend } from './lib/trail.mjs';
import { readTodos, todoProblems } from './lib/todo.mjs';
import { loadBaseline, applyBaseline, writeBaseline, BASELINE_FILE } from './lib/baseline.mjs';
import { sarifText } from './lib/sarif.mjs';
import { codeFamily, codeText } from './lib/codetext.mjs';
import { relevanceContext, pageVerdict, verdictNote } from './lib/relevance.mjs';

export const STATUSES = ['planned', 'sketch', 'built', 'on-preview', 'live', 'dropped', 'superseded'];
const INDEX_ORDER = ['live', 'on-preview', 'built', 'sketch', 'planned', 'dropped', 'superseded'];
const REQUIRED = ['id', 'title', 'status', 'summary'];
const LIST_KEYS = ['links', 'replaces', 'about', 'code']; // entries that resolve and carry stamps
const TERM_KEYS = ['teaches', 'uses'];
const SINGLE_KEYS = [...REQUIRED, 'verified', 'superseded_by', 'type', 'area'];
const KNOWN_KEYS = [...SINGLE_KEYS, ...LIST_KEYS, ...TERM_KEYS, 'switch']; // plus the order key (specdoc.json orderKey)
const BRIEF_KEYS = ['title', 'ids', 'depth', 'full', 'data'];
const CONFIG_KEYS = ['maxWords', 'orderKey', 'switches', 'coverage', 'rules', 'areas', 'aliases', 'parsers', 'llm', 'decisions', 'map', 'entries', 'mapIgnore', 'project', 'hooks', 'human'];
const ACTIVE = ['live', 'built', 'on-preview'];
const GONE = ['dropped', 'superseded'];
const INDEX_FILE = 'INDEX.md';
const DEFAULT_ROOT = 'docs/pages';
const CONFIG_FILE = 'specdoc.json';
const BRIEFS_DIR = 'briefs';
const PACK_MARK = '<!-- specdoc pack';
const REF = /\[\[([^[\]\s]+)\]\]/g; // [[page-id]]
const STAMPED = /^(.*)@([0-9a-f]{8})$/; // entry@3f2a1c9b
const FENCE = /^\s*(```|~~~)/;
const FACTS_OPEN = /^\s*(```|~~~)\s*facts\s*$/;
const HISTORY_TAG = /<!--\s*(\/?)history\s*-->/g;
const HISTORY_BLOCK = /<!--\s*history\s*-->[\s\S]*?<!--\s*\/history\s*-->/g;
const MARKERS = /\bTODO|\bTBD\b|\?\?\?|NEEDS CLARIFICATION/g;

export class UsageError extends Error {}

// ---------- header parsing ----------

// Parses the `---` header. Returns { fields, raw, body } or { error }.
// Syntax: `key: value` per line; `[a, b, c]` is a list; an empty value is ''. One pair of matching surrounding
// quotes is stripped from a scalar value (raw keeps the value as written).
export function parseHeader(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  if (lines[0].trim() !== '---') return { error: 'missing header (file must start with a --- line)' };
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  if (end < 0) return { error: 'malformed header: no closing --- line' };
  const fields = {};
  const raw = {};
  for (let i = 1; i < end; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const m = /^([A-Za-z_][\w-]*)\s*:(.*)$/.exec(line);
    if (!m) return { error: `malformed header line ${i + 1}: "${line.trim()}"` };
    const [, key, value] = m;
    if (key in fields) return { error: `malformed header: key "${key}" appears twice` };
    const v = value.trim();
    if (v.startsWith('[')) {
      if (!v.endsWith(']')) return { error: `malformed header line ${i + 1}: list not closed with ]` };
      fields[key] = v.slice(1, -1).split(',').map((s) => s.trim()).filter(Boolean);
    } else {
      raw[key] = v;
      fields[key] = v.replace(/^(["'])(.*)\1$/s, '$2');
    }
  }
  return { fields, raw, body: lines.slice(end + 1).join('\n') };
}

// A body with fenced code blocks and `inline code` blanked out (same length, newlines kept), so syntax shown as code is
// not read as syntax: [[id]] references, history markers and leftover markers are read from this.
const INLINE_CODE = /(`+)[^`\n]*?\1/g;
function proseOnly(body) {
  let fenced = false;
  const blank = (s) => s.replace(/[^\n]/g, ' ');
  return body.split('\n').map((line) => {
    if (FENCE.test(line)) { fenced = !fenced; return blank(line); }
    return fenced ? blank(line) : line.replace(INLINE_CODE, blank);
  }).join('\n');
}

// Unique [[id]] references in a body, in order of appearance (not inside code: a page may show the syntax as an example).
export function bodyRefs(body) {
  return [...new Set([...proseOnly(body).matchAll(REF)].map((m) => m[1]))];
}

export const splitStamp = (entry) => {
  const m = STAMPED.exec(entry);
  return m ? { target: m[1], stamp: m[2] } : { target: entry, stamp: null };
};
// The body without its history blocks (markers shown as code do not count).
export const stripHistory = (body) => {
  const cuts = [...proseOnly(body).matchAll(HISTORY_BLOCK)];
  let out = '', at = 0;
  for (const m of cuts) { out += body.slice(at, m.index); at = m.index + m[0].length; }
  return out + body.slice(at);
};
const countWords = (text) => text.split(/\s+/).filter(Boolean).length;
const NEAR_LIMIT = 0.9; // check warns from this share of maxWords up
// The body without its ```facts blocks (fences included).
export const stripFacts = (body) => {
  let state = null; // as in factLines: null outside fences, 'facts' in a facts block, 'code' in any other fence
  return body.split('\n').filter((raw) => {
    if (state === null && FACTS_OPEN.test(raw)) { state = 'facts'; return false; }
    const was = state;
    if (FENCE.test(raw)) state = state ? null : 'code';
    return was !== 'facts';
  }).join('\n');
};
const asList = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const splitList = (v) => asList(v).flatMap((s) => s.split(',')).map((s) => s.trim()).filter(Boolean);
const term = (t) => t.trim().toLowerCase();
// A links/replaces/about entry with a slash or a # is a file path, maybe with an anchor (page ids never contain one).
const isFileRef = (target) => /[\\/#]/.test(target);
// `path#anchor` -> { file, anchor } (anchor null when there is none; a path may not contain #).
export const splitAnchor = (target) => {
  const at = target.indexOf('#');
  return at < 0 || at === target.length - 1 ? { file: at < 0 ? target : target.slice(0, -1), anchor: null } : { file: target.slice(0, at), anchor: target.slice(at + 1) };
};
// True when target (from the project root) lies outside it: a sibling repo.
const isOutside = (projectRoot, target) => {
  const r = path.relative(projectRoot, path.resolve(projectRoot, target));
  return r === '..' || r.startsWith('..' + path.sep) || path.isAbsolute(r);
};

// Problem with the history markers in a body, or null.
function historyProblem(body) {
  let open = false;
  for (const m of proseOnly(body).matchAll(HISTORY_TAG)) {
    if (m[1] && !open) return '<!-- /history --> without an opening <!-- history -->';
    if (!m[1] && open) return 'unclosed <!-- history --> block (a second one opens before it closes)';
    open = !m[1];
  }
  return open ? 'unclosed <!-- history --> block' : null;
}

// Leftover markers (TODO, TBD, ???, NEEDS CLARIFICATION) outside code (fences and inline), unique, in order.
function leftoverMarkers(body) {
  const found = new Set();
  for (const m of proseOnly(body).matchAll(MARKERS)) found.add(m[0]);
  return [...found];
}

// ---------- stamps ----------

const hash8 = (s, enc) => crypto.createHash('sha256').update(s, enc).digest('hex').slice(0, 8);
// A file's text (BOM dropped, CRLF as LF). One run reads a file once: many facts name the same file. Keyed by size and mtime,
// so a long-running serve or MCP process still sees edits. Throws, like fs.readFileSync, when the file cannot be read.
const readMemo = new Map();
const readText = (abs) => {
  const st = fs.statSync(abs);
  const key = `${st.size}:${st.mtimeMs}`;
  const hit = readMemo.get(abs);
  if (hit?.key === key) return hit.text;
  const text = fs.readFileSync(abs, 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n');
  readMemo.set(abs, { key, text });
  return text;
};

// A file's stamps: [the one `stamp` writes, ...older forms still accepted]; [] when it is not a readable file. A code file
// (lib/codetext.mjs knows its language) is stamped on its code: comments removed, whitespace normalised, so a comment or
// formatting edit keeps the stamp. Any file also accepts the older stamp of its bytes with CRLF turned into LF.
const stampMemo = new Map(); // abs -> { key: size:mtime, stamps }: one run reads and scans a file once
function fileStamps(abs) {
  try {
    const st = fs.statSync(abs);
    if (!st.isFile()) return [];
    const key = `${st.size}:${st.mtimeMs}`;
    const hit = stampMemo.get(abs);
    if (hit?.key === key) return hit.stamps;
    const buf = fs.readFileSync(abs);
    const raw = hash8(buf.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
    const code = codeFamily(abs) ? codeText(buf.toString('utf8'), abs) : null;
    const stamps = code === null ? [raw] : [hash8(code, 'utf8'), raw];
    stampMemo.set(abs, { key, stamps });
    return stamps;
  } catch { return []; }
}
// The stamp `stamp` writes for a file; null when it is not a readable file.
export const fileStamp = (abs) => fileStamps(abs)[0] ?? null;
// A stretch of a file's text (an anchor's extent): its code form first when the file is code, then its text.
export const textStamps = (text, file) => {
  const raw = hash8(text, 'utf8');
  const code = codeFamily(file) ? codeText(text, file) : null;
  return code === null ? [raw] : [hash8(code, 'utf8'), raw];
};

// Absolute paths of every file under dir, skipping dot-folders, node_modules and __pycache__ (compiled Python made folder stamps go stale).
function walkFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) { if (!e.name.startsWith('.') && e.name !== 'node_modules' && e.name !== '__pycache__') out.push(...walkFiles(abs)); }
    else if (e.isFile()) out.push(abs);
  }
  return out;
}

// A file's stamps, or for a folder the hash of the sorted lines `relpath\0filestamp` of every file under it: [new form, old
// form] (the old form hashes each file's bytes); [] when the path does not exist.
export function pathStamps(abs) {
  try {
    if (!fs.statSync(abs).isDirectory()) return fileStamps(abs);
    const per = walkFiles(abs).map((f) => [slash(path.relative(abs, f)), fileStamps(f)]);
    const form = (pick) => hash8(per.map(([rel, st]) => `${rel}\0${pick(st) ?? null}`).sort().join('\n'), 'utf8');
    const now = form((st) => st[0]), old = form((st) => st.at(-1));
    return now === old ? [now] : [now, old];
  } catch { return []; }
}
// The stamp `stamp` writes for a file or folder; null when it does not exist.
export const pathStamp = (abs) => pathStamps(abs)[0] ?? null;

// ---------- anchors: part of a file ----------

const COMMENT_LINE = /^\s*(\/\/|\/\*|\*|#|<!--)/;
const HASH_COMMENTS = /\.(py|sh|ya?ml|toml)$/i;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const lineAt = (text, i) => text.slice(0, i).split('\n').length; // 1-based line of offset i
const NEXT = /\S/g;
const DECL_START = /^\s*(export|import|function|async|class|const|let|var|type|interface|enum|def|return)\b/;

// A JSON path's parts: `a.b.0` keys and `arr[key=value]` selectors.
const jsonParts = (dotted) => [...dotted.matchAll(/\[([^\]=]+)=([^\]]*)\]|[^.[\]]+/g)].map((m) => (m[1] ? { sel: m[1], value: m[2] } : { key: m[0] }));
// True when String(el[sel]) equals value, compared as text after a JSON parse of value when it parses ("3", 3 and '"3"' all match 3).
function selMatch(el, { sel, value }) {
  if (!el || typeof el !== 'object' || !Object.hasOwn(el, sel)) return false;
  let want = value;
  try { want = String(JSON.parse(value)); } catch { /* plain text */ }
  return String(el[sel]) === want;
}

// [from, to) offsets of the value at a JSON path in valid JSON text, or null. A small scanner, so the extent is the text as written.
function jsonExtent(text, dotted) {
  let i = 0;
  const ws = () => { while (i < text.length && /\s/.test(text[i])) i++; };
  const skip = () => { // past one value
    ws();
    for (let depth = 0; i < text.length;) {
      const c = text[i++];
      if (c === '"') { while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1; i++; }
      else if (c === '{' || c === '[') depth++;
      else if (c === '}' || c === ']') depth--;
      if (!depth && (c === '"' || c === '}' || c === ']' || /[\s,\]}]/.test(text[i] ?? ' '))) return;
    }
  };
  for (const part of jsonParts(dotted)) {
    ws();
    const open = text[i++];
    for (let n = 0; ; n++) {
      ws();
      const at = i;
      if (open === '{' && !part.sel) {
        if (text[i] !== '"') return null;
        skip();
        const key = JSON.parse(text.slice(at, i));
        ws(); i++; // the colon
        if (key === part.key) break;
        skip();
      } else if (open === '[' && text[i] !== ']') {
        skip();
        if (part.sel ? selMatch(JSON.parse(text.slice(at, i)), part) : String(n) === part.key) { i = at; break; }
      } else return null;
      ws();
      if (text[i++] !== ',') return null;
    }
  }
  ws();
  const from = i;
  return skip(), [from, i];
}

// Where a statement starting at offset i ends (exclusive). Brackets are counted outside strings and comments; it ends at a
// `;` at depth 0, at a bracket closing the enclosing block, or at a newline at depth 0 unless the line ends with an operator
// (`=`, `=>`, `|`...) or the next starts with one (`.`, `|`, `?`, `:`). needsBody: not before a `{` has opened.
function statementEnd(text, i, needsBody, hash) {
  let depth = 0, q = null, braced = false, last = '';
  for (; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '\\') { i++; continue; }
      if (c === q) { q = null; last = c; continue; }
      if (c !== '\n' || q === '`') continue;
      q = null; // a quote that never closed on its line (an apostrophe in text): give up on it
    }
    if ((c === '/' && text[i + 1] === '/') || (hash && c === '#')) { const j = text.indexOf('\n', i); if (j < 0) break; i = j - 1; continue; }
    if (c === '/' && text[i + 1] === '*') { const j = text.indexOf('*/', i + 2); if (j < 0) break; i = j + 1; continue; }
    if ('\'"`'.includes(c)) { q = c; continue; }
    if (c === '/') { const j = regexEnd(text, i, last); if (j > 0) { i = j - 1; last = 'r'; continue; } }
    if ('({['.includes(c)) { depth++; braced ||= c === '{'; }
    else if (')}]'.includes(c)) { if (--depth < 0) return i; }
    else if (!depth && c === ';') return i + 1;
    else if (!depth && c === '\n') {
      NEXT.lastIndex = i;
      const next = NEXT.exec(text)?.[0] || '';
      if ((braced || !needsBody) && !'=|&+-*/?:.<>'.includes(last) && !'.|&?:'.includes(next)) return i;
    }
    if (!/\s/.test(c)) last = c;
  }
  return text.length;
}

// The end (exclusive) of a regex literal at the '/' at i, or -1 for a division (prev: the last non-space character before it).
// A small guess: after an operator or an opening bracket, and closing on the same line.
function regexEnd(text, i, prev) {
  if (prev && !'(,=:[!&|?{};+-*%~^<>'.includes(prev)) return -1;
  for (let j = i + 1, cls = false; j < text.length && text[j] !== '\n'; j++) {
    const c = text[j];
    if (c === '\\') j++;
    else if (c === '[') cls = true;
    else if (c === ']') cls = false;
    else if (c === '/' && !cls) { j++; while (/[a-z]/i.test(text[j] || '')) j++; return j; }
  }
  return -1;
}

// The brackets open at the start of each line (outermost first, each { c, line, col }), skipping strings and comments like statementEnd.
// Memoised on the text: one big file holds many anchors, and each would otherwise rescan it (most of overview's time).
const OPENERS_SEEN = new Map();
function openers(text, hash) {
  const key = (hash ? '#' : '/') + text;
  const seen = OPENERS_SEEN.get(key);
  if (seen) return seen;
  const out = scanOpeners(text, hash);
  if (OPENERS_SEEN.size >= 8) OPENERS_SEEN.delete(OPENERS_SEEN.keys().next().value);
  OPENERS_SEEN.set(key, out);
  return out;
}
function scanOpeners(text, hash) {
  const out = [[]], stack = [];
  let line = 0, col = -1, q = null, block = false, last = '';
  for (let i = 0; i < text.length; i++, col++) {
    const c = text[i];
    if (c === '\n') { line++; col = -1; if (q !== '`') q = null; out.push([...stack]); continue; }
    const prev = last;
    if (!block && !q && !/\s/.test(c)) last = c;
    if (block) { if (c === '*' && text[i + 1] === '/') { block = false; i++; col++; } continue; }
    if (q) { if (c === '\\' && text[i + 1] !== '\n') { i++; col++; } else if (c === q) q = null; continue; }
    if ((c === '/' && text[i + 1] === '/') || (hash && c === '#')) { const j = text.indexOf('\n', i); if (j < 0) break; col += j - 1 - i; i = j - 1; continue; }
    if (c === '/' && text[i + 1] === '*') { block = true; i++; col++; continue; }
    if ('\'"`'.includes(c)) q = c;
    else if (c === '/' && regexEnd(text, i, prev) > 0) { const j = regexEnd(text, i, prev); col += j - 1 - i; i = j - 1; last = 'r'; }
    else if ('({['.includes(c)) stack.push({ c, line, col: col + 1 });
    else if (')}]'.includes(c)) stack.pop();
  }
  return out;
}

// Every declaration of `name` on lines [from, to) (0-based): { i, indent, kind, top }. Declarations (`function`, `class`,
// `const`/`let`/`var` incl. destructuring, `type`, `interface`, `enum`, `def`) count at any depth; members (`name(...) {`,
// `name:`/`name?:`, class field `name =`) only where no enclosing `{` is a function or block body, so a call, an assignment
// or an object built inside a function never matches. top: a declaration outside every bracket at indentation 0.
function declarations(lines, file, name, from, to, ctx) {
  const n = escapeRe(name);
  const decl = new RegExp(`^(\\s*)(?:export\\s+(?:default\\s+)?|(?:module\\.)?exports\\s*=\\s*)?(?:declare\\s+)?(?:abstract\\s+)?(?:async\\s+)?(function\\*?|class|const|let|var|type|interface|enum|def)\\s+${n}(?![\\w$])`);
  // `X.prototype.name = ...`, `exports.name = ...`, `module.exports.name = ...`: a property assigned at the top level (a dotted name must match whole)
  const assign = new RegExp(`^(\\s*)((?:[\\w$]+\\.)${name.includes('.') ? '*' : '+'})${n}\\s*=(?![=>])`);
  const exported = /^\s*(export\b|(?:module\.)?exports\b)/;
  const destructure = /^(\s*)(?:export\s+)?(const|let|var)\s+([[{].*?[\]}])\s*(?::[^=]*)?=(?!=)/;
  const member = new RegExp(`^(\\s*)(?:(?:static|async|public|private|protected|readonly|override|declare|get|set)\\s+)*(?:${n}|'${n}'|"${n}")[?!]?\\s*(?:<[^(]*>)?(\\(|:(?!:)|=(?![=>]))`);
  const py = /\.py$/i.test(file);
  const pre = (o) => lines[o.line].slice(0, o.col);
  const isBody = (o) => o.c === '{' && (/(\)|=>)\s*$/.test(pre(o)) || /\)\s*:[^=(]*$/.test(pre(o)) || /\b(else|try|finally|do)\s*$/.test(pre(o)));
  const out = [];
  for (let i = from; i < to; i++) {
    const l = lines[i];
    if (COMMENT_LINE.test(l)) continue;
    const stack = ctx[i] || [];
    let m = decl.exec(l);
    if (m && m[2].startsWith('function') && /\)\s*(:[^{]*)?;\s*$/.test(l)) continue; // an overload signature
    if (!m) {
      const d = destructure.exec(l);
      const bound = d && d[3].replace(/=[^,\]}]*/g, '').replace(/[\w$]+\s*:(?!:)/g, '').match(/[\w$]+/g);
      if (bound?.includes(name)) m = [l, d[1], d[2]];
    }
    if (m) { out.push({ i, indent: m[1].length, kind: m[2], top: !stack.length && !m[1].length, exp: exported.test(l) }); continue; }
    if (!py && !stack.length && (m = assign.exec(l))) {
      out.push({ i, indent: m[1].length, kind: 'assign', top: !m[1].length, exp: exported.test(l), alias: /=\s*[\w$.]+\s*;?\s*(\/\/.*)?$/.test(l) });
      continue;
    }
    m = member.exec(l);
    if (!m || stack.some(isBody)) continue;
    const inner = stack.at(-1);
    let ok;
    if (py) { // a class attribute: the nearest less-indented line above is the class
      let k = i - 1;
      while (k >= 0 && (!lines[k].trim() || lines[k].search(/\S/) >= m[1].length)) k--;
      ok = m[2] !== '(' && k >= 0 && /^\s*class\s/.test(lines[k]);
    } else if (m[2] === '(') { // a method: params, then `{` (or a signature inside an interface or type)
      const text = lines.slice(i).join('\n');
      const close = statementEnd(text, m[0].length, true, false);
      const after = text.slice(close + 1).replace(/^\s*/, '').split('\n')[0];
      ok = (text[close] === ')' && /^(:[^;=]*?)?\{/.test(after)) || (inner?.c === '{' && /\b(interface|type)\b/.test(pre(inner)));
    } else if (m[2] === '=') ok = inner?.c === '{' && /\b(class|enum)\b/.test(pre(inner));
    else ok = inner?.c === '{';
    if (ok) out.push({ i, indent: m[1].length, kind: m[2], top: false });
  }
  return out;
}

// The extent of a named declaration: see README (Anchors) for the forms, the resolution rules and the limits.
// `Parent.name` looks inside Parent's extent; `name@120` takes the declaration nearest line 120. Returns an extent, null
// (not found) or { ambiguous: [1-based lines] }.
function codeExtent(lines, file, anchor, span) {
  const hint = /^(.*)@(\d+)$/.exec(anchor);
  let chain = (hint ? hint[1] : anchor).split('.');
  const hash = HASH_COMMENTS.test(file);
  const text = lines.join('\n');
  const ctx = openers(text, hash);
  const offset = (i) => lines.slice(0, i).join('\n').length + (i ? 1 : 0);
  let from = 0, to = lines.length, d = null;
  // a dotted anchor that is an assigned property as written (`Reply.prototype.send`, `module.exports.x`) is one name, not a chain
  if (chain.length > 1 && !/\.py$/i.test(file) && declarations(lines, file, chain.join('.'), 0, lines.length, ctx).length) chain = [chain.join('.')];
  for (let k = 0; k < chain.length; k++) {
    const all = declarations(lines, file, chain[k], from, to, ctx);
    if (!all.length) return null;
    const last = k === chain.length - 1;
    if (last && hint) d = all.reduce((a, b) => (Math.abs(b.i + 1 - hint[2]) < Math.abs(a.i + 1 - hint[2]) ? b : a));
    else {
      const top = all.filter((x) => x.top);
      let pick = top.length ? top : all;
      // several: a declaration beats `exports.x = x` (an alias of it), then the one exported definition wins
      if (pick.length > 1 && pick.some((x) => !x.alias)) pick = pick.filter((x) => !x.alias);
      if (pick.length > 1 && pick.filter((x) => x.exp).length === 1) pick = pick.filter((x) => x.exp);
      if (pick.length > 1) return { ambiguous: pick.map((x) => x.i + 1) };
      d = pick[0];
    }
    if (/\.py$/i.test(file)) { // indentation: until the next line indented no deeper (closing brackets continue)
      let j = d.i + 1;
      while (j < lines.length && (!lines[j].trim() || lines[j].search(/\S/) > d.indent || /^\s*[)\]}]/.test(lines[j]))) j++;
      to = j;
    } else {
      let end = statementEnd(text, offset(d.i), /^(function|class|interface|enum|\()/.test(d.kind), hash);
      if (/^(const|let|var)$/.test(d.kind)) { // declare-then-fill: the statements right after it that fill it
        const fills = new RegExp(`(?<![\\w$.])${escapeRe(chain[k])}(?:(?:\\.[\\w$]+|\\[[^\\]\\n]*\\])*\\.(?:set|add|push|unshift|splice|delete|clear|sort)\\s*\\(|(?:\\.[\\w$]+|\\[[^\\]\\n]*\\])+\\s*[-+*/|&?]*=(?![=>])|\\s*[-+*/|&?]*=(?![=>]))|Object\\.assign\\(\\s*${escapeRe(chain[k])}\\b`);
        for (;;) {
          let j = lineAt(text, end); // (0-based, the line after the statement's last)
          while (j < lines.length && (!lines[j].trim() || COMMENT_LINE.test(lines[j]))) j++;
          if (j >= lines.length || lines[j].search(/\S/) !== d.indent || DECL_START.test(lines[j])) break;
          const e = statementEnd(text, offset(j), false, hash);
          if (!fills.test(text.slice(offset(j), e))) break;
          end = e;
        }
      }
      to = lineAt(text, Math.max(offset(d.i), end - 1));
    }
    from = d.i + 1;
  }
  // the doc comment and decorators right above belong to it: one /* */ block, or the // lines up to a blank or rule line (`// ----`)
  let start = d.i;
  while (start > 0) {
    const above = lines[start - 1];
    if (/^\s*@\w/.test(above)) start--;
    else if (/\*\/\s*$/.test(above)) { while (start > 0 && !lines[start - 1].includes('/*')) start--; start = Math.max(0, start - 1); break; }
    else if (above.trim() && COMMENT_LINE.test(above) && !/(-{3,}|={3,}|─{2,}|━{2,}|#{3,}|\*{3,})/.test(above)) start--;
    else break;
  }
  return span(start + 1, to);
}

// The extent of an anchor in a file's text: { start, end (1-based lines), text } or null when not found.
// `L10-L40` lines; .json a dotted path; .md a heading (text or slug, any case) to the next heading of the same or higher level;
// otherwise a declaration.
export function anchorExtent(text, file, anchor) {
  const lines = text.split('\n');
  const span = (a, b) => {
    if (a < 1 || b < a || b > lines.length) return null;
    while (b > a && !lines[b - 1].trim()) b--;
    return { start: a, end: b, text: lines.slice(a - 1, b).join('\n') };
  };
  const range = /^L(\d+)(?:-L?(\d+))?$/.exec(anchor);
  if (range) return span(Number(range[1]), Number(range[2] ?? range[1]));
  if (/\.json$/i.test(file)) {
    try { JSON.parse(text); } catch { return null; }
    const at = jsonExtent(text, anchor);
    return at && { start: lineAt(text, at[0]), end: lineAt(text, at[1] - 1), text: text.slice(at[0], at[1]) };
  }
  if (/\.(md|markdown|mdx)$/i.test(file)) {
    const want = anchor.trim().toLowerCase();
    const slug = (s) => s.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s/g, '-');
    let at = -1, level = 0, fenced = false;
    for (let i = 0; i < lines.length; i++) {
      if (FENCE.test(lines[i])) { fenced = !fenced; continue; }
      const h = !fenced && /^(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/.exec(lines[i]);
      if (!h) continue;
      if (at >= 0 && h[1].length <= level) return span(at + 1, i);
      if (at < 0 && (h[2].toLowerCase() === want || slug(h[2]) === want)) { at = i; level = h[1].length; }
    }
    return at < 0 ? null : span(at + 1, lines.length);
  }
  return codeExtent(lines, file, anchor, span);
}

// The extent of file#anchor from the project root, or null (file missing, a folder, anchor not found or ambiguous).
function extentAt(projectRoot, file, anchor) {
  try { const x = anchorExtent(readText(path.resolve(projectRoot, file)), file, anchor); return x?.text !== undefined ? x : null; } catch { return null; }
}
// Why path#anchor does not resolve (its file exists): `anchor not found` or `ambiguous anchor`, or null when it resolves.
function anchorIssue(projectRoot, target) {
  const { file, anchor } = splitAnchor(target);
  let x = null;
  try { x = anchorExtent(readText(path.resolve(projectRoot, file)), file, anchor); } catch { /* unreadable */ }
  if (x?.ambiguous) {
    const name = anchor.split('.').at(-1);
    return `ambiguous anchor ${target} (${x.ambiguous.length} matches: lines ${x.ambiguous.join(', ')}): use #Parent.${name} or #${name}@<line>`;
  }
  return x ? null : `anchor not found: ${target}`;
}

// v4 page stamp: status + summary + body. Still accepted on links (a page's `v4` keeps it), never written.
export const pageStamp = (p) => hash8(JSON.stringify([p.status, p.summary, p.body]), 'utf8');
// A link's stamp: the linked page's essentials only (title, status, summary, superseded_by), whitespace-normalised.
export const linkStamp = (p) => hash8(JSON.stringify([p.title, p.status, p.summary, p.superseded_by].map((s) => String(s || '').trim().replace(/\s+/g, ' '))), 'utf8');
const isPageEntry = (key, target) => key !== 'code' && !isFileRef(target);

// The stamps an entry's target accepts now: [the one stamp writes, ...older forms still accepted]; [] when the target is missing.
// A file#anchor hashes the anchor's extent (CRLF -> LF, like a file; its code form first when the file is code).
function stampsOf(key, target, byId, projectRoot) {
  if (isPageEntry(key, target)) { const p = byId.get(target); return p ? [linkStamp(p), p.v4] : []; }
  const { file, anchor } = splitAnchor(target);
  if (!anchor) return pathStamps(path.resolve(projectRoot, file));
  const x = extentAt(projectRoot, file, anchor);
  return x ? textStamps(x.text, file) : [];
}

// Entries ({ key, target, stamp }) whose stamp no longer matches their target. A sketch page never owes a stamp: none.
export function staleEntries(p, byId, projectRoot) {
  const out = [];
  if (p.status === 'sketch') return out;
  for (const key of LIST_KEYS) {
    for (const e of p.entries[key]) {
      if (!e.stamp) continue;
      const ok = stampsOf(key, e.target, byId, projectRoot);
      if (ok.length && !ok.includes(e.stamp)) out.push({ key, target: e.target, stamp: e.stamp });
    }
  }
  return out;
}

// Rewrites the links/replaces/about/code header lines of a page file so each entry carries stampOf(key, target, stamp).
// Everything else (other lines, spacing, line endings, body) is kept byte-for-byte. A null stamp leaves the entry alone.
export function restamp(text, stampOf) {
  const parts = text.split(/(?<=\n)/);
  const changed = [];
  for (let i = 1; i < parts.length; i++) {
    const eol = /\r?\n$/.exec(parts[i])?.[0] || '';
    const line = parts[i].slice(0, parts[i].length - eol.length);
    if (line.trim() === '---') break;
    const m = /^((links|replaces|about|code)\s*:\s*)(.*?)(\s*)$/.exec(line);
    if (!m) continue;
    const [, pre, key, val, post] = m;
    const bracket = val.startsWith('[') && val.endsWith(']');
    const inner = (bracket ? val.slice(1, -1) : val).split(',').map((piece) => {
      const t = piece.trim();
      if (!t) return piece;
      const { target, stamp } = splitStamp(t);
      const now = stampOf(key, target, stamp);
      if (now === stamp || !now) return piece;
      changed.push({ key, target, from: stamp, to: now });
      return piece.replace(t, () => `${target}@${now}`);
    }).join(',');
    parts[i] = pre + (bracket ? `[${inner}]` : inner) + post + eol;
  }
  return { text: parts.join(''), changed };
}

// ---------- facts ----------

// Lines of every ```facts block in a body (history blocks ignored; blank lines and # comments skipped).
export function factLines(body) {
  const out = [];
  let state = null; // null outside fences, 'facts' in a facts block, 'code' in any other fence
  for (const raw of stripHistory(body).split(/\r?\n/)) {
    if (state === null && FACTS_OPEN.test(raw)) { state = 'facts'; continue; }
    if (FENCE.test(raw)) { state = state ? null : 'code'; continue; }
    const line = raw.trim();
    if (state === 'facts' && line && !line.startsWith('#')) out.push(line);
  }
  return out;
}

// `path[#anchor]: NAME = value | NAME: Type = value | "key": value | NAME absent | has "text" | lacks "text" | code-has "text" |
// code-lacks "text" | matches /re/flags [= capture] | no-match /re/flags | absent | present`
// -> { line, file, kind, name, value, text } or null. In "text", \" and \\ are unescaped.
export function parseFact(line) {
  const b = parseBoundary(line);
  if (b) return b;
  const m = /^(.+?):\s+(.*)$/.exec(line);
  if (!m) return null;
  const [, file, rest] = m;
  if (rest === 'absent' || rest === 'present') return { line, file, kind: rest };
  const t = /^(has|lacks|code-has|code-lacks)\s+"(.*)"$/.exec(rest);
  if (t) return { line, file, kind: t[1], text: t[2].replace(/\\(["\\])/g, '$1') };
  const a = /^(\S+)\s+absent$/.exec(rest);
  if (a) return { line, file, kind: 'unset', name: a[1] };
  const r = /^(matches|no-match)\s+\/((?:\\.|[^/\\])+?)\/([a-z]*)(?:\s+=\s+(.*))?$/.exec(rest);
  if (r) return { line, file, kind: r[1], pattern: r[2], flags: r[3], ...(r[4] !== undefined ? { value: r[4] } : {}) };
  const e = /^((?:\[[^\]]*\]|[^\s=[])+)\s*=\s*(.*)$/.exec(rest);
  if (e) return { line, file, kind: 'eq', name: e[1], value: e[2] };
  // `NAME: Type = value` (Rust, TypeScript) and `"key": value` (a dict or object entry): the name before the first colon
  const c = /^(?:"([^"]+)"|'([^']+)'|((?:\[[^\]]*\]|[^\s=[:])+))\s*:(?!:)\s*(.*)$/.exec(rest);
  if (!c) return null;
  const eq = typedEquals(c[4]);
  return { line, file, kind: 'eq', name: c[1] ?? c[2] ?? c[3], value: (eq >= 0 ? c[4].slice(eq + 1) : c[4]).trim().replace(/[,;]$/, '').trim() };
}

// Value at a JSON path in parsed JSON, or undefined. Numeric parts index arrays; `arr[key=value]` selects the first element whose
// key equals value; a last part `length` on an array (or an object with no "length" key) is its item (key) count.
export function jsonAt(v, dotted) {
  const parts = jsonParts(dotted);
  for (const [i, part] of parts.entries()) {
    const k = part.key;
    if (part.sel) v = Array.isArray(v) ? v.find((el) => selMatch(el, part)) : undefined;
    else if (k === 'length' && i === parts.length - 1 && v && typeof v === 'object' && (Array.isArray(v) || !Object.hasOwn(v, k))) v = Object.keys(v).length;
    else if (Array.isArray(v) ? !/^\d+$/.test(k) || Number(k) >= v.length : v === null || typeof v !== 'object' || !Object.hasOwn(v, k)) return undefined;
    else v = v[k];
    if (v === undefined) return undefined;
  }
  return v;
}

// Text with comments blanked, line count kept: `//` lines and trailing `//` comments, `/* */` blocks and `<!-- -->` (or `#`
// comments for .py/.sh/.yml/.yaml/.toml; only `<!-- -->` for markup). Quotes are tracked within a line.
export function codeOnly(text, file) {
  const hash = HASH_COMMENTS.test(file);
  const markup = /\.(md|markdown|mdx|html?|xml|svg)$/i.test(file);
  let block = null;
  return text.split('\n').map((line) => {
    let out = '', q = null;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (block) { if (line.startsWith(block, i)) { i += block.length - 1; block = null; } continue; }
      if (q) { out += c; if (c === '\\') out += line[++i] ?? ''; else if (c === q) q = null; continue; }
      if (!hash && line.startsWith('<!--', i)) { block = '-->'; i += 3; continue; }
      if (!hash && !markup && line.startsWith('/*', i)) { block = '*/'; i++; continue; }
      if ((hash ? c === '#' : !markup && line.startsWith('//', i)) && (i === 0 || /[\s;,]/.test(line[i - 1]))) break;
      if (!markup && '\'"`'.includes(c)) q = c;
      out += c;
    }
    return out;
  }).join('\n');
}

// Cuts a trailing `//` or `#` comment (one that starts the text or follows a space, `;` or `,`, outside quotes).
function stripComment(s) {
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = null; }
    else if ('\'"`'.includes(c)) q = c;
    else if ((c === '#' || (c === '/' && s[i + 1] === '/')) && (i === 0 || /[\s;,]/.test(s[i - 1]))) return s.slice(0, i);
  }
  return s;
}
const unquote = (s) => s.replace(/^(['"`])(.*)\1$/s, '$2');

// Offset of the `=` that ends a type annotation (`: Record<Exclude<T,'off'>, number> = v`): the first one outside quotes and
// brackets (`<>` included) that is not part of `==`, `=>`, `<=`, `>=`, `!=`; -1 when there is none (`NAME: v` form).
function typedEquals(s) {
  let depth = 0, q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = null; }
    else if ('\'"`'.includes(c)) q = c;
    else if ('<([{'.includes(c)) depth++;
    else if ('>)]}'.includes(c) && !(c === '>' && s[i - 1] === '=')) depth--;
    else if ((c === '/' || c === ';') && !depth) return -1;
    else if (c === '=' && !depth && !'=>'.includes(s[i + 1] || '') && !'<>!='.includes(s[i - 1] || '')) return i;
  }
  return -1;
}

// The FIRST line assigning NAME (`NAME = v`, `NAME: Type = v`, `NAME: v`, `"NAME": v`): { value, line } or null.
function assignment(text, name) {
  const n = escapeRe(name);
  const re = new RegExp(`(?<![\\w$.])(?:"${n}"|'${n}'|${n})\\s*(:(?!:)|=(?![=>]))`);
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (COMMENT_LINE.test(lines[i])) continue; // commented-out lines never count
    const m = re.exec(lines[i]);
    if (!m) continue;
    let rest = stripComment(lines[i].slice(m.index + m[0].length));
    const eq = m[1] === ':' ? typedEquals(rest) : -1;
    if (eq >= 0) rest = rest.slice(eq + 1);
    return { value: rest.trim().replace(/[,;]$/, '').trim(), line: i + 1 };
  }
  return null;
}
export const assignedValue = (text, name) => assignment(text, name)?.value ?? null;

// Readable text files under a folder (sorted; files over 1 MB, media and archives by extension, and binary files, with a NUL
// byte, skipped): [[rel, text]]. Skipped files are never opened. One run reads a file once (textMemo, keyed by size and mtime).
const BINARY_EXT = /\.(png|jpe?g|gif|webp|avif|bmp|ico|icns|psd|tiff?|heic|mp[34]|m4a|wav|ogg|oga|flac|aac|webm|mov|avi|mkv|woff2?|ttf|otf|eot|zip|gz|tgz|bz2|xz|7z|rar|jar|pdf|exe|dll|so|dylib|wasm|bin|class|pyc|o|a|lib|sqlite3?|db)$/i;
const textMemo = new Map(); // abs -> { key: size:mtime, text (null: unreadable or binary), code: { [file]: codeOnly text } }
function memoText(f) {
  let st;
  try { st = fs.statSync(f); } catch { return null; }
  if (st.size > 1 << 20 || BINARY_EXT.test(f)) return null;
  const key = `${st.size}:${st.mtimeMs}`;
  const hit = textMemo.get(f);
  if (hit?.key === key) return hit;
  const buf = fs.readFileSync(f);
  const text = buf.subarray(0, 8000).includes(0) ? null : buf.toString('utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n');
  const entry = { key, text, code: null };
  textMemo.set(f, entry);
  return entry;
}
function folderTexts(abs, projectRoot) {
  const out = [];
  for (const f of walkFiles(abs).sort()) {
    const e = memoText(f);
    if (e?.text != null) out.push([slash(path.relative(projectRoot, f)), e.text, e]);
  }
  return out;
}
// A folder file's code (comments removed), worked out once per run.
const memoCode = (e, text, rel) => (e.code ??= codeOnly(text, rel));

// A folder fact (has/lacks/code-has/code-lacks, or matches/no-match without a value), worked out by reading the folder's text
// files (folderTexts says what is skipped unopened).
function folderFact(f, abs, projectRoot, re, has, regexKind) {
  const texts = folderTexts(abs, projectRoot);
  if (regexKind) {
    for (const [rel, t] of texts) {
      const m = re.exec(t);
      if (m) { const actual = `matches in ${rel} line ${lineAt(t, m.index)}`; return { ok: f.kind === 'matches', actual, note: actual }; }
    }
    return { ok: f.kind === 'no-match', actual: 'no match', note: `no match in ${texts.length} files` };
  }
  for (const [rel, t, e] of texts) {
    // removing comments only takes text away, so a file whose text lacks the words cannot have them in its code
    if (f.kind.startsWith('code-') && !t.includes(f.text)) continue;
    const s = f.kind.startsWith('code-') ? memoCode(e, t, rel) : t;
    const at = s.indexOf(f.text);
    if (at >= 0) { const actual = `found in ${rel} line ${lineAt(s, at)}`; return { ok: has, actual, note: actual }; }
  }
  return { ok: !has, actual: 'not found', note: `not found in ${texts.length} files` };
}

// Folder facts' results between runs, in .specdoctor/fact-cache.json: { [key]: { sig, result } }. sig hashes every file under
// the folder (path, size, mtime) from a listing and a stat, never opening one, so the first run of the day on a cold disk does
// not read thousands of files when none changed (axisless: 19 s cold). Saved at exit, only where .specdoctor/ exists.
const FACT_CACHE_VERSION = 1;
const factCaches = new Map(); // projectRoot -> { file, data, dirty }
export const factCacheFile = (projectRoot) => path.join(projectRoot, '.specdoctor', 'fact-cache.json');
function factCache(projectRoot) {
  let c = factCaches.get(projectRoot);
  if (c) return c;
  const file = factCacheFile(projectRoot);
  let data = {};
  try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); if (d.version === FACT_CACHE_VERSION) data = d.facts || {}; } catch { /* none yet */ }
  c = { file, data, dirty: false };
  if (!factCaches.size) process.once('exit', saveFactCaches);
  factCaches.set(projectRoot, c);
  return c;
}
export function saveFactCaches() {
  for (const c of factCaches.values()) {
    if (!c.dirty || !fs.existsSync(path.dirname(c.file))) continue;
    const tmp = `${c.file}.${process.pid}.tmp`;
    try { fs.writeFileSync(tmp, JSON.stringify({ version: FACT_CACHE_VERSION, facts: c.data })); fs.renameSync(tmp, c.file); }
    catch { try { fs.rmSync(tmp, { force: true }); } catch { /* gone */ } }
    c.dirty = false;
  }
}
function folderSig(abs) {
  const h = crypto.createHash('sha256');
  for (const f of walkFiles(abs).sort()) {
    try { const st = fs.statSync(f); h.update(`${f}\0${st.size}:${st.mtimeMs}\n`); } catch { /* gone meanwhile */ }
  }
  return h.digest('hex').slice(0, 16);
}

// Checks one parsed fact against its file, folder or file#anchor. Returns { ok, actual, note, missing? }.
export function evalFact(f, projectRoot, model = null) {
  if (f.kind === 'boundary') {
    if (!model) return { ok: false, actual: null, note: 'boundary facts need the project model' };
    return evalBoundary(f, { areas: model.areas, uses: model.uses });
  }
  const { file, anchor } = splitAnchor(f.file);
  const abs = path.resolve(projectRoot, file);
  let stat = null;
  try { stat = fs.statSync(abs); } catch { /* missing */ }
  const x = stat && anchor ? extentAt(projectRoot, file, anchor) : null;
  if (f.kind === 'absent' || f.kind === 'present') {
    const there = !!stat && (!anchor || !!x);
    return { ok: there === (f.kind === 'present'), actual: there ? 'present' : 'absent', note: there ? 'it exists' : 'it does not exist' };
  }
  if (!stat) return { ok: false, actual: null, note: 'file not found', missing: true };
  const regexKind = f.kind === 'matches' || f.kind === 'no-match';
  const search = /has|lacks/.test(f.kind);
  const has = /has$/.test(f.kind);
  let re = null;
  if (regexKind) {
    try { re = new RegExp(f.pattern, f.flags.replace(/[gy]/g, '')); } catch (err) { return { ok: false, actual: null, note: `bad regex /${f.pattern}/${f.flags}: ${err.message}` }; }
  }
  // a regex fact: the first match in the text (a capture group, when the fact says `= value`)
  const reFact = (s, where) => {
    const m = re.exec(s);
    if (f.kind === 'no-match') return m ? { ok: false, actual: `matches ${where(s, m.index)}`, note: `matches ${where(s, m.index)}` } : { ok: true, actual: 'no match', note: 'no match' };
    if (!m) return { ok: false, actual: 'no match', note: 'no match' };
    if (f.value === undefined) { const actual = `matches ${where(s, m.index)}`; return { ok: true, actual, note: actual }; }
    const got = m[1] ?? m[0];
    return { ok: unquote(got.trim()) === unquote(f.value.trim()), actual: got, note: `file says ${got}` };
  };
  if (stat.isDirectory()) {
    if (!(regexKind && f.value === undefined) && !search) return { ok: false, actual: null, note: 'a folder fact takes has, lacks, code-has, code-lacks, matches, no-match, present or absent' };
    // the result is kept between runs while no file under the folder changed (folderSig: listing and stat, never opening)
    const c = factCache(projectRoot);
    const key = [FACT_CACHE_VERSION, file, f.kind, f.text ?? '', f.pattern ?? '', f.flags ?? ''].join('\0');
    const sig = folderSig(abs);
    if (c.data[key]?.sig === sig) return c.data[key].result;
    const result = folderFact(f, abs, projectRoot, re, has, regexKind);
    c.data[key] = { sig, result };
    c.dirty = true;
    return result;
  }
  if (anchor && !x) return { ok: false, actual: null, note: anchorIssue(projectRoot, f.file) };
  const text = x ? x.text : readText(abs);
  const shift = x ? x.start - 1 : 0;
  if (regexKind) return reFact(text, (s, i) => `line ${shift + lineAt(s, i)}`);
  if (search) {
    const s = f.kind.startsWith('code-') ? codeOnly(text, file) : text;
    const at = s.indexOf(f.text);
    const actual = at < 0 ? 'not found' : `found on line ${shift + lineAt(s, at)}`;
    return { ok: (at >= 0) === has, actual, note: actual };
  }
  const notFound = { ok: f.kind === 'unset', actual: null, note: `${f.name} not found` };
  let actual, ok;
  if (/\.json$/i.test(file)) {
    let data;
    try { data = JSON.parse(text); } catch { return { ok: false, actual: null, note: 'file is not valid JSON' }; }
    const v = jsonAt(data, f.name);
    if (v === undefined) return notFound;
    actual = JSON.stringify(v);
    if (f.kind === 'unset') return { ok: false, actual, note: `${f.name} is ${actual}` };
    let want;
    try { want = JSON.parse(f.value); } catch { want = f.value; }
    ok = actual === JSON.stringify(want);
  } else {
    const a = assignment(text, f.name);
    if (!a) return notFound;
    actual = a.value;
    if (f.kind === 'unset') return { ok: false, actual, note: `assigned on line ${shift + a.line}: ${actual}` };
    ok = unquote(actual) === unquote(f.value.trim());
  }
  return { ok, actual, note: `file says ${actual}` };
}

// Results for a page's facts, or null when there are none or the page is planned (unless `planned`).
export function pageFacts(p, projectRoot, planned = false, model = null) {
  if (!ACTIVE.includes(p.status) && !GONE.includes(p.status) && p.status !== 'sketch' && !(planned && p.status === 'planned')) return null;
  const lines = factLines(p.body);
  if (!lines.length) return null;
  return lines.map((line) => {
    const f = parseFact(line);
    if (f?.rule === 'malformed') return { line, ok: false, actual: null, malformed: true };
    return f ? { line, file: f.file, ...evalFact(f, projectRoot, model) } : { line, ok: false, actual: null, malformed: true };
  });
}

// ---------- loading ----------

const slash = (p) => p.split(path.sep).join('/');
const finding = (level, file, id, message) => ({ level, file, id: id || null, message });

// All .md files under dir (sorted). At the pages root, skips INDEX.md and the briefs folder.
function listMarkdown(dir, root = dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const abs = path.join(dir, e.name);
    const top = dir === root;
    if (e.isDirectory()) { if (!(top && e.name === BRIEFS_DIR)) out.push(...listMarkdown(abs, root)); }
    else if (e.isFile() && e.name.endsWith('.md') && !(top && e.name === INDEX_FILE)) out.push(abs);
  }
  return out.sort();
}

// Reads every page. Returns { pages, byId, findings, packs } where findings are the per-file structural
// errors (header, required fields, id/file name, duplicates) and packs the saved pack files that were skipped.
export function loadPages(root) {
  const pages = [];
  const byId = new Map();
  const findings = [];
  const packs = [];
  for (const abs of listMarkdown(root)) {
    const file = slash(path.relative(root, abs));
    const text = fs.readFileSync(abs, 'utf8');
    if (text.replace(/^﻿/, '').startsWith(PACK_MARK)) { packs.push(file); continue; }
    const res = parseHeader(text);
    if (res.error) { findings.push(finding('error', file, null, res.error)); continue; }
    const f = res.fields;
    for (const k of [...LIST_KEYS, ...TERM_KEYS]) f[k] = asList(f[k]);
    let complete = true;
    for (const k of SINGLE_KEYS) {
      if (Array.isArray(f[k])) { findings.push(finding('error', file, f.id, `"${k}" must be a single value, not a list`)); f[k] = f[k].join(', '); complete = false; }
    }
    for (const k of REQUIRED) {
      if (!f[k]) { findings.push(finding('error', file, f.id, `missing required field "${k}"`)); complete = false; }
    }
    const entries = Object.fromEntries(LIST_KEYS.map((k) => [k, f[k].map(splitStamp)]));
    const targets = (k) => entries[k].map((e) => e.target);
    const page = {
      id: f.id || '', title: f.title || f.id || '', status: f.status || '', summary: f.summary || '',
      links: targets('links'), replaces: targets('replaces'), about: targets('about'), code: targets('code'), entries,
      teaches: f.teaches, uses: f.uses, type: f.type || '', switch: f.switch || '', // switch: a name, or a list [A, !B]
      superseded_by: f.superseded_by || '', file, abs, fields: f, body: res.body, complete,
    };
    page.v4 = pageStamp({ status: res.raw.status ?? page.status, summary: res.raw.summary ?? page.summary, body: res.body }); // as v4 hashed it
    pages.push(page);
    if (!page.id) continue;
    const fileId = path.basename(abs, '.md');
    if (page.id !== fileId) findings.push(finding('error', file, page.id, `id "${page.id}" does not match file name "${fileId}.md"`));
    if (byId.has(page.id)) findings.push(finding('error', file, page.id, `duplicate id "${page.id}" (also in ${byId.get(page.id).file})`));
    else byId.set(page.id, page);
  }
  return { pages, byId, findings, packs };
}

// Reads one brief file. Returns { file, fields, asking, questions, body } or { file, error }.
function loadBrief(root, abs) {
  const file = slash(path.relative(root, abs));
  const res = parseHeader(fs.readFileSync(abs, 'utf8'));
  if (res.error) return { file, error: res.error };
  const sections = {};
  let current = null;
  for (const line of res.body.split('\n')) {
    const h = /^##\s+(.+?)\s*$/.exec(line);
    if (h) { current = h[1].toLowerCase(); sections[current] = sections[current] || []; continue; }
    if (current) sections[current].push(line);
  }
  const text = (k) => (sections[k] ? sections[k].join('\n').trim() : null);
  return { file, fields: res.fields, asking: text('asking'), questions: text('questions'), body: res.body };
}

// Findings for one brief: header present, required keys, ids/full/[[refs]] resolve, depth valid.
function briefFindings(b, byId) {
  const out = [];
  const add = (level, msg) => out.push(finding(level, b.file, null, msg));
  if (b.error) { add('error', b.error); return out; }
  const f = b.fields;
  if (!f.title || Array.isArray(f.title)) add('error', 'missing required field "title"');
  if (!asList(f.ids).length) add('error', 'missing required field "ids"');
  for (const k of ['ids', 'full']) for (const id of asList(f[k])) if (!byId.has(id)) add('error', `${k} entry "${id}" names no page`);
  for (const r of bodyRefs(b.body)) if (!byId.has(r)) add('error', `[[${r}]] in the body names no page`);
  if (f.depth !== undefined && !/^\d+$/.test(f.depth)) add('error', 'depth must be a whole number, 0 or more');
  for (const k of Object.keys(f)) if (!BRIEF_KEYS.includes(k)) add('warning', `unknown header key "${k}"`);
  for (const s of ['asking', 'questions']) if (b[s] === null) add('warning', `no "## ${s[0].toUpperCase()}${s.slice(1)}" section`);
  return out;
}

export const HOOK_LEVELS = ['observe', 'warn', 'block']; // specdoc.json hooks.level: how hard the Claude Code hooks hold the agent

// specdoc.json in the pages root: { maxWords, orderKey, switches, coverage, rules }. Bad values are usage errors.
export function loadConfig(root) {
  const file = path.join(root, CONFIG_FILE);
  const config = { maxWords: 900, orderKey: 'order', switches: null, coverage: null, rules: [], unknown: [], areas: null, aliases: {},
    parsers: 'regex', llm: { route: 'off' }, decisions: false, map: {}, entries: [], mapIgnore: [], project: {}, hooks: { level: 'block' } };
  if (!fs.existsSync(file)) return config;
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new UsageError(`${CONFIG_FILE}: invalid JSON (${e.message})`); }
  const bad = (msg) => { throw new UsageError(`${CONFIG_FILE}: ${msg}`); };
  if (!data || typeof data !== 'object' || Array.isArray(data)) bad('must be a JSON object');
  const isStrings = (v) => Array.isArray(v) && v.every((s) => typeof s === 'string' && s);
  if (data.maxWords !== undefined) {
    if (!Number.isInteger(data.maxWords) || data.maxWords < 1) bad('maxWords must be a positive integer');
    config.maxWords = data.maxWords;
  }
  if (data.orderKey !== undefined) {
    if (typeof data.orderKey !== 'string' || !/^[A-Za-z_][\w-]*$/.test(data.orderKey)) bad('orderKey must be a header key name');
    config.orderKey = data.orderKey;
  }
  if (data.switches !== undefined) {
    if (typeof data.switches !== 'string' || !data.switches) bad('switches must be a path from the project root');
    config.switches = data.switches;
  }
  if (data.coverage !== undefined) {
    const c = data.coverage;
    if (!c || !isStrings(c.src) || (c.ignore !== undefined && !isStrings(c.ignore))) bad('coverage must be { "src": ["dir or file", ...], "ignore": ["glob", ...] }');
    config.coverage = c;
  }
  if (data.rules !== undefined) {
    if (!isStrings(data.rules)) bad('rules must be a list of paths from the project root');
    config.rules = data.rules;
  }
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  if (data.areas !== undefined) {
    const okArea = (v) => (typeof v === 'string') || isStrings(v) || (isObj(v) && isStrings(v.folders) && ['purpose', 'title'].every((k) => v[k] === undefined || typeof v[k] === 'string'));
    if (!isObj(data.areas) || !Object.entries(data.areas).every(([k, v]) => /^[\w.-]+$/.test(k) && okArea(v))) bad('areas must be { "name": "folder" | ["folder", ...] | { "folders": [...], "purpose": "..." } } (names: letters, digits, . _ -)');
    config.areas = data.areas;
  }
  if (data.aliases !== undefined) {
    if (!isObj(data.aliases) || !Object.values(data.aliases).every((v) => typeof v === 'string')) bad('aliases must be { "@name": "folder from the project root" }');
    config.aliases = data.aliases;
  }
  if (data.parsers !== undefined) {
    if (!['regex', 'auto'].includes(data.parsers)) bad('parsers must be "regex" (default) or "auto" (the project\'s TypeScript and Python ast when present)');
    config.parsers = data.parsers;
  }
  if (data.llm !== undefined) {
    const v = data.llm;
    const route = v === false ? 'off' : typeof v === 'string' ? v : isObj(v) ? v.route : null;
    if (!['off', 'agent', 'api'].includes(route)) bad('llm must be false, "agent", "api" or { "route": "agent" | "api", "model": "...", "keyEnv": "...", "workspaceEnv": "..." }');
    config.llm = { ...(isObj(v) ? v : {}), route };
  }
  if (data.human !== undefined) {
    if (typeof data.human !== 'string' || !data.human.trim()) bad('human must be a name (to-do items starting "Name:" wait on them)');
    config.human = data.human.trim();
  }
  if (data.decisions !== undefined) {
    if (typeof data.decisions !== 'boolean') bad('decisions must be true or false');
    config.decisions = data.decisions;
  }
  if (data.map !== undefined) {
    if (!isObj(data.map)) bad('map must be { "skin": "...", "title": "..." }');
    if (data.map.history !== undefined && typeof data.map.history !== 'boolean') bad('map.history must be true or false');
    config.map = data.map;
  }
  for (const k of ['entries', 'mapIgnore']) {
    if (data[k] === undefined) continue;
    if (!isStrings(data[k])) bad(`${k} must be a list of ${k === 'entries' ? 'globs' : 'folders'} from the project root`);
    config[k] = data[k];
  }
  if (data.project !== undefined) {
    if (!isObj(data.project)) bad('project must be { "name": "...", "about": "one line" }');
    config.project = data.project;
  }
  if (data.hooks !== undefined) {
    if (!isObj(data.hooks) || (data.hooks.level !== undefined && !HOOK_LEVELS.includes(data.hooks.level))) bad(`hooks must be { "level": ${HOOK_LEVELS.map((l) => `"${l}"`).join(' | ')} }`);
    config.hooks = { level: 'block', ...data.hooks };
  }
  config.unknown = Object.keys(data).filter((k) => !CONFIG_KEYS.includes(k));
  return config;
}

// The switches file named in specdoc.json: { data } or { error }.
function loadSwitches(config, projectRoot) {
  if (!config.switches) return { error: `no "switches" file set in ${CONFIG_FILE}` };
  let data;
  try { data = JSON.parse(readText(path.resolve(projectRoot, config.switches))); } catch (e) {
    return { error: `switches file ${config.switches} ${e.code === 'ENOENT' ? 'not found' : 'is not valid JSON'}` };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { error: `switches file ${config.switches} is not a JSON object` };
  return { data };
}

// A switch value as a status: 'live', 'off', another status word, or null when it is none of those.
const switchStatus = (v) => (v === true || v === 'on' || v === 'live' ? 'live' : v === false || v === 'off' || v === '' ? 'off'
  : typeof v === 'string' && STATUSES.includes(v) ? v : null);

// A page's switch state: 'live', 'off' or (single form only) another status; undefined when a name is missing or odd.
// A list [A, !B] is live when every entry holds (`!B` holds when B is off; a status word other than live is not on).
function switchState(sw, data) {
  if (!Array.isArray(sw)) return Object.hasOwn(data, sw) ? switchStatus(data[sw]) ?? undefined : undefined;
  let on = true;
  for (const e of sw) {
    const name = e.replace(/^!/, '');
    const s = Object.hasOwn(data, name) ? switchStatus(data[name]) : null;
    if (s === null) return undefined;
    if ((s === 'live') === e.startsWith('!')) on = false;
  }
  return on ? 'live' : 'off';
}

// Nearest folder above root holding .git; failing that, the nearest holding package.json.
export function findProjectRoot(start) {
  for (const marker of ['.git', 'package.json']) {
    let dir = path.resolve(start);
    for (;;) {
      if (fs.existsSync(path.join(dir, marker))) return dir;
      const up = path.dirname(dir);
      if (up === dir) break;
      dir = up;
    }
  }
  return process.cwd();
}

// ---------- check ----------

const orderOf = (p, key) => (typeof p.fields[key] === 'string' && /^-?\d+(\.\d+)?$/.test(p.fields[key]) ? Number(p.fields[key]) : null);

// teaches/uses findings: a used term nobody teaches, or used before (lower order than) every page that teaches it.
function termFindings(pages, orderKey) {
  const out = [];
  const add = (p, msg) => out.push(finding('warning', p.file, p.id, msg));
  for (const p of pages) {
    const v = p.fields[orderKey];
    if (v !== undefined && v !== '' && orderOf(p, orderKey) === null) add(p, `${orderKey} "${v}" is not a number`);
  }
  const current = pages.filter((p) => !GONE.includes(p.status));
  const teachers = new Map();
  for (const p of current) for (const t of p.teaches) teachers.set(term(t), [...(teachers.get(term(t)) || []), p]);
  for (const p of current) {
    for (const t of p.uses) {
      const ts = teachers.get(term(t)) || [];
      if (!ts.length) { add(p, `uses "${t}" but no page teaches it`); continue; }
      const n = orderOf(p, orderKey);
      const ordered = ts.filter((q) => orderOf(q, orderKey) !== null).sort((a, b) => orderOf(a, orderKey) - orderOf(b, orderKey));
      if (n === null || !ordered.length || orderOf(ordered[0], orderKey) <= n) continue;
      add(p, `uses "${t}" (${orderKey} ${p.fields[orderKey]}) before it is taught on ${ordered[0].id} (${orderKey} ${ordered[0].fields[orderKey]})`);
    }
  }
  return out;
}

// opts.planned: also evaluate planned pages' facts, reported as info.
export function check(root, projectRoot, opts = {}) {
  const config = loadConfig(root);
  const { pages, byId, findings, packs } = loadPages(root);
  const add = (level, p, msg) => findings.push(finding(level, p.file, p.id, msg));
  const known = [...KNOWN_KEYS, config.orderKey];
  let switches = null;
  let staleCount = 0;
  let rctx = null; // the relevance context, made on the first stale entry (it asks git once)
  const model = projectModel(root, projectRoot, config, pages);
  for (const t of todoProblems(readTodos(root, projectRoot, config))) findings.push(finding('warning', t.file, null, t.msg));
  for (const k of config.unknown) findings.push(finding('warning', CONFIG_FILE, null, `unknown key "${k}"`));
  for (const f of config.rules) {
    const problem = rulesProblem(path.resolve(projectRoot, f), projectRules(root, projectRoot, f));
    if (problem) findings.push(finding('warning', CONFIG_FILE, null, `${problem === 'stale' ? `rules block in ${f} is out of date` : `no rules block in ${f}`} (run: specdoc init --rules ${f})`));
  }
  for (const file of packs) findings.push(finding('warning', file, null, 'pack output saved inside the pages root'));

  for (const p of pages) {
    if (p.status && !STATUSES.includes(p.status)) add('error', p, `status "${p.status}" is not one of: ${STATUSES.join(', ')}`);
    // a file that exists but whose anchor does not: an error on active pages, else a warning
    const anchorFound = (t) => {
      const { anchor } = splitAnchor(t);
      const issue = anchor && anchorIssue(projectRoot, t);
      if (issue) add(ACTIVE.includes(p.status) ? 'error' : 'warning', p, issue);
    };
    for (const key of ['links', 'replaces', 'about']) {
      for (const l of p[key]) {
        if (!isFileRef(l)) { if (!byId.has(l)) add('error', p, `${key} entry "${l}" names no page`); }
        else if (!fs.existsSync(path.resolve(projectRoot, splitAnchor(l).file))) add(...(isOutside(projectRoot, l) ? ['warning', p, `sibling not found: ${l}`] : ['error', p, `${key} entry "${l}" names no file`]));
        else anchorFound(l);
      }
    }
    const refs = bodyRefs(p.body);
    for (const r of refs) if (!byId.has(r)) add('error', p, `[[${r}]] in the body names no page`);
    if (p.status === 'superseded' && !p.superseded_by) add('error', p, 'status is superseded but superseded_by is empty');
    else if (p.superseded_by && !byId.has(p.superseded_by)) add('error', p, `superseded_by "${p.superseded_by}" names no page`);
    else if (p.superseded_by && GONE.includes(byId.get(p.superseded_by).status)) {
      add('warning', p, `superseded_by "${p.superseded_by}" is itself ${byId.get(p.superseded_by).status}`);
    }
    const hist = historyProblem(p.body);
    if (hist) add('error', p, hist);
    if (p.type && !/^\w+(-\w+)*$/.test(p.type)) add('warning', p, `type "${p.type}" must be one word or hyphenated words`);

    // the facts block is data, not prose: it does not count; a page nearing the limit is told so before it goes over
    const words = countWords(stripFacts(stripHistory(p.body)));
    if (words > config.maxWords) add('warning', p, `body is ${words} words (limit ${config.maxWords}; the facts block does not count)`);
    else if (words >= Math.ceil(config.maxWords * NEAR_LIMIT)) add('warning', p, `body is ${words} words, near the limit of ${config.maxWords} (the facts block does not count)`);
    for (const c of p.code) {
      if (!fs.existsSync(path.resolve(projectRoot, splitAnchor(c).file))) add('warning', p, isOutside(projectRoot, c) ? `sibling not found: ${c}` : `code path "${c}" does not exist`);
      else anchorFound(c);
    }
    const stale = staleEntries(p, byId, projectRoot);
    if (stale.length) {
      rctx = rctx || relevanceContext(projectRoot);
      const v = pageVerdict(rctx, p, stale);
      for (const e of v.entries) add('warning', p, `${e.target} changed since stamped${verdictNote(e) ? ` (${verdictNote(e)})` : ''}`);
      staleCount++;
    }
    if (ACTIVE.includes(p.status)) {
      // (a stamp on a link does not prove the code: a page that also has a link problem still owes its code stamps)
      const stamped = p.entries.code.some((e) => e.stamp);
      if (p.code.length && !stamped) add('warning', p, `no stamps (run: specdoc stamp ${p.id})`);
      const markers = leftoverMarkers(p.body);
      if (markers.length) add('warning', p, `leftover markers in the body: ${markers.join(', ')}`);
      // (about: entries, and [[id]]s to pages listed in about:, are exempt from the status rules)
      for (const t of new Set([...p.links, ...p.replaces, ...refs.filter((r) => !p.about.includes(r))])) {
        const target = byId.get(t);
        if (!target) continue;
        // (a page naming the page it replaced is history, not a stale link)
        const replaced = target.superseded_by === p.id || p.replaces.includes(t);
        if (GONE.includes(target.status) && !replaced) add('warning', p, `${p.status} page links to ${target.status} page "${t}" (use about: for a reference)`);
        if (p.status === 'live' && target.status === 'planned') add('warning', p, `live page links to planned page "${t}" (use about: for a reference)`);
      }
      for (const r of p.replaces) {
        const b = byId.get(r);
        if (b && !GONE.includes(b.status)) add('warning', p, `${p.id} replaces ${r}, but ${r} is still ${b.status}`);
      }
    }
    for (const r of p.replaces) {
      const b = byId.get(r);
      if (b && b.superseded_by && b.superseded_by !== p.id) add('warning', p, `${p.id} replaces ${r}, but ${r} says superseded_by ${b.superseded_by}`);
    }
    for (const f of pageFacts(p, projectRoot, opts.planned, model) || []) {
      if (p.status === 'planned') { if (!f.ok) add('info', p, `planned fact fails: ${f.line} (${f.malformed ? 'malformed' : f.note})`); }
      else if (f.malformed) add('error', p, `malformed fact line: ${f.line}`);
      else if (f.missing && isOutside(projectRoot, f.file)) { if (ACTIVE.includes(p.status)) add('warning', p, `sibling not found: ${f.file}`); }
      else if (ACTIVE.includes(p.status) && !f.ok) {
        add('error', p, `fact fails: ${f.line} (${f.note})`);
        // a broken boundary lists each breaking import (file->specifier, no line), so the baseline can tell a new break from a known one
        if (f.breaks?.length) findings.at(-1).imports = [...new Set(f.breaks.map((e) => `${e.file}->${e.spec}`))].sort();
      }
      else if (p.status === 'sketch' && !f.ok) add('warning', p, `fact fails: ${f.line} (${f.note})`); // a sketch's facts are checked, softly
      else if (GONE.includes(p.status) && f.ok) add('warning', p, `retired page's fact still holds: ${f.line}`);
      // `check --verbose`: a boundary that holds holds over the imports that were read; say what its area's graph could not read
      if (opts.verbose && ACTIVE.includes(p.status) && f.ok && /^area\s/.test(f.line)) {
        const s = model.importStats.get(parseBoundary(f.line)?.from);
        const gaps = [s?.unresolved && `${s.unresolved} unresolved import${s.unresolved === 1 ? '' : 's'}`, s?.unparsed.length && `${s.unparsed.length} file${s.unparsed.length === 1 ? '' : 's'} not parsed`].filter(Boolean);
        if (gaps.length) add('info', p, `holds over the imports that were read: ${gaps.join(' and ')} in area ${parseBoundary(f.line).from} (specdoc areas --unresolved): ${f.line}`);
      }
    }
    if (p.switch.length) {
      switches ||= loadSwitches(config, projectRoot);
      const label = Array.isArray(p.switch) ? `[${p.switch.join(', ')}]` : p.switch;
      if (switches.error) add('error', p, `switch ${label}: ${switches.error}`);
      else {
        for (const name of asList(p.switch).map((e) => e.replace(/^!/, ''))) {
          if (!Object.hasOwn(switches.data, name)) add('warning', p, `switch ${name} is not in ${config.switches}`);
          else if (switchStatus(switches.data[name]) === null) add('warning', p, `switch ${name} has value ${JSON.stringify(switches.data[name])}, which is not on, off or a status`);
        }
        const s = switchState(p.switch, switches.data);
        if (s === 'live' && p.status !== 'live') add('warning', p, `switch ${label} is on but the page says ${p.status}`);
        else if (s === 'off' && p.status === 'live') add('warning', p, `page says live but switch ${label} is off`);
        else if (s && s !== 'live' && s !== 'off' && s !== p.status) add('warning', p, `switch ${label} says ${s} but the page says ${p.status}`);
      }
    }
    for (const k of Object.keys(p.fields)) if (!known.includes(k)) add('warning', p, `unknown header key "${k}"`);
  }
  // possible duplicates, within non-retired pages or within retired ones: the same title, or the same code: set (2+ entries;
  // non-retired pages also need the same type, since a decision and the mechanism it governs often claim the same files)
  const seen = new Map();
  for (const p of pages.filter((q) => q.id)) {
    const cls = GONE.includes(p.status) ? 'retired' : `current ${p.type}`;
    const title = p.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const code = p.code.length > 1 ? p.code.map((c) => slash(path.normalize(c)).replace(/\/$/, '')).sort().join('\n') : '';
    const keys = [title && `${cls.split(' ')[0]} title ${title}`, code && `${cls} code ${code}`].filter(Boolean);
    const first = keys.map((k) => seen.get(k)).find(Boolean);
    if (first) add('warning', p, `possible duplicate of ${first.id}`);
    for (const k of keys) if (!seen.has(k)) seen.set(k, p);
  }
  findings.push(...termFindings(pages, config.orderKey));

  const briefsDir = path.join(root, BRIEFS_DIR);
  if (fs.existsSync(briefsDir)) for (const abs of listMarkdown(briefsDir)) findings.push(...briefFindings(loadBrief(root, abs), byId));

  const indexPath = path.join(root, INDEX_FILE);
  if (!fs.existsSync(indexPath)) findings.push(finding('warning', INDEX_FILE, null, 'missing (run: specdoc index)'));
  else if (fs.readFileSync(indexPath, 'utf8').replace(/\r\n/g, '\n') !== renderIndex(pages)) {
    findings.push(finding('warning', INDEX_FILE, null, 'out of date (run: specdoc index)'));
  }

  const of = (level) => findings.filter((f) => f.level === level);
  const errors = of('error');
  const result = { ok: errors.length === 0, errors, warnings: of('warning'), info: of('info'), staleCount, pageCount: pages.length };
  // the baseline (docs/pages/specdoc-baseline.json): known findings are reported apart and do not count; opts.baseline false ignores it
  if (opts.baseline === false) return result;
  let baseline;
  try { baseline = loadBaseline(root); } catch (e) { throw new UsageError(e.message); }
  return baseline ? applyBaseline(result, baseline) : result;
}

// ---------- stamp ----------

// Restamps the given pages in place: every entry that resolves; unresolved ones are left as they are, with a WARN.
// upgrade: only rewrite link stamps that are fresh under the v4 rule to the new form. Returns { lines, code } for printing
// (the last line is the summary); code 1 when nothing resolved and something did not.
export function stampPages(byId, ids, projectRoot, { upgrade = false } = {}) {
  const lines = [];
  let resolved = 0, unresolved = 0, changedCount = 0, pagesChanged = 0;
  for (const id of ids) {
    const p = byId.get(id);
    for (const key of LIST_KEYS) {
      for (const e of p.entries[key]) {
        if (stampsOf(key, e.target, byId, projectRoot).length) { resolved++; continue; }
        const { file, anchor } = splitAnchor(e.target);
        if (!isPageEntry(key, e.target) && isOutside(projectRoot, file)) { lines.push(`${p.file}: ${e.target} (sibling not found, left as is)`); continue; }
        unresolved++;
        const why = isPageEntry(key, e.target) ? `${key} entry "${e.target}" names no page`
          : anchor && fs.existsSync(path.resolve(projectRoot, file)) ? anchorIssue(projectRoot, e.target) : `${key} path "${e.target}" does not exist`;
        lines.push(`WARN ${p.file}: ${why} (left as is)`);
      }
    }
    const stampOf = (key, target, stamp) => {
      const [now, v4] = stampsOf(key, target, byId, projectRoot);
      return !upgrade ? now : isPageEntry(key, target) && stamp && stamp === v4 && stamp !== now ? now : null;
    };
    const raw = fs.readFileSync(p.abs, 'utf8');
    const { text, changed } = restamp(raw, stampOf);
    if (text !== raw) { fs.writeFileSync(p.abs, text); pagesChanged++; }
    changedCount += changed.length;
    if (!upgrade) for (const c of changed) lines.push(`${p.file}: ${c.target}@${c.to} (${c.from ? `was @${c.from}` : 'new'})`);
  }
  lines.push(upgrade ? `upgraded ${changedCount} link stamps in ${pagesChanged} pages` : `${ids.length} pages, ${changedCount} entries changed, ${unresolved} unresolved`);
  return { lines, code: !resolved && unresolved ? 1 : 0 };
}

// Trail `stamp` events, one per page: { pages: [id], pageChanged, auto? }. pageChanged: the page's body changed since its
// previous stamp. A body hash per page is kept in .specdoctor/page-bodies.json; for a page stamped for the first time the body
// at git HEAD stands in (a page not in git counts as changed). auto: the hooks stamped it, not an agent or a person.
export function stampEvents(projectRoot, pages, { session = null, auto = false } = {}) {
  const file = path.join(projectRoot, '.specdoctor', 'page-bodies.json');
  let store = {};
  try { store = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* none yet */ }
  const bodyHash = (body) => hash8(String(body).replace(/\r\n/g, '\n').trim(), 'utf8');
  const events = [];
  for (const p of pages) {
    const now = bodyHash(p.body);
    let prev = store[p.id];
    if (prev === undefined) {
      const old = git(projectRoot, 'show', `HEAD:./${slash(path.relative(projectRoot, p.abs))}`);
      const res = old === null ? null : parseHeader(old);
      prev = res && !res.error ? bodyHash(res.body) : null;
    }
    store[p.id] = now;
    events.push(trailAppend(projectRoot, { session, kind: 'stamp', pages: [p.id], pageChanged: prev !== now, ...(auto ? { auto: true } : {}) }));
  }
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(store)); } catch { /* best effort */ }
  return events;
}

// claim (add) or unclaim (remove) code: entries of a page in place: only the code: line changes (added before the closing ---
// when there is none), line endings kept. New entries are stamped when they resolve; one that does not is added unstamped with a
// WARN. Returns { lines, code }: code 1 when an entry did not resolve or (unclaim) was not claimed.
export function editClaims(p, entries, claim, byId, projectRoot) {
  const raw = fs.readFileSync(p.abs, 'utf8');
  const parts = raw.split(/(?<=\n)/);
  let at = -1, close = -1;
  for (let i = 1; i < parts.length && close < 0; i++) {
    const line = parts[i].replace(/\r?\n$/, '');
    if (line.trim() === '---') close = i;
    else if (/^code\s*:/.test(line)) at = i;
  }
  if (!/^---\s*$/.test(parts[0] || '') || close < 0) throw new UsageError(`${p.file} has no header to edit`);
  const eol = (at >= 0 ? /\r?\n$/.exec(parts[at])?.[0] : null) ?? (raw.includes('\r\n') ? '\r\n' : '\n');
  const m = at >= 0 ? /^(code\s*:\s*)(.*?)\s*$/.exec(parts[at].replace(/\r?\n$/, '')) : null;
  const inner = m ? (m[2].startsWith('[') && m[2].endsWith(']') ? m[2].slice(1, -1) : m[2]) : '';
  const list = inner.split(',').map((s) => s.trim()).filter(Boolean);
  const lines = [];
  let code = 0;
  for (const given of entries) {
    const t = splitStamp(given.replace(/\\/g, '/')).target;
    const i = list.findIndex((x) => splitStamp(x).target === t);
    if (!claim) {
      if (i < 0) { lines.push(`WARN ${p.file}: ${t} is not claimed`); code = 1; }
      else { list.splice(i, 1); lines.push(`${p.file}: unclaimed ${t}`); }
    } else if (i >= 0) lines.push(`${p.file}: ${t} already claimed`);
    else {
      const [s] = stampsOf('code', t, byId, projectRoot);
      list.push(s ? `${t}@${s}` : t);
      if (s) lines.push(`${p.file}: claimed ${t}@${s}`);
      else {
        const { file, anchor } = splitAnchor(t);
        lines.push(`WARN ${p.file}: claimed ${t} unstamped: ${anchor && fs.existsSync(path.resolve(projectRoot, file)) ? anchorIssue(projectRoot, t) : `code path "${t}" does not exist`}`);
        code = 1;
      }
    }
  }
  const line = `${m ? m[1] : 'code: '}[${list.join(', ')}]${eol}`;
  if (at >= 0) parts[at] = line;
  else if (list.length) parts.splice(close, 0, line);
  const text = parts.join('');
  if (text !== raw) fs.writeFileSync(p.abs, text);
  return { lines, code };
}

// ---------- index ----------

const byIdOrder = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const cell = (s) => String(s).replace(/\|/g, '\\|');
const linkPath = (file) => file.split('/').map(encodeURIComponent).join('/');

// Pages with all required fields and a valid status, in index order (status, then id).
const indexed = (pages) => INDEX_ORDER.flatMap((s) => pages.filter((p) => p.complete && p.status === s).sort(byIdOrder));

// The INDEX.md text. A Type column appears when any page has a type.
export function renderIndex(pages) {
  const typed = indexed(pages).some((p) => p.type);
  const out = ['<!-- Generated by specdoc ("specdoc index"). Do not edit by hand. -->', '', '# Index'];
  for (const status of INDEX_ORDER) {
    const rows = indexed(pages).filter((p) => p.status === status);
    if (!rows.length) continue;
    out.push('', `## ${status} (${rows.length})`, '', typed ? '| id | type | title | summary |' : '| id | title | summary |', typed ? '|---|---|---|---|' : '|---|---|---|');
    for (const p of rows) out.push(`| [${cell(p.id)}](${linkPath(p.file)}) |${typed ? ` ${cell(p.type)} |` : ''} ${cell(p.title)} | ${cell(p.summary)} |`);
  }
  return out.join('\n') + '\n';
}

// Records for index --json and list --json. Optional keys appear only when the page has them.
export function pageRecords(pages, byId, projectRoot, config = { orderKey: 'order' }, model = null) {
  const sw = pages.some((p) => p.switch.length) ? loadSwitches(config, projectRoot).data || {} : {};
  return indexed(pages).map((p) => {
    const r = { id: p.id, title: p.title, status: p.status, summary: p.summary, file: p.file, links: p.links, code: p.code, stale: staleEntries(p, byId, projectRoot).map((e) => e.target) };
    if (p.type) r.type = p.type;
    for (const k of ['replaces', 'about', ...TERM_KEYS]) if (p[k].length) r[k] = p[k];
    if (p.switch.length) {
      const state = Array.isArray(p.switch) ? switchState(p.switch, sw) : null;
      r.switch = p.switch;
      r.switchValue = Array.isArray(p.switch) ? (state ? state === 'live' : null) : Object.hasOwn(sw, p.switch) ? sw[p.switch] : null;
    }
    const facts = pageFacts(p, projectRoot, false, model);
    if (facts) r.facts = facts.map(({ line, ok, actual }) => ({ line, ok, actual }));
    return r;
  });
}

// ---------- coverage ----------

// A glob as a RegExp over a /-separated path: `*` (no slash), `**` (anything), `?` (one char, no slash).
export function globRe(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') { i++; if (glob[i + 1] === '/') { i++; re += '(?:.*/)?'; } else re += '.*'; }
    else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

// Files under the src dirs, split into claimed (by a non-retired page's code:), unclaimed, and claimed only by retired pages.
export function coverage(pages, projectRoot, cfg) {
  const ignore = (cfg.ignore || []).map(globRe);
  const files = new Set();
  for (const d of cfg.src) {
    const abs = path.resolve(projectRoot, d);
    if (!fs.existsSync(abs)) throw new UsageError(`coverage src "${d}" not found`);
    // a folder: every file under it; a file (a tool that lives at the root, say): that file
    for (const f of fs.statSync(abs).isDirectory() ? walkFiles(abs) : [abs]) files.add(slash(path.relative(projectRoot, f)));
  }
  const all = [...files].filter((f) => !ignore.some((re) => re.test(f))).sort();
  const claims = pages.flatMap((p) => p.code.map((c) => {
    const { file, anchor } = splitAnchor(c);
    return { p, at: slash(path.relative(projectRoot, path.resolve(projectRoot, file))).replace(/\/$/, ''), anchor };
  }));
  const covers = (c, f) => c.at === '' || f === c.at || (!c.anchor && f.startsWith(c.at + '/'));
  const out = { files: all.length, claimed: [], unclaimed: [], retiredOnly: [] };
  const anchorsOnly = [];
  for (const f of all) {
    const by = claims.filter((c) => covers(c, f));
    const current = by.filter((c) => !GONE.includes(c.p.status));
    if (current.length) {
      out.claimed.push(f);
      if (current.every((c) => c.anchor)) anchorsOnly.push({ file: f, anchors: [...new Set(current.map((c) => c.anchor))] });
    } else if (by.length) out.retiredOnly.push({ file: f, pages: [...new Set(by.map((c) => c.p.id))] });
    else out.unclaimed.push(f);
  }
  if (anchorsOnly.length) out.anchorsOnly = anchorsOnly; // informational: claimed, but only in part
  return out;
}

// The head of the coverage report: which unclaimed code deserves a page first (settled and imported by at least one file, most
// imported first), then what is still changing. Empty when neither applies, so a small project's report is unchanged.
export function rankedText(ranked = [], max = 10) {
  if (!ranked.length) return [];
  const settled = ranked.filter((x) => !x.changing && x.importers), changing = ranked.filter((x) => x.changing); // nothing imports it: no claim to go first
  const used = (n) => `used by ${n} file${n === 1 ? '' : 's'}`;
  const lines = [];
  if (settled.length) {
    lines.push(`Deserves a page first (${settled.length}${settled.length > max ? `, top ${max}` : ''}): settled and depended on`);
    for (const x of settled.slice(0, max)) lines.push(`  ${x.file}  ${x.days === null ? '' : `settled ${x.days >= 365 ? 'a year or more' : `${x.days} days`}, `}${used(x.importers)}`);
  }
  if (changing.length) {
    lines.push(`Still changing (${changing.length}): a page can wait (or use status: sketch)`);
    for (const x of changing.slice(0, 5)) lines.push(`  ${x.file}  ${x.fresh ? 'not committed yet' : `${x.recent} commits in ${CHURN_DAYS} days`}, ${used(x.importers)}`);
    if (changing.length > 5) lines.push(`  ...and ${changing.length - 5} more (--json)`);
  }
  return lines.length ? [...lines, ''] : [];
}

// Text report: files grouped by folder with counts, then totals.
function coverageText(r) {
  const lines = [];
  const group = (title, items) => {
    lines.push(`${title} (${items.length}):`);
    const dirs = new Map();
    for (const it of items) {
      const f = it.file || it;
      const d = f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : '.';
      const tags = it.pages || it.anchors?.map((a) => `#${a}`);
      dirs.set(d, [...(dirs.get(d) || []), tags ? `${f}  [${tags.join(', ')}]` : f]);
    }
    for (const [d, list] of dirs) lines.push(`  ${d}/ (${list.length})`, ...list.map((f) => `    ${f}`));
  };
  lines.push(...rankedText(r.ranked));
  group('Unclaimed', r.unclaimed);
  group('Claimed only by retired pages', r.retiredOnly);
  if (r.anchorsOnly) group('Claimed only through anchors', r.anchorsOnly);
  lines.push(`${r.files} files, ${r.claimed.length} claimed, ${r.unclaimed.length} unclaimed, ${r.retiredOnly.length} claimed only by retired pages${r.anchorsOnly ? `, ${r.anchorsOnly.length} only through anchors` : ''}`);
  return lines;
}

// ---------- rules / init ----------

// The rules for any project built by or with AI, for the file every session reads (CLAUDE.md, AGENTS.md).
// <root> and <tool> are filled in by rulesText.
export const RULES = [
  '## Design pages (specdoc)',
  'Tool: `<tool>` (below: `specdoc`).',
  'Design lives in `<root>/` as small pages, one thing each; `<root>/INDEX.md` is generated. These rules bind every session and agent.',
  '1. **Page before code.** Before building anything, find its page (INDEX.md or `specdoc list --json`). None: write one with `status: planned` first.',
  '   Code still churning (an experiment): `status: sketch`, which may claim code but is never owed a re-read.',
  '2. **Decisions get pages the same session.** A choice the human makes in chat becomes (or updates) a page with `type: decision`, quoting them and dated.',
  '   Never leave a decision only in chat, a commit message or STATE.md.',
  '3. **Built means proved.** When something is built: set the status, claim what the page is about (`specdoc claim <id> <path>`; in a big shared file',
  '   `path#symbol`, not the whole file; its subject, not every function it mentions), put the numbers and claims the page makes in a ```facts block,',
  '   then `specdoc stamp <id>` and `specdoc index`. Never say "built" or "live" from memory: read the page and run `specdoc check`.',
  '4. **A failing fact is a real disagreement.** Fix the code or the page (and say which, and why); never delete a fact to make check pass.',
  '5. **Replacing something:** the new page lists it in `replaces:`; the old page becomes `superseded` and keeps facts describing the OLD behaviour, so',
  '   check warns while the old code still runs. Remove the old code, or record on the page why it stays.',
  '6. **"Changed since stamped"** means re-read the page against the change, fix it, then stamp. Never stamp without reading.',
  '7. **Keep pages small** (under ~300 words); point at code instead of copying it; numbers that must be stated go in facts.',
  '8. **Handing work to another AI or a person:** `specdoc pack <ids>` (or `--brief <name>`, `--since <date>`). Packs are regenerated, never saved as docs.',
  '9. **Open work is to-do lists**, one dated file per piece of work: `<todo>/YYYY-MM-DD-what.md`, tick boxes, items for the human starting with their name',
  '   (`- [ ] Sam: pick a name`). STATE.md only points at them; never type a count, `specdoc todo` counts. A finished list is deleted (git keeps it).',
  '10. `specdoc check` runs with the tests; errors fail them. `specdoc coverage` lists code no page describes: give new code a page.',
  '11. **Start from the overview** (`specdoc overview`; the hooks load it, and bring a file\'s pages when it is read). A new code file is claimed by',
  '   a page when it is created; an edited file leaves its pages owed until they are re-read and stamped. The map: `specdoc map`.',
].join('\n');
// Extra rules for agents without hooks (AGENTS.md readers, Cursor): what the hooks do for Claude Code, done by hand.
export const NO_HOOK_RULES = [
  '12. **No hooks here, so do by hand what they do.** At session start run `<tool> overview`. Before editing a file run `<tool> which <file>`',
  '   and read the pages it names; after editing, re-read them, fix what changed, then `specdoc stamp <id>`. Before you finish, run `specdoc check`.',
].join('\n');
// Which rules text a file gets: CLAUDE.md has the hooks; AGENTS.md and Cursor rules do not.
export const needsHandRules = (file) => /(^|\/)AGENTS\.md$/i.test(file) || /\.mdc$/i.test(file);
export const AGENT_TARGETS = { claude: 'CLAUDE.md', 'agents-md': 'AGENTS.md', cursor: '.cursor/rules/specdoctor.mdc' };
const AGENT_ALIASES = { agents: 'agents-md', codex: 'agents-md', jules: 'agents-md', amp: 'agents-md', 'claude-code': 'claude' };
const CURSOR_HEAD = '---\ndescription: specdoctor design-page rules: read the pages for a file before editing it, keep them true, run check before finishing\nalwaysApply: true\n---\n\n';
// --agents list -> [{ file, head }]; head is the frontmatter a new file starts with (Cursor).
export function agentTargets(list) {
  const names = splitList(list || '').flatMap((n) => (n === 'all' ? Object.keys(AGENT_TARGETS) : [AGENT_ALIASES[n.toLowerCase()] || n.toLowerCase()]));
  for (const n of names) if (!AGENT_TARGETS[n]) throw new UsageError(`--agents: unknown agent "${n}" (use claude, agents-md (codex, jules, amp), cursor or all)`);
  return [...new Set(names)].map((n) => ({ file: AGENT_TARGETS[n], head: n === 'cursor' ? CURSOR_HEAD : '' }));
}
export const rulesText = (root, tool) => RULES.replaceAll('<root>', root).replaceAll('<todo>', path.posix.join(path.posix.dirname(root), 'todo')).replaceAll('<tool>', tool);
const RULES_OPEN = '<!-- specdoc:rules -->';
const RULES_CLOSE = '<!-- /specdoc:rules -->';
const RULES_BLOCK = /<!-- specdoc:rules -->[\s\S]*?<!-- \/specdoc:rules -->/;

// The rules for this pages root and this tool file, both as paths from the project root (the command gains `--root` when the
// pages root is not the default, so the commands work as written from the project root).
function projectRules(root, projectRoot, file = '') {
  const text = rulesText(slash(path.relative(projectRoot, root)) || '.', toolCommand(root, projectRoot));
  return needsHandRules(file) ? text + '\n' + NO_HOOK_RULES.replaceAll('<tool>', toolCommand(root, projectRoot)) : text;
}
// The command that runs this tool from the project root: `node <tool>` (+ `--root <root>` when not the default).
// How the rules, hooks and MCP config should run this tool: installed from npm into the project, `npx specdoc` (the local bin);
// from an npm folder outside the project (the npx cache, a global install), `npx -y specdoctor`; anything else (vendored, or a
// checkout used from elsewhere), `node <path>/specdoc.mjs`.
function toolCommand(root, projectRoot, file = fileURLToPath(import.meta.url)) {
  const rel = (p) => slash(path.relative(projectRoot, p)) || '.';
  const r = rel(root);
  const kind = installKind(projectRoot, file);
  const cmd = { path: `node ${rel(file)}`, project: 'npx specdoc', npx: 'npx -y specdoctor', global: 'specdoc' }[kind];
  return `${cmd}${r === DEFAULT_ROOT ? '' : ` --root ${r}`}`;
}

// How this copy of the tool is installed, as seen from a project: 'path' (vendored, or a checkout used from elsewhere: run by
// path), 'project' (the project's own node_modules), 'npx' (npm's npx cache) or 'global' (`npm install -g specdoctor`: one copy
// for every project on the machine, updated once with `npm update -g specdoctor`).
export function installKind(projectRoot, file = fileURLToPath(import.meta.url)) {
  const parts = slash(file).split('/');
  if (parts.includes('_npx')) return 'npx';
  if (!parts.includes('node_modules')) return 'path';
  return isOutside(projectRoot, file) ? 'global' : 'project';
}

// Writes the rules block into a file: replaced between the markers, else appended after one blank line, else a new file.
// Keeps the file's line endings. Returns what it did.
export function writeRules(abs, rules, head = '') {
  const old = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
  const eol = old && old.includes('\r\n') ? '\r\n' : '\n';
  const block = [RULES_OPEN, rules, RULES_CLOSE].join('\n').replace(/\n/g, eol);
  let text;
  if (old === null || !old.trim()) text = head.replace(/\n/g, eol) + block + eol;
  else if (RULES_BLOCK.test(old)) text = old.replace(RULES_BLOCK, () => block);
  else text = old.replace(/(\r?\n)*$/, '') + eol + eol + block + eol;
  if (text === old) return 'rules block up to date in';
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, text);
  return old === null ? 'created (rules block)' : RULES_BLOCK.test(old) ? 'updated rules block in' : 'appended rules block to';
}

// 'missing' (no file or no markers), 'stale' (markers hold other text) or null.
function rulesProblem(abs, rules) {
  let text;
  try { text = readText(abs); } catch { return 'missing'; }
  const m = RULES_BLOCK.exec(text);
  if (!m) return 'missing';
  return m[0].slice(RULES_OPEN.length, -RULES_CLOSE.length).trim() === rules ? null : 'stale';
}

// Makes .gitattributes keep the tool's .mjs files LF (a CRLF `#!` line breaks importing it on Windows checkouts),
// unless a line with eol=lf already covers the tool. dir: the tool folder from the project root. Returns what it did.
function gitattributes(projectRoot, dir) {
  const abs = path.join(projectRoot, '.gitattributes');
  const want = `${dir ? `${dir}/` : '/'}**/*.mjs text eol=lf`;
  const old = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
  const covered = (old || '').split(/\r?\n/).some((l) => {
    const [pat, ...attrs] = l.trim().split(/\s+/);
    if (!pat || pat.startsWith('#') || !attrs.includes('eol=lf')) return false;
    const p = pat.replace(/^\//, '');
    return ['specdoc.mjs', 'lib/project.mjs'].every((f) => globRe(p).test(p.includes('/') ? `${dir ? `${dir}/` : ''}${f}` : path.posix.basename(f)));
  });
  if (covered) return 'left alone .gitattributes (already keeps the tool LF)';
  const eol = old && old.includes('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(abs, (old || '') + (old && !old.endsWith('\n') ? eol : '') + want + eol);
  return `${old === null ? 'created' : 'appended to'} .gitattributes: ${want}`;
}

// Makes .gitignore ignore `.specdoctor/` (the map, the trail, comments, serve.json: local state, never committed), in a git
// project. `stamp` and the hooks write the trail there, so without this the first stamp leaves an untracked folder.
function gitignoreState(projectRoot) {
  if (!fs.existsSync(path.join(projectRoot, '.git'))) return null;
  const abs = path.join(projectRoot, '.gitignore');
  const old = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
  if ((old || '').split(/\r?\n/).some((l) => /^\/?\.specdoctor\/?\s*$/.test(l.trim()))) return 'left alone .gitignore (already ignores .specdoctor/)';
  const eol = old && old.includes('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(abs, (old || '') + (old && !old.endsWith('\n') ? eol : '') + '.specdoctor/' + eol);
  return `${old === null ? 'created' : 'appended to'} .gitignore: .specdoctor/`;
}

// Where the code is, for a new specdoc.json: the top-level folders holding code (not docs, examples, tests or a vendored copy of
// this tool) and the code files at the root (not config files). `ignore` gets the test globs when tests sit inside those.
const NOT_SRC_DIR = /^(docs?|examples?|benchmarks?|\.\w+)$/i;
const CONFIG_FILE_NAME = /^\.|(^|\.)(config|rc)\.[cm]?[jt]s$|^(setup|conftest)\.py$/;
function guessCoverage(projectRoot) {
  const files = projectFiles(projectRoot);
  const exempt = exemptFilter(files);
  const code = sourceFiles(files).filter((f) => !exempt(f));
  const src = new Set();
  for (const f of code) {
    const [top, ...rest] = f.split('/');
    if (rest.length ? !NOT_SRC_DIR.test(top) : !CONFIG_FILE_NAME.test(top)) src.add(rest.length ? top : f);
  }
  // no code yet: the usual folders, when they exist
  const none = !src.size;
  if (none) for (const d of ['src', 'lib', 'app']) if (fs.existsSync(path.join(projectRoot, d)) && fs.statSync(path.join(projectRoot, d)).isDirectory()) src.add(d);
  const list = none ? [...src] : [...src].sort((a, b) => (a.includes('.') && !a.includes('/') ? 1 : 0) - (b.includes('.') && !b.includes('/') ? 1 : 0) || a.localeCompare(b));
  const inside = files.filter((f) => exempt(f) && list.some((d) => f === d || f.startsWith(d + '/')));
  const ignore = [];
  if (inside.some((f) => /(^|[._-])(test|tests|spec)\.[^/.]+$|_test\./.test(f))) ignore.push('**/*.test.*', '**/*.spec.*', '**/*_test.*');
  for (const d of ['test', 'tests', '__tests__', 'spec', 'e2e', '__mocks__', 'fixtures']) if (inside.some((f) => f.split('/').includes(d))) ignore.push(`**/${d}/**`);
  for (const f of files) if (f.endsWith('/specdoc.mjs') && files.includes(f.replace(/specdoc\.mjs$/, 'lib/project.mjs')) && list.some((d) => f.startsWith(d + '/'))) ignore.push(`${f.replace(/\/specdoc\.mjs$/, '')}/**`);
  return { src: list, ignore };
}

// Sets up a project: pages root, specdoc.json, INDEX.md (never overwritten), with rulesFile the rules block, and when the tool
// lives inside the project a .gitattributes line. Returns one line per file: what was created, updated or left alone.
// A rulesFile missing at the project root while one of that name exists in a subfolder is a usage error, unless force.
// defaultRoot (no --root given): a root without specdoc.json while a specdoc.json exists elsewhere in the project is refused too.
export function init(root, projectRoot, rulesFile, { force = false, defaultRoot = false, agents = '' } = {}) {
  if (defaultRoot && !force && !fs.existsSync(path.join(root, CONFIG_FILE))) {
    const roots = walkFiles(projectRoot).filter((f) => path.basename(f) === CONFIG_FILE).map((f) => slash(path.relative(process.cwd(), path.dirname(f))) || '.');
    if (roots.length) throw new UsageError(`no pages root at ${slash(path.relative(process.cwd(), root))}, but ${CONFIG_FILE} is in ${roots.join(' and ')}; did you mean --root ${roots[0]}? (--force creates it)`);
  }
  if (rulesFile && !force && !fs.existsSync(path.resolve(projectRoot, rulesFile))) {
    const near = walkFiles(projectRoot).filter((f) => path.basename(f) === path.basename(rulesFile)).map((f) => slash(path.relative(projectRoot, f)));
    if (near.length) throw new UsageError(`${rulesFile} does not exist at the project root; did you mean ${near.join(' or ')}? (--force creates it)`);
  }
  if (rulesFile) rulesFile = slash(path.relative(projectRoot, path.resolve(projectRoot, rulesFile)));
  // every rules file to write: --rules <file>, then each --agents target (a file named twice once)
  const targets = [...(rulesFile ? [{ file: rulesFile, head: /\.mdc$/i.test(rulesFile) ? CURSOR_HEAD : '' }] : []), ...agentTargets(agents)]
    .filter((t, i, all) => all.findIndex((u) => u.file === t.file) === i);
  const out = [];
  const say = (what, abs) => out.push(`${what} ${slash(path.relative(projectRoot, abs)) || '.'}`);
  if (fs.existsSync(root)) say('left alone', root);
  else { fs.mkdirSync(root, { recursive: true }); say('created', root); }
  const cfgPath = path.join(root, CONFIG_FILE);
  const writeJson = (data) => fs.writeFileSync(cfgPath, JSON.stringify(data, null, 2) + '\n');
  if (!fs.existsSync(cfgPath)) {
    const guess = guessCoverage(projectRoot);
    writeJson({ coverage: guess, ...(targets.length ? { rules: targets.map((t) => t.file) } : {}) });
    say('created', cfgPath);
    out.push(guess.src.length ? `guessed coverage.src: ${guess.src.join(', ')} (edit ${CONFIG_FILE} if that is wrong)` : `no code found to guess coverage.src from: name its folders in ${CONFIG_FILE}`);
  } else if (targets.some((t) => !loadConfig(root).rules.includes(t.file))) {
    const data = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    writeJson({ ...data, rules: [...(data.rules || []), ...targets.map((t) => t.file).filter((f) => !(data.rules || []).includes(f))] });
    say('updated (rules)', cfgPath);
  } else say('left alone', cfgPath);
  const indexPath = path.join(root, INDEX_FILE);
  if (fs.existsSync(indexPath)) say('left alone', indexPath);
  else { fs.writeFileSync(indexPath, renderIndex(loadPages(root).pages)); say('created', indexPath); }
  for (const { file, head } of targets) {
    const abs = path.resolve(projectRoot, file);
    say(writeRules(abs, projectRules(root, projectRoot, file), head), abs);
    const ignored = spawnSync('git', ['check-ignore', '-q', '--', file], { cwd: projectRoot, windowsHide: true });
    if (!ignored.error && ignored.status === 0) out.push(`WARN ${file} is gitignored: the rules block will not be committed, so other checkouts and agents will not see it (un-ignore it, or use a tracked file: init --rules <file>)`);
  }
  // other agents' files that exist but were not asked for: say so, write nothing
  for (const [name, file] of [['agents-md', 'AGENTS.md'], ['cursor', '.cursor']]) {
    if (fs.existsSync(path.join(projectRoot, file)) && !targets.some((t) => t.file === AGENT_TARGETS[name])) out.push(`hint: ${file} exists; add the rules block there too with: init --agents ${name}`);
  }
  const toolDir = path.dirname(fileURLToPath(import.meta.url));
  if (!isOutside(projectRoot, toolDir)) out.push(gitattributes(projectRoot, slash(path.relative(projectRoot, toolDir))));
  const ignored = gitignoreState(projectRoot);
  if (ignored) out.push(ignored);
  return out;
}

// ---------- pack ----------

// Header links, replaces and about, then body [[id]]s in reading order (history left out unless asked), unique.
const refsOf = (p, history) => [...new Set([...p.links, ...p.replaces, ...p.about, ...bodyRefs(history ? p.body : stripHistory(p.body))])];

// Chooses the pages for a pack. Returns { order, left, fullSet }: named pages first, then linked
// pages breadth-first by first mention, then any `full` page not reached by links.
export function collectPack(byId, ids, { depth = 1, full = [], history = false } = {}) {
  const named = [...new Set(ids)];
  for (const id of [...named, ...full]) if (!byId.has(id)) throw new UsageError(`no page with id "${id}"`);
  const fullSet = new Set([...named, ...full]);
  const included = new Map(named.map((id) => [id, byId.get(id)]));
  const left = new Map();
  let frontier = named;
  for (let d = 0; d < depth && frontier.length; d++) {
    const next = [];
    for (const id of frontier) {
      for (const r of refsOf(byId.get(id), history)) {
        const p = byId.get(r);
        if (!p || included.has(r) || left.has(r)) continue;
        if (GONE.includes(p.status) && !fullSet.has(r)) { left.set(r, p); continue; } // pulled in by a link only
        included.set(r, p);
        next.push(r);
      }
    }
    frontier = next;
  }
  for (const id of full) if (!included.has(id)) included.set(id, byId.get(id));
  return { order: [...included.values()], left: [...left.values()], fullSet };
}

// How an [[id]] reads in a pack: the title in bold, plus "(not included)" when that page is not in the pack.
const refText = (id, included, byId) => (included.has(id) ? `**${included.get(id).title}**` : `**${byId?.get(id)?.title || id}** (not included)`);

// Body text for the pack: history dropped, [[id]] rewritten, headings pushed under the page's ## heading.
function packBody(body, included, { history = false, shift = 2, byId } = {}) {
  let fenced = false;
  return (history ? body : stripHistory(body)).split(/\r?\n/).map((line) => {
    if (FENCE.test(line)) fenced = !fenced;
    if (!fenced && shift) line = line.replace(/^(#{1,6})(?=\s)/, (h) => '#'.repeat(Math.min(6, h.length + shift)));
    if (fenced || FENCE.test(line)) return line;
    return line.split(/(`+[^`]*?`+)/).map((s, i) => (i % 2 ? s : s.replace(REF, (_, id) => refText(id, included, byId)))).join('');
  }).join('\n').trim();
}

// A data file (or `file.json#dotted.path` subtree) for a pack's Data section: { label, lang, text }.
export function loadData(spec, projectRoot) {
  const at = spec.lastIndexOf('#');
  const file = at >= 0 ? spec.slice(0, at) : spec;
  let text;
  try { text = readText(path.resolve(projectRoot, file)); } catch { throw new UsageError(`data file not found: ${file}`); }
  if (at >= 0) {
    if (!/\.json$/i.test(file)) throw new UsageError(`data "${spec}": a #path needs a .json file`);
    let v;
    try { v = jsonAt(JSON.parse(text), spec.slice(at + 1)); } catch { throw new UsageError(`data file ${file} is not valid JSON`); }
    if (v === undefined) throw new UsageError(`data "${spec}": path not found`);
    text = JSON.stringify(v, null, 2);
  }
  return { label: spec, lang: path.extname(file).slice(1).toLowerCase(), text: text.replace(/\n+$/, '') };
}

// A ```mermaid flowchart of the pack's pages: links solid, replaces dashed, teaches -> uses labelled with the term.
export function renderMermaid(order, history = false) {
  const node = new Map(order.map((p, i) => [p.id, `n${i}`]));
  const q = (s) => `"${String(s).replace(/"/g, '#quot;')}"`;
  const lines = ['```mermaid', 'flowchart LR', ...order.map((p) => `  ${node.get(p.id)}[${q(`${p.title} (${p.status})`)}]`)];
  const seen = new Set();
  const edge = (a, b, arrow, key = '') => {
    if (a === b || !node.has(a) || !node.has(b) || seen.has(`${a}>${b}${key}`)) return;
    seen.add(`${a}>${b}${key}`);
    lines.push(`  ${node.get(a)} ${arrow} ${node.get(b)}`);
  };
  for (const p of order) for (const r of [...p.replaces, ...order.filter((x) => x.superseded_by === p.id).map((x) => x.id)]) edge(p.id, r, '-.->|replaces|');
  for (const p of order) for (const r of p.about) edge(p.id, r, '-.->|about|');
  for (const p of order) for (const r of [...p.links, ...bodyRefs(history ? p.body : stripHistory(p.body))]) edge(p.id, r, '-->');
  for (const t of order) for (const word of t.teaches) for (const u of order) if (u.uses.some((x) => term(x) === term(word))) edge(t.id, u.id, `-->|${q(word)}|`, `:${term(word)}`);
  return [...lines, '```'].join('\n');
}

// opts: depth, title, full, fullLinks, history, source ("Packed ..." line), asking, questions (brief text),
// since (changesSince result), data (loadData results), mermaid, date (for the first-line marker).
export function renderPack(byId, ids, opts = {}) {
  const { title, fullLinks = false, history = false, source, asking, questions, since, data = [], mermaid = false } = opts;
  const date = opts.date || new Date().toISOString().slice(0, 10);
  const { order, left, fullSet } = collectPack(byId, ids, opts);
  const included = new Map(order.map((p) => [p.id, p]));
  const shown = new Set([...included.keys(), ...left.map((p) => p.id)]);
  const inFull = order.filter((p) => fullLinks || fullSet.has(p.id));
  const summaries = order.filter((p) => !inFull.includes(p));
  const all = [...byId.values()];
  const out = [`${PACK_MARK}: generated ${date}, do not edit; regenerate with specdoc pack -->`, ''];
  const sizes = [];
  if (title) out.push(`# ${title}`, '');
  if (source) out.push(source, '');
  if (asking) out.push('## Asking', '', packBody(asking, included, { shift: 0, byId }), '');
  if (since) {
    out.push(`## What changed since ${since.ref} (${since.short}, ${since.date})`, '');
    if (since.changes.length) out.push('| Page | Change |', '|---|---|', ...since.changes.map((c) => `| ${cell(c.page.title)} | ${c.change} |`), '');
    else out.push('No page changed.', '');
  }
  for (const p of inFull) {
    const start = out.length;
    out.push(`## ${p.title} (${p.status})`, '');
    const by = [...new Set([p.superseded_by, ...all.filter((q) => q.replaces.includes(p.id)).map((q) => q.id)].filter(Boolean))];
    if (by.length) out.push(`Replaced by ${by.map((id) => refText(id, included, byId)).join('; ')}.`, '');
    const replaces = [...new Set([...all.filter((q) => q.superseded_by === p.id).map((q) => q.id), ...p.replaces])].filter((id) => shown.has(id));
    if (replaces.length) out.push(`Replaces: ${replaces.map((id) => byId.get(id).title).join('; ')}`, '');
    const body = packBody(p.body, included, { history, byId });
    if (body) out.push(body, '');
    sizes.push([p.id, countWords(out.slice(start).join('\n'))]);
  }
  if (summaries.length || left.length) {
    const start = out.length;
    out.push('## Also referenced', '');
    if (summaries.length) {
      out.push('| title | status | summary |', '|---|---|---|');
      for (const p of summaries) out.push(`| ${cell(p.title)} | ${p.status} | ${cell(p.summary)} |`);
      out.push('');
    }
    if (left.length) out.push(`Left out (linked, but ${GONE.join(' or ')}): ${left.map((p) => `${p.title} (${p.status})`).join('; ')}.`, '');
    sizes.push(['(also referenced)', countWords(out.slice(start).join('\n'))]);
  }
  if (data.length) {
    const start = out.length;
    out.push('## Data', '');
    for (const d of data) {
      const fence = '`'.repeat(Math.max(3, ...[...d.text.matchAll(/`+/g)].map((m) => m[0].length + 1)));
      out.push(`### ${d.label}`, '', fence + d.lang, d.text, fence, '');
    }
    sizes.push(['(data)', countWords(out.slice(start).join('\n'))]);
  }
  if (mermaid) out.push('## Map', '', renderMermaid(order, history), '');
  if (questions) out.push('## Questions', '', packBody(questions, included, { shift: 0, byId }), '');
  const text = out.join('\n').replace(/\n+$/, '') + '\n';
  return { text, order, summaries, left, sizes, tokens: Math.round(countWords(text) * 1.35) };
}

const git = (cwd, ...args) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 256 * 1024 * 1024 });
  return !r.error && r.status === 0 ? r.stdout : null;
};

// `Packed <date> from <sha>[+dirty]`, or `Packed <date>` when git is absent or root is not in a repo.
export function sourceLine(root, now = new Date()) {
  const date = now.toISOString().slice(0, 10);
  const head = git(root, 'rev-parse', '--short', 'HEAD');
  if (head === null) return `Packed ${date}`;
  const status = git(root, 'status', '--porcelain', '--', '.');
  return `Packed ${date} from ${head.trim()}${status && status.trim() ? '+dirty' : ''}`;
}

// The commit for a git ref, or the last commit before a YYYY-MM-DD (00:00 UTC); a usage error when there is none.
function resolveRef(cwd, ref) {
  const resolved = /^\d{4}-\d{2}-\d{2}$/.test(ref) ? git(cwd, 'rev-list', '-1', `--before=${ref} 00:00:00 +0000`, 'HEAD')
    : git(cwd, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
  const sha = resolved && resolved.trim();
  if (!sha) throw new UsageError(`--since: no commit found for "${ref}"`);
  return sha;
}

// ---------- stale ----------

// `git diff <ref>` of a file entry as lines (index and ---/+++ lines dropped; file headers kept for a folder). For file#anchor,
// only the hunks overlapping the anchor's current lines, clipped to the lines inside it (git merges nearby changes into one hunk).
function entryDiff(projectRoot, target, ref) {
  const { file, anchor } = splitAnchor(target);
  const raw = git(projectRoot, 'diff', '--no-color', ref, '--', file);
  if (raw === null) return ['(no diff: not in the git repository)'];
  const x = anchor ? extentAt(projectRoot, file, anchor) : null;
  const folder = !anchor && fs.statSync(path.resolve(projectRoot, file)).isDirectory();
  const out = [];
  let hunk = null, n = 0; // n: the new-side line number of the next line
  const flush = () => { if (hunk?.length > 1) out.push(...hunk); hunk = null; };
  for (const line of raw.split('\n')) {
    if (!line || /^(index |--- |\+\+\+ |new file mode|deleted file mode)/.test(line) || (!folder && line.startsWith('diff --git '))) continue;
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(line);
    if (h || line.startsWith('diff --git ')) { flush(); if (h) { n = Number(h[1]); hunk = [line]; } else out.push(line); continue; }
    const at = n;
    if (!'-\\'.includes(line[0])) n++;
    if (hunk && (!x || (at >= x.start && at <= x.end))) hunk.push(line);
  }
  flush();
  return out.length ? out : [`(no change${x ? ' inside the anchor' : ''} since ${ref.slice(0, 8)})`];
}

// Pages with entries changed since stamped: [{ page, verdict, terms, entries: [{ key, target, stamp, verdict, terms, diff? }] }]
// (verdict: likely, unlikely or unknown, see lib/relevance.mjs); with a ref, file entries get diffs.
export function stalePages(pages, byId, projectRoot, ref = null) {
  const out = [];
  let rctx = null;
  for (const page of pages) {
    const entries = staleEntries(page, byId, projectRoot);
    if (!entries.length) continue;
    rctx = rctx || relevanceContext(projectRoot);
    const v = pageVerdict(rctx, page, entries);
    entries.forEach((e, i) => { e.verdict = v.entries[i].verdict; e.terms = v.entries[i].terms; });
    if (ref) for (const e of entries) if (!isPageEntry(e.key, e.target)) e.diff = entryDiff(projectRoot, e.target, ref);
    out.push({ page, verdict: v.verdict, terms: v.terms, entries });
  }
  return out;
}

// Page changes between a git ref (or the last commit before a YYYY-MM-DD, 00:00 UTC) and now.
// Returns { ref, short, date, changes: [{ page, change }] }; pages are matched by file, then by id (moved files).
export function changesSince(root, ref, pages) {
  const prefix = git(root, 'rev-parse', '--show-prefix');
  if (prefix === null) throw new UsageError('--since needs git, and a pages root inside a git repository');
  const sha = resolveRef(root, ref);
  const [short, time] = git(root, 'show', '-s', '--format=%h %ct', sha).trim().split(' ');
  const old = [];
  for (const full of (git(root, 'ls-tree', '-r', '-z', '--name-only', '--full-name', sha, '--', '.') || '').split('\0').filter(Boolean)) {
    const rel = full.slice(prefix.trim().length);
    const parts = rel.split('/');
    if (!rel.endsWith('.md') || parts.some((s) => s.startsWith('.') || s === 'node_modules') || rel === INDEX_FILE || (parts.length > 1 && parts[0] === BRIEFS_DIR)) continue;
    const text = git(root, 'show', `${sha}:${full}`);
    if (text === null || text.startsWith(PACK_MARK)) continue;
    const res = parseHeader(text);
    const f = res.fields || {};
    if (!res.error && f.id) old.push({ id: f.id, title: f.title || f.id, status: f.status || '', summary: f.summary || '', file: rel, body: res.body });
  }
  const used = new Set();
  const take = (o) => (o && !used.has(o) ? (used.add(o), o) : null);
  const pairs = pages.filter((p) => p.id).map((p) => [p, take(old.find((o) => o.file === p.file))]);
  for (const pr of pairs) if (!pr[1]) pr[1] = take(old.find((o) => !used.has(o) && o.id === pr[0].id));
  const changes = [];
  for (const [p, o] of pairs) {
    if (!o) { changes.push({ page: p, change: 'new' }); continue; }
    const what = [];
    if (o.id !== p.id) what.push(`renamed id ${o.id} -> ${p.id}`);
    if (o.status !== p.status) what.push(`status ${o.status} -> ${p.status}`);
    if (o.body !== p.body || o.summary !== p.summary) what.push('edited');
    if (what.length) changes.push({ page: p, change: what.join(', ') });
  }
  for (const o of old) if (!used.has(o)) changes.push({ page: o, change: 'removed' });
  return { ref, short, date: new Date(Number(time) * 1000).toISOString().slice(0, 10), changes };
}

// Internals the v6 modules (lib/) use.
export { walkFiles, slash, git, ACTIVE, GONE, INDEX_ORDER, readText, byIdOrder, indexed, isFileRef, countWords, asList, splitList, loadBrief, CONFIG_FILE, DEFAULT_ROOT, isOutside, anchorIssue, resolveRef, projectRules, toolCommand, stampsOf, INDEX_FILE };

// ---------- CLI ----------

const USAGE = `usage: node specdoc.mjs <command> [--root <pages dir>] [--project <dir>] [options]
  setup                                one command for an existing project: init, the rules in each agent file (CLAUDE.md when
                                       none), the Claude Code hooks, one area page per area; never overwrites, safe to re-run
  check [--json] [--planned] [--verbose] [--sarif [file]] [--baseline-write | --no-baseline]
                                       validate pages and briefs; exit 0 ok/warnings, 1 errors, 2 usage; SARIF 2.1.0 to a file
                                       (default specdoctor.sarif, - for stdout); baseline: known findings do not count
  stamp <id>... | --all [--quiet]      stamp every links:/replaces:/about:/code: entry of those pages with its target's current hash
  stamp --upgrade [<id>...]            rewrite v4 link stamps that are still fresh to the v5 form
  claim <id> <entry>... | unclaim <id> <entry>...   add (stamped) or remove code: entries of a page
  stale [--since <ref|YYYY-MM-DD>] [--diff] [--json]   pages with entries changed since stamped (with git diff hunks)
  index [--stdout | --json]            write INDEX.md in the pages root (or print it, or print JSON)
  list [--status s[,s]] [--type t[,t]] [--json]   one line per page: id  status  title
  coverage [--json]                    files under specdoc.json coverage.src that no page's code: claims; settled, most imported first
  init [--rules <file> [--force]] [--agents claude,agents-md,cursor|all]   create the pages root, specdoc.json, INDEX.md (never overwrites), .gitattributes line; --rules writes the rules block into <file>; --agents writes it where each agent reads it (agents-md = AGENTS.md for Codex, Jules, Amp; cursor = .cursor/rules/specdoctor.mdc)
  which <file>...                      the pages that claim each file (what the hooks bring a Claude Code session when it reads one)
  rules                                print the rules block for CLAUDE.md / AGENTS.md
  pack [<id>...] [--brief <name>] [--type t[,t]] [--since <ref|YYYY-MM-DD>] [--depth N] [--title "..."] [-o <file>]
       [--full <ids>] [--full-links] [--history] [--budget <tokens>] [--data <path[#a.b]>] [--mermaid]
                                       join pages (+ linked pages as a summary table) into one markdown file
v6:
  overview [--json]                    one screen (600 tokens at most): what the project is, the areas that matter now, what is owed, what is planned
  overview <area> [--json]             one area (~500 tokens): purpose, folders, pages, owed and planned there, uses / used by, recent changes
  areas [--json] [--unresolved]        the areas, their files and pages, which area uses which (from imports), and the imports and files not read
  map [-o <file>] [--skin <name>] [--json]   the map: one self-contained HTML file (default .specdoctor/map.html)
  survey [--write] [--json] [--per-area N] [--max N]   draft areas, page skeletons and proved facts for an existing project
  suggest <id> [--write] [--json]      facts the page's text states that the code proves today
  decisions --transcript <file> [--json]   what the human said that reads like a decision, quoted verbatim
  init --hooks                         add the Claude Code hooks to .claude/settings.json (with or without --rules)
  init --mcp [--npx]                   add the MCP server to .mcp.json (Claude Code) and print the Cursor and Codex snippets (--npx: use npx -y specdoctor mcp, no vendored copy)
  mcp                                  MCP server on stdin/stdout (read-only tools: overview, pages_for_file, read_page, list_pages, search_pages, check, areas)
  hook <session-start|post-tool|user-prompt|stop>  (run by Claude Code hooks; reads the hook JSON on stdin)
v7:
  serve [--port N] [--open]            the map live on http://127.0.0.1:4317 (rebuilds on change, shows the trail, takes comments); localhost only
  comment <page-id|area:NAME|file:PATH|project> <text...>   leave a comment; the running session gets it at its next tool call or prompt
  comments [--all] [--json]            open comments (--all adds answered and closed)
  answer <id> <text...> | close <id>   answer a comment (status answered), or close the thread
  usage [--json]                       per page: times delivered to the agent, owed, stamped (and stamps that changed nothing)
  todo [--json]                        the to-do lists (docs/todo/): done/total each, then all that waits on the human, numbered
  prune [--days N] [--json]            suggestions only: pages not delivered or owed in N days (default 42), small pages to merge`;

function parseArgs(argv) {
  const opts = { _: [], full: [], data: [] };
  const valued = { '--root': 'root', '--project': 'project', '--depth': 'depth', '-o': 'out', '--out': 'out', '--title': 'title',
    '--brief': 'brief', '--budget': 'budget', '--status': 'status', '--full': 'full', '--type': 'type', '--since': 'since', '--data': 'data',
    '--rules': 'rules', '--agents': 'agents', '--transcript': 'transcript', '--skin': 'skin', '--per-area': 'perArea', '--max': 'max', '--port': 'port', '--days': 'days' };
  const flags = { '--json': 'json', '--stdout': 'stdout', '--all': 'all', '--full-links': 'fullLinks', '--history': 'history',
    '--mermaid': 'mermaid', '-h': 'help', '--help': 'help', '--quiet': 'quiet', '--upgrade': 'upgrade', '--planned': 'planned',
    '--diff': 'diff', '--force': 'force', '--baseline-write': 'baselineWrite', '--no-baseline': 'noBaseline', '--hooks': 'hooks', '--write': 'write', '--open': 'open', '--mcp': 'mcp', '--npx': 'npx', '--unresolved': 'unresolved', '--verbose': 'verbose' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { opts._.push(...argv.slice(i + 1)); break; } // everything after is text (comment, answer)
    if (a === '--sarif') { opts.sarif = i + 1 < argv.length && (argv[i + 1] === '-' || !argv[i + 1].startsWith('-')) && opts._.length ? argv[++i] : true; continue; } // optional file
    if (a in valued) {
      if (i + 1 >= argv.length) throw new UsageError(`${a} needs a value`);
      const v = argv[++i];
      if (a === '--full' || a === '--data') opts[valued[a]].push(...splitList(v));
      else opts[valued[a]] = v;
    } else if (a in flags) opts[flags[a]] = true;
    else if (a.startsWith('-')) throw new UsageError(`unknown option ${a}`);
    else opts._.push(a);
  }
  return opts;
}

const wholeNumber = (v, name) => {
  if (!/^\d+$/.test(String(v))) throw new UsageError(`${name} must be a whole number, 0 or more`);
  return Number(v);
};

export function main(argv, io = process) {
  const say = (s) => io.stdout.write(s + '\n');
  const note = (s) => io.stderr.write(s + '\n');
  try {
    const opts = parseArgs(argv);
    const [command, ...rest] = opts._;
    if (opts.help) { say(USAGE); return 0; }
    if (![...['check', 'index', 'pack', 'stamp', 'claim', 'unclaim', 'stale', 'list', 'coverage', 'init', 'rules'], ...V6_COMMANDS].includes(command)) throw new UsageError(command ? `unknown command "${command}"` : 'no command given');
    const root = path.resolve(opts.root || 'docs/pages');
    const projectRoot = opts.project ? path.resolve(opts.project) : findProjectRoot(root);
    if (command === 'rules') { say(projectRules(root, projectRoot)); return 0; }
    if (command === 'init') {
      init(root, projectRoot, opts.rules, { force: opts.force, defaultRoot: !opts.root, agents: opts.agents }).forEach(say);
      if (opts.hooks) say(installHooks(root, projectRoot));
      if (opts.mcp) installMcp(root, projectRoot, opts.npx ? { npx: true } : {}).forEach(say);
      return 0;
    }
    if (V6_COMMANDS.includes(command)) {
      const r = runV6(command, rest, opts, { root, projectRoot, io });
      if (!(r instanceof Promise)) return r;
      return r.catch((e) => {
        if (e instanceof UsageError) { note(`specdoc: ${e.message}`); return 2; }
        note(`specdoc: ${e.message}`);
        return 1;
      });
    }
    if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new UsageError(`pages root not found: ${slash(root)}`);

    if (command === 'check') {
      if (opts.baselineWrite) {
        const n = writeBaseline(root, check(root, projectRoot, { planned: opts.planned, baseline: false }));
        say(`baseline written: ${n} findings in ${slash(path.relative(process.cwd(), path.join(root, BASELINE_FILE))) || BASELINE_FILE}`);
        return 0;
      }
      const r = check(root, projectRoot, { planned: opts.planned, verbose: opts.verbose, baseline: !opts.noBaseline });
      if (opts.sarif) {
        const prefix = git(projectRoot, 'rev-parse', '--show-prefix') || '';
        const file = typeof opts.sarif === 'string' ? opts.sarif : 'specdoctor.sarif';
        const text = sarifText(r, { pagesDir: slash(path.relative(projectRoot, root)), codeBase: prefix.replace(/\/+$/, '') });
        if (file === '-') io.stdout.write(text); else { fs.writeFileSync(file, text); note(`sarif written: ${file}`); }
      }
      if (opts.json) say(JSON.stringify({ ok: r.ok, errors: r.errors, warnings: r.warnings, ...(opts.planned || opts.verbose ? { info: r.info } : {}), ...(r.known ? { known: r.known, fixed: r.fixed } : {}) }, null, 2));
      else if (!(opts.sarif === '-')) {
        const label = { error: 'ERROR', warning: 'WARN', info: 'INFO' };
        for (const f of [...r.errors, ...r.warnings, ...r.info]) say(`${label[f.level]} ${f.file}: ${f.message}`);
        for (const f of r.known || []) say(`INFO ${f.file}: known: ${f.message}`);
        for (const k of r.fixed || []) say(`INFO fixed, remove from baseline: ${k} (run: specdoc check --baseline-write)`);
        if (r.staleCount) say(`${r.staleCount} pages changed since stamped (specdoc stale)`);
        say(`${r.pageCount} pages, ${r.errors.length} errors, ${r.warnings.length} warnings${opts.planned || opts.verbose ? `, ${r.info.length} info` : ''}${r.known ? `, ${r.known.length} baselined${r.fixed.length ? `, ${r.fixed.length} fixed` : ''}` : ''}`);
      }
      return r.ok ? 0 : 1;
    }

    const config = loadConfig(root);
    const { pages, byId } = loadPages(root);
    const types = splitList(opts.type);
    if (command === 'stamp') {
      if (opts.all ? rest.length : !rest.length && !opts.upgrade) throw new UsageError('stamp needs page ids or --all (not both)');
      const ids = rest.length ? [...new Set(rest)] : [...byId.keys()];
      for (const id of ids) if (!byId.has(id)) throw new UsageError(`no page with id "${id}"`);
      const { lines, code } = stampPages(byId, ids, projectRoot, { upgrade: opts.upgrade });
      if (!opts.upgrade) stampEvents(projectRoot, ids.map((id) => byId.get(id)));
      (opts.quiet ? lines.slice(-1) : lines).forEach(say);
      return code;
    }

    if (command === 'claim' || command === 'unclaim') {
      const [id, ...entries] = rest;
      if (!id || !entries.length) throw new UsageError(`${command} needs a page id and one or more code entries`);
      if (!byId.has(id)) throw new UsageError(`no page with id "${id}"`);
      const { lines, code } = editClaims(byId.get(id), entries, command === 'claim', byId, projectRoot);
      lines.forEach(say);
      return code;
    }

    if (command === 'stale') {
      let ref = null;
      if (opts.diff || opts.since) {
        if (git(projectRoot, 'rev-parse', '--show-prefix') === null) throw new UsageError('stale --diff needs git, and a project inside a git repository');
        ref = resolveRef(projectRoot, opts.since || 'HEAD');
      }
      const rows = stalePages(pages, byId, projectRoot, ref);
      if (opts.json) { say(JSON.stringify(rows.map(({ page, verdict, terms, entries }) => ({ id: page.id, file: page.file, status: page.status, verdict, terms, entries })), null, 2)); return 0; }
      for (const { page, entries } of rows) {
        say(`${page.file} (${page.status})`);
        for (const e of entries) { say(`  ${e.target}${verdictNote(e) ? ` (${verdictNote(e)})` : ''}`); for (const l of e.diff || []) say(`    ${l}`); }
      }
      say(`${rows.length} pages, ${rows.reduce((n, r) => n + r.entries.length, 0)} entries changed since stamped`);
      return 0;
    }

    if (command === 'index') {
      if (opts.json) { say(JSON.stringify(pageRecords(pages, byId, projectRoot, config, projectModel(root, projectRoot, config, pages)), null, 2)); return 0; }
      const text = renderIndex(pages);
      if (opts.stdout) io.stdout.write(text);
      else {
        fs.writeFileSync(path.join(root, INDEX_FILE), text);
        say(`wrote ${slash(path.join(root, INDEX_FILE))} (${indexed(pages).length} pages)`);
      }
      return 0;
    }

    if (command === 'list') {
      const want = opts.status ? splitList(opts.status) : STATUSES;
      for (const s of want) if (!STATUSES.includes(s)) throw new UsageError(`unknown status "${s}"`);
      const rows = pageRecords(pages, byId, projectRoot, config, projectModel(root, projectRoot, config, pages)).filter((p) => want.includes(p.status) && (!types.length || types.includes(p.type)));
      if (opts.json) { say(JSON.stringify(rows, null, 2)); return 0; }
      const w = (k) => Math.max(0, ...rows.map((p) => p[k].length));
      for (const p of rows) say(`${p.id.padEnd(w('id'))}  ${p.status.padEnd(w('status'))}  ${p.title}`);
      return 0;
    }

    if (command === 'coverage') {
      if (!config.coverage) throw new UsageError(`coverage needs "coverage": { "src": [...] } in ${CONFIG_FILE}`);
      const r = coverage(pages, projectRoot, config.coverage);
      r.ranked = rankFiles(projectModel(root, projectRoot, config, pages), codeFiles(r.unclaimed));
      if (opts.json) say(JSON.stringify(r, null, 2));
      else coverageText(r).forEach(say);
      return 0;
    }

    // pack: command-line ids, depth, title, --full and --data override the brief's
    let brief = { fields: {} };
    if (opts.brief) {
      const abs = path.join(root, BRIEFS_DIR, opts.brief.replace(/\.md$/, '') + '.md');
      if (!fs.existsSync(abs)) throw new UsageError(`brief not found: ${slash(abs)}`);
      brief = loadBrief(root, abs);
      const bad = briefFindings(brief, byId).find((f) => f.level === 'error');
      if (bad) throw new UsageError(`${bad.file}: ${bad.message}`);
    }
    const bf = brief.fields;
    const typed = [...byId.values()].filter((p) => types.includes(p.type) && !GONE.includes(p.status)).sort(byIdOrder).map((p) => p.id);
    let ids = [...(rest.length ? rest : asList(bf.ids)), ...typed];
    const since = opts.since ? changesSince(root, opts.since, pages) : null;
    if (since && !rest.length && !opts.brief && !types.length) ids = since.changes.filter((c) => c.change !== 'removed' && byId.has(c.page.id)).map((c) => c.page.id);
    if (!ids.length && !since) throw new UsageError('pack needs at least one page id (or --brief, --type or --since)');
    const depth = wholeNumber(opts.depth ?? bf.depth ?? 1, '--depth');
    const budget = opts.budget === undefined ? null : wholeNumber(opts.budget, '--budget');
    const data = (opts.data.length ? opts.data : asList(bf.data)).map((d) => loadData(d, projectRoot));
    const now = new Date();
    const { text, order, left, sizes, tokens } = renderPack(byId, ids, {
      depth, title: opts.title ?? bf.title, full: opts.full.length ? opts.full : asList(bf.full),
      fullLinks: opts.fullLinks, history: opts.history, source: sourceLine(root, now), date: now.toISOString().slice(0, 10),
      asking: brief.asking, questions: brief.questions, since, data, mermaid: opts.mermaid,
    });
    note(`size: ~${tokens} tokens; words per page: ${sizes.map(([id, n]) => `${id} ${n}`).join(', ')}`);
    if (left.length) note(`left out: ${left.map((p) => `${p.id} (${p.status})`).join(', ')}`);
    if (budget !== null && tokens > budget) { note(`over budget: ~${tokens} tokens > ${budget}; nothing written`); return 1; }
    if (opts.out) {
      fs.writeFileSync(path.resolve(opts.out), text);
      note(`wrote ${slash(path.resolve(opts.out))}: ${order.map((p) => p.id).join(', ')}`);
    } else io.stdout.write(text);
    return 0;
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    note(`specdoc: ${e.message}${e.quiet ? '' : `\n${USAGE}`}`); // quiet: the message already says what to type
    return 2;
  }
}

// Run as a command only when executed directly (case-insensitive on Windows, where drive/folder case can differ).
const realpath = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } }; // a bin symlink (npx) points at the real file
const norm = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
if (process.argv[1] && norm(fileURLToPath(import.meta.url)) === norm(realpath(process.argv[1]))) {
  // `specdoc overview | head`: the reader closing the pipe is not an error; stop quietly
  for (const s of [process.stdout, process.stderr]) s.on('error', (e) => { if (e.code === 'EPIPE') process.exit(0); throw e; });
  const code = main(process.argv.slice(2));
  if (code instanceof Promise) code.then((c) => { process.exitCode = c; });
  else process.exitCode = code;
}

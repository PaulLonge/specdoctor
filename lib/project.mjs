// specdoctor v6, the data model: the project's files, its areas, which pages claim each file, and the import graph.
// Node built-ins only. With "parsers": "auto" the project's own TypeScript and Python's `ast` are used when present.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { walkFiles, slash, git, splitAnchor, GONE } from '../specdoc.mjs';
import { langIndex, langImports, langSymbols, literal, isLang } from './langs.mjs';

// Files the map counts as code. The import graph reads JS/TS, Python, HTML and CSS (here) and Rust, Java, Scala, Kotlin, Go and
// C/C++ (lib/langs.mjs); the rest (Ruby, PHP, C#, Swift, Lua, GDScript, shell, SQL...) are listed, not parsed.
export const CODE_EXT = /\.(m?[jt]sx?|c[jt]s|mts|py|go|rs|java|kts?|scala|sc|rb|php|cs|swift|c|h|cc|cpp|cxx|hpp|hh|hxx|cu|cuh|vue|svelte|astro|lua|gd|sh|html?|css|scss|sql)$/i;
const JS_EXT = /\.(m?[jt]sx?|c[jt]s|mts|vue|svelte|astro)$/i;
const SKIP_DIRS = new Set(['node_modules', 'dist', 'out', 'coverage', '__pycache__', 'vendor', 'target', 'venv', 'env', 'site-packages']);
// Folders that hold areas rather than being one: their subfolders become the areas.
const CONTAINERS = new Set(['src', 'lib', 'packages', 'apps', 'app', 'modules', 'services', 'libs', 'crates']);

const isSkipped = (rel) => rel.split('/').some((part, i, all) => i < all.length - 1 && (part.startsWith('.') || SKIP_DIRS.has(part)));

// Every file of the project (project-relative, sorted): git's list (tracked + untracked, ignores respected) when the project is
// in a git repository, else a walk (dot-folders and node_modules skipped). Generated/vendored folders are left out.
export function projectFiles(projectRoot) {
  const out = git(projectRoot, 'ls-files', '-z', '--cached', '--others', '--exclude-standard');
  let files = out === null ? null : out.split('\0').filter(Boolean);
  if (files && !files.length && !fs.existsSync(path.join(projectRoot, '.git', 'HEAD'))) files = null;
  // tracked files deleted from the working tree: one git call, not a check of every file
  const gone = files ? new Set((git(projectRoot, 'ls-files', '-z', '--deleted') || '').split('\0').filter(Boolean)) : new Set();
  if (!files) files = walkFiles(projectRoot).map((f) => slash(path.relative(projectRoot, f)));
  return [...new Set(files)].filter((f) => !isSkipped(f) && !gone.has(f)).sort();
}
export const codeFiles = (files) => files.filter((f) => CODE_EXT.test(f));

// Files of a type the map does not read (.strato, .bot, .df, .proto...): any file with an extension that is not documentation,
// data, configuration or media. They give a folder an area and count in its size; they are not parsed and need no page.
const NON_SOURCE = /\.(md|markdown|mdx|txt|rst|adoc|json5?|jsonc|lock|ya?ml|toml|ini|cfg|conf|env|csv|tsv|xml|plist|png|jpe?g|gif|svg|ico|icns|webp|bmp|avif|pdf|woff2?|ttf|otf|eot|mp[34]|wav|ogg|webm|mov|zip|gz|tgz|tar|map|log|snap|ipynb|patch|diff|lcov|bak|tmp|orig|gitignore|gitattributes|npmrc|editorconfig)$/i;
export const sourceFiles = (files) => files.filter((f) => CODE_EXT.test(f) || (/\.[A-Za-z]\w{0,9}$/.test(path.posix.basename(f)) && !path.posix.basename(f).startsWith('.') && !NON_SOURCE.test(f)));

// Files that never need a page: tests, and a vendored copy of this tool (a folder holding specdoc.mjs and lib/project.mjs,
// unless that folder is the project root: then the project is the tool). Returns a predicate over project-relative files.
const TEST_DIR = /(^|\/)(tests?|__tests?__|specs?|e2e|__mocks__|testdata|fixtures)\//;
const TEST_FILE = /(^|[._-])(test|tests|spec)\.[^/.]+$|(^|\/)test_[^/]*\.py$|(^|\/)conftest\.py$|[A-Za-z]Tests?\.(java|kt|scala)$/;
export const isTestFile = (f) => TEST_DIR.test(f) || TEST_FILE.test(f);
export function exemptFilter(files) {
  const set = new Set(files);
  const tools = files.filter((f) => f.endsWith('/specdoc.mjs') && set.has(f.replace(/specdoc\.mjs$/, 'lib/project.mjs'))).map((f) => f.replace(/specdoc\.mjs$/, ''));
  return (f) => isTestFile(f) || tools.some((d) => f.startsWith(d));
}

// ---------- areas ----------

// Areas from folders: each top-level folder holding code (or files of a type the map cannot read) is an area; a container folder (src, lib, packages, apps...) with
// subfolders gives one area per subfolder (its loose files are an area named after it). Code at the root is the area "root".
export function deriveAreas(files, skip = []) {
  const exempt = exemptFilter(files);
  const code = sourceFiles(files).filter((f) => !exempt(f) && !skip.some((s) => f === s || f.startsWith(s.replace(/\/?$/, '/'))));
  const byTop = new Map();
  for (const f of code) {
    const parts = f.split('/');
    const top = parts.length > 1 ? parts[0] : '';
    byTop.set(top, [...(byTop.get(top) || []), parts]);
  }
  const areas = [];
  for (const [top, list] of byTop) {
    if (!top) { areas.push({ name: 'root', folders: [''], derived: true }); continue; }
    const subs = new Set(list.filter((p) => p.length > 2).map((p) => p[1]));
    if (CONTAINERS.has(top.toLowerCase()) && subs.size > 1) {
      for (const s of subs) areas.push({ name: s, folders: [`${top}/${s}`], derived: true });
      if (list.some((p) => p.length === 2)) areas.push({ name: top, folders: [top], derived: true });
    } else areas.push({ name: top, folders: [top], derived: true });
  }
  // two areas with one name (src/ui and packages/ui): qualify both
  const seen = new Map();
  for (const a of areas) seen.set(a.name, (seen.get(a.name) || 0) + 1);
  for (const a of areas) if (seen.get(a.name) > 1) a.name = a.folders[0].replace(/\//g, '-') || 'root';
  return areas.sort((a, b) => a.name.localeCompare(b.name));
}

// The project's areas: those named in specdoc.json `areas` (name -> folder, [folders] or { folders, purpose, title }), else
// derived from folders. Configured areas win; files in no configured area fall to derived areas only when `areas` is absent.
export function loadAreas(config, files) {
  if (!config.areas) return deriveAreas(files, config.mapIgnore || []);
  return Object.entries(config.areas).map(([name, v]) => {
    const o = typeof v === 'string' ? { folders: [v] } : Array.isArray(v) ? { folders: v } : v;
    return { name, folders: (o.folders || []).map((f) => f.replace(/^\.\/?/, '').replace(/\/$/, '')), purpose: o.purpose || '', title: o.title || '', derived: false };
  });
}

// How an area's folder entry reads: `dir/`, a file as it is (an area may name single files), or `root` for the root.
export const placeLabel = (f, files, root = '(root)') => (!f ? root : files.includes(f) ? f : `${f}/`);

// The area a file belongs to (longest folder prefix), or null.
export function areaOf(file, areas) {
  let best = null, len = -1;
  for (const a of areas) {
    for (const f of a.folders) {
      if ((f === '' && !file.includes('/') && f.length > len) || (f && (file === f || file.startsWith(f + '/')) && f.length > len)) { best = a; len = f.length; }
    }
  }
  return best;
}

// ---------- claims: which pages describe a file ----------

// [{ page, at, anchor }] for every code: entry of every page, at the project-relative path (folder without trailing /).
export function claimList(pages, projectRoot) {
  return pages.flatMap((p) => p.code.map((c) => {
    const { file, anchor } = splitAnchor(c);
    return { page: p, at: slash(path.relative(projectRoot, path.resolve(projectRoot, file))).replace(/\/$/, ''), anchor };
  }));
}
export const claimCovers = (c, f) => c.at === '' || f === c.at || f.startsWith(c.at + '/');

// The pages claiming a project-relative file: [{ page, anchor, whole }], non-retired first.
export function claimsOf(file, claims) {
  const by = claims.filter((c) => claimCovers(c, file));
  const out = [];
  for (const c of by) {
    const have = out.find((o) => o.page === c.page);
    if (have) { if (c.anchor) have.anchors.push(c.anchor); else have.whole = true; continue; }
    out.push({ page: c.page, anchors: c.anchor ? [c.anchor] : [], whole: !c.anchor || c.at !== file });
  }
  return out.sort((a, b) => GONE.includes(a.page.status) - GONE.includes(b.page.status));
}

// ---------- imports ----------

const readSafe = (abs) => { try { const b = fs.readFileSync(abs); return b.length > 2 << 20 || b.subarray(0, 8000).includes(0) ? null : b.toString('utf8').replace(/\r\n/g, '\n'); } catch { return null; } };
const lineOf = (text, i) => text.slice(0, i).split('\n').length;
const stripJsonComments = (s) => s.replace(/("(?:[^"\\]|\\.)*")|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m, str) => str || '').replace(/,(\s*[}\]])/g, '$1');

// Regex imports of a JS/TS (or HTML/CSS) text: [{ spec, line, dynamic }].
export function jsImports(text, file = 'x.ts') {
  const out = [];
  const add = (spec, i, dynamic = false) => out.push({ spec, line: lineOf(text, i), dynamic });
  const at = (m) => m.index + (m[0].length - m[0].replace(/^[;\s}]+/, '').length);
  if (/\.html?$/i.test(file)) {
    for (const m of text.matchAll(/<(?:script|img|iframe)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']|<link\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)) add(m[1] || m[2], m.index);
  }
  if (/\.s?css$/i.test(file)) {
    for (const m of text.matchAll(/@import\s+(?:url\()?\s*["']?([^"')\s;]+)/g)) add(m[1], m.index);
    return out.filter((o) => !/^(https?:)?\/\//.test(o.spec) && !o.spec.startsWith('data:'));
  }
  const code = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:\\])\/\/[^\n]*/g, (m, pre) => pre + ' '.repeat(m.length - pre.length));
  for (const m of code.matchAll(/(?:^|[;\s}])(?:import|export)\s+(?:type\s+)?(?:[\w*${}\s,]+?\s+from\s+)?["']([^"'\n]+)["']/g)) add(m[1], at(m));
  for (const m of code.matchAll(/\b(require|import)\s*\(\s*["']([^"'\n]+)["']\s*\)/g)) add(m[2], m.index, m[1] === 'import');
  return out.filter((o) => !/^(https?:)?\/\//.test(o.spec) && !o.spec.startsWith('data:'))
    .sort((a, b) => a.line - b.line);
}

// Dynamic imports the graph cannot follow: `import(x)` / `require(x)` whose argument is not a plain string. [{ line }].
export function jsDynamicImports(text) {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:\\])\/\/[^\n]*/g, (m, pre) => pre + ' '.repeat(m.length - pre.length));
  const out = [];
  for (const m of code.matchAll(/(?<![\w$.])(?<!\bfunction\s+)(?:require|import)\s*\(\s*(?!["'][^"'\n]*["']\s*[,)])[^\s)]/g)) out.push({ line: lineOf(text, m.index) });
  return out;
}

// Regex imports of a Python text: [{ module, names, level, line }] (`import a.b` -> module a.b; `from ..x import y` -> level 2).
export function pyImports(text) {
  const out = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].replace(/#.*$/, '');
    let m = /^\s*from\s+(\.*)([\w.]*)\s+import\s+(.+)$/.exec(l);
    if (m) {
      let names = m[3].trim();
      if (names.startsWith('(') && !names.includes(')')) { let j = i; while (++j < lines.length && !lines[j].includes(')')) names += ' ' + lines[j]; names += ' ' + (lines[j] || ''); }
      out.push({ module: m[2], level: m[1].length, names: names.replace(/[()\\]/g, ' ').split(',').map((s) => s.trim().split(/\s+as\s+/)[0]).filter((s) => s && s !== '*'), line: i + 1 });
      continue;
    }
    m = /^\s*import\s+(.+)$/.exec(l);
    if (m) for (const part of m[1].split(',')) { const mod = part.trim().split(/\s+as\s+/)[0]; if (/^[\w.]+$/.test(mod)) out.push({ module: mod, level: 0, names: [], line: i + 1 }); }
  }
  return out;
}

// The project's own TypeScript (parsers "auto"), or null.
function projectTypescript(projectRoot) {
  try { return createRequire(path.join(projectRoot, 'package.json'))('typescript'); } catch { return null; }
}

// Python's ast over many files at once (parsers "auto"): Map rel -> { imports, symbols } or null when Python is absent.
const PY_SCRIPT = `
import ast, json, sys
out = {}
for rel, path in json.load(sys.stdin):
    try:
        src = open(path, encoding='utf-8', errors='replace').read()
        tree = ast.parse(src)
    except Exception:
        continue
    imps, syms = [], []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for a in node.names: imps.append({'module': a.name, 'level': 0, 'names': [], 'line': node.lineno})
        elif isinstance(node, ast.ImportFrom):
            imps.append({'module': node.module or '', 'level': node.level, 'names': [a.name for a in node.names if a.name != '*'], 'line': node.lineno})
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            syms.append({'name': node.name, 'kind': 'class' if isinstance(node, ast.ClassDef) else 'function', 'line': node.lineno})
        elif isinstance(node, (ast.Assign, ast.AnnAssign)):
            targets = node.targets if isinstance(node, ast.Assign) else [node.target]
            for t in targets:
                if isinstance(t, ast.Name):
                    v = node.value
                    lit = None
                    if isinstance(v, ast.Constant) and isinstance(v.value, (int, float, str, bool)) and not (isinstance(v.value, str) and len(v.value) > 60):
                        lit = ast.get_source_segment(src, v)
                    syms.append({'name': t.id, 'kind': 'const', 'line': node.lineno, 'value': lit})
    out[rel] = {'imports': imps, 'symbols': syms}
print(json.dumps(out))
`;
function pythonAst(projectRoot, rels) {
  if (!rels.length) return new Map();
  for (const exe of ['python3', 'python', 'py']) {
    const r = spawnSync(exe, ['-c', PY_SCRIPT], { input: JSON.stringify(rels.map((f) => [f, path.join(projectRoot, f)])), encoding: 'utf8', windowsHide: true, maxBuffer: 256 << 20 });
    if (!r.error && r.status === 0 && r.stdout.trim().startsWith('{')) {
      try { return new Map(Object.entries(JSON.parse(r.stdout))); } catch { /* try the next one */ }
    }
  }
  return null;
}

// Alias prefixes: specdoc.json `aliases` ({ "@show": "packages/show/src" }), tsconfig/jsconfig `paths`, and workspace package names.
function aliasMap(projectRoot, files, config) {
  const map = [];
  for (const [k, v] of Object.entries(config.aliases || {})) map.push([k.replace(/\/\*$/, ''), v.replace(/\/\*$/, '').replace(/\/$/, '')]);
  for (const f of files.filter((x) => /(^|\/)[tj]sconfig(\.[\w-]+)?\.json$/.test(x))) {
    let data;
    try { data = JSON.parse(stripJsonComments(fs.readFileSync(path.join(projectRoot, f), 'utf8'))); } catch { continue; }
    const co = data?.compilerOptions || {};
    const base = path.posix.join(path.posix.dirname(f), co.baseUrl || '.');
    for (const [k, v] of Object.entries(co.paths || {})) {
      const target = Array.isArray(v) ? v[0] : v;
      if (typeof target === 'string') map.push([k.replace(/\/?\*$/, ''), path.posix.normalize(path.posix.join(base, target.replace(/\/?\*$/, ''))).replace(/\/$/, '')]);
    }
  }
  for (const f of files.filter((x) => x.endsWith('/package.json'))) {
    try { const name = JSON.parse(fs.readFileSync(path.join(projectRoot, f), 'utf8')).name; if (name) map.push([name, path.posix.dirname(f)]); } catch { /* skip */ }
  }
  return map.sort((a, b) => b[0].length - a[0].length);
}

const JS_TRY = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.vue', '.svelte', '.json', '.css', '/index.ts', '/index.tsx', '/index.js', '/index.jsx', '/index.mjs'];
// TypeScript looks for a declaration file before a .js one: `../fastify` from a .ts or .d.ts file is fastify.d.ts, not fastify.js.
const TS_TRY = ['', '.ts', '.tsx', '.d.ts', '.d.mts', '.d.cts', ...JS_TRY.slice(3, 13), '/index.ts', '/index.tsx', '/index.d.ts', ...JS_TRY.slice(15)];

// Resolves a JS/TS specifier to a project file (or folder, for a package with no entry found); null when external.
function resolveJs(spec, from, fileSet, aliases, dirs) {
  let base = null;
  const clean = spec.split(/[?#]/)[0];
  if (clean.startsWith('.')) base = path.posix.normalize(path.posix.join(path.posix.dirname(from), clean));
  else if (clean.startsWith('/')) base = clean.slice(1);
  else {
    for (const [k, v] of aliases) {
      if (clean === k || clean.startsWith(k + '/')) { base = path.posix.normalize(v + clean.slice(k.length)); break; }
    }
  }
  if (base === null || base.startsWith('..')) return null;
  base = base.replace(/^\.\//, '');
  const tries = [...(/\.(m?c?ts|tsx)$/.test(from) ? TS_TRY : JS_TRY).map((e) => base + e), base.replace(/\.js$/, '.ts'), base.replace(/\.js$/, '.tsx'), base.replace(/\.mjs$/, '.mts'), base.replace(/\.jsx$/, '.tsx')];
  for (const t of tries) if (fileSet.has(t)) return t;
  for (const sub of ['src/index.ts', 'src/index.tsx', 'src/index.js', 'index.ts', 'index.js']) if (fileSet.has(`${base}/${sub}`)) return `${base}/${sub}`;
  if (dirs.has(base)) return base + '/';
  return null;
}

// A JS/TS/HTML/CSS specifier that resolved nowhere: 'unresolved' when it looks like it should be a project file (a relative path
// inside the project, an alias or tsconfig path that misses, `@/x`, `#x`), else 'external' (a package, `node:`, a URL, a path out
// of the project, a site-absolute or bare path in HTML/CSS).
function jsMiss(spec, from, aliases) {
  const clean = spec.split(/[?#]/)[0];
  const web = /\.(html?|s?css)$/i.test(from);
  if (!web && spec.startsWith('#')) return 'unresolved'; // package.json "imports" (#internal/x) are not read
  if (!clean || /^[a-z][a-z0-9+.-]*:/i.test(clean)) return 'external';
  if (clean.startsWith('.')) return path.posix.normalize(path.posix.join(path.posix.dirname(from), clean)).startsWith('..') ? 'external' : 'unresolved';
  if (clean.startsWith('/')) return web ? 'external' : 'unresolved';
  if (web) return 'external';
  if (/^[@~]\//.test(clean)) return 'unresolved';
  return aliases.some(([k]) => clean === k || clean.startsWith(k + '/')) ? 'unresolved' : 'external';
}

// Top-level names of Python's standard library (3.14): an import of one is never a project file found by name alone.
const PY_STDLIB = new Set(`abc annotationlib antigravity argparse array ast asyncio atexit base64 bdb binascii bisect builtins bz2 cProfile calendar cmath cmd code codecs codeop collections colorsys compileall compression concurrent configparser contextlib contextvars copy copyreg csv ctypes curses dataclasses datetime dbm decimal difflib dis doctest email encodings ensurepip enum errno faulthandler fcntl filecmp fileinput fnmatch fractions ftplib functools gc genericpath getopt getpass gettext glob graphlib grp gzip hashlib heapq hmac html http idlelib imaplib importlib inspect io ipaddress itertools json keyword linecache locale logging lzma mailbox marshal math mimetypes mmap modulefinder msvcrt multiprocessing netrc nt ntpath nturl2path numbers opcode operator optparse os pathlib pdb pickle pickletools pkgutil platform plistlib poplib posix posixpath pprint profile pstats pty pwd py_compile pyclbr pydoc pydoc_data pyexpat queue quopri random re readline reprlib resource rlcompleter runpy sched secrets select selectors shelve shlex shutil signal site smtplib socket socketserver sqlite3 sre_compile sre_constants sre_parse ssl stat statistics string stringprep struct subprocess symtable sys sysconfig syslog tabnanny tarfile tempfile termios textwrap this threading time timeit tkinter token tokenize tomllib trace traceback tracemalloc tty turtle turtledemo types typing unicodedata unittest urllib uuid venv warnings wave weakref webbrowser winreg winsound wsgiref xml xmlrpc zipapp zipfile zipimport zlib zoneinfo`.split(' '));

// A Python import that resolved nowhere: 'unresolved' for a relative import, or an absolute one whose top name is a module or
// package of the project (beside the importing file or in a parent folder); 'external' for the standard library and installed
// packages. `from . import name` beside an __init__.py is 'resolved' (the name is most likely defined there).
function pyMiss(imp, from, fileSet, pyDirs) {
  const dir = path.posix.dirname(from);
  if (imp.level > 0) {
    let b = dir;
    for (let i = 1; i < imp.level; i++) b = path.posix.dirname(b);
    return !imp.module && fileSet.has(path.posix.join(b, '__init__.py')) ? 'resolved' : 'unresolved';
  }
  const top = imp.module.split('.')[0];
  if (!top || top.startsWith('_') || PY_STDLIB.has(top)) return 'external';
  for (let b = dir; ; b = path.posix.dirname(b)) {
    const base = b === '.' ? '' : b + '/';
    if (pyDirs.has(base + top) || fileSet.has(`${base}${top}.py`)) return 'unresolved';
    if (b === '.' || !b) break;
  }
  return 'external';
}

// Resolves a Python import to project files: [file]. Searches the importing file's folder, its parents' roots, the project root.
function resolvePy(imp, from, fileSet, pyIndex = new Map(), sysPath = false) {
  const dir = path.posix.dirname(from);
  const out = [];
  const tryMod = (baseDir, mod) => {
    const p = path.posix.normalize(path.posix.join(baseDir, mod.replace(/\./g, '/')));
    if (p.startsWith('..')) return null;
    const clean = p === '.' ? '' : p.replace(/^\.\//, '');
    for (const t of [`${clean}.py`, `${clean}/__init__.py`]) if (fileSet.has(t.replace(/^\//, ''))) return t.replace(/^\//, '');
    return null;
  };
  let bases;
  if (imp.level > 0) { let b = dir; for (let i = 1; i < imp.level; i++) b = path.posix.dirname(b); bases = [b]; }
  else { bases = [dir]; let b = dir; while (b !== '.' && b) { b = path.posix.dirname(b); bases.push(b); } }
  for (const b of bases) {
    const base = b === '.' ? '' : b;
    if (imp.module) {
      const hit = tryMod(base || '.', imp.module);
      if (hit) {
        out.push(hit);
        if (hit.endsWith('__init__.py')) for (const n of imp.names) { const sub = tryMod(base || '.', `${imp.module}.${n}`); if (sub) out.push(sub); }
        break;
      }
    } else {
      for (const n of imp.names) { const sub = tryMod(base || '.', n); if (sub) out.push(sub); }
      if (out.length) break;
    }
  }
  // a script folder put on sys.path (sys.path.insert(0, ".../engine")): a module whose file name is unique in the project. Never a
  // standard-library name (`import types` is not grox/core/schedules/types.py), and only in the importing file's own top folder
  // unless that file touches sys.path itself.
  if (!out.length && imp.level === 0 && imp.module) {
    const top = imp.module.split('.')[0];
    const only = PY_STDLIB.has(top) ? null : pyIndex.get(top);
    if (only && only.length === 1 && only[0] !== from && (sysPath || only[0].split('/')[0] === from.split('/')[0])) out.push(only[0]);
  }
  return out;
}

// Regex symbols of a file: top-level declarations and constants with literal values: [{ name, kind, line, value?, exported }].
export function regexSymbols(text, file) {
  const other = langSymbols(text, file);
  if (other) return other;
  const out = [];
  const lines = text.split('\n');
  const py = /\.py$/i.test(file);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let m;
    if (py) {
      if ((m = /^(?:async\s+)?def\s+(\w+)/.exec(l))) out.push({ name: m[1], kind: 'function', line: i + 1, exported: !m[1].startsWith('_') });
      else if ((m = /^class\s+(\w+)/.exec(l))) out.push({ name: m[1], kind: 'class', line: i + 1, exported: !m[1].startsWith('_') });
      else if ((m = /^([A-Za-z_]\w*)\s*(?::\s*[\w[\], .]+)?=\s*([^=].*)$/.exec(l))) out.push({ name: m[1], kind: 'const', line: i + 1, value: literal(m[2].replace(/\s+#.*$/, '').trim()), exported: !m[1].startsWith('_') });
      continue;
    }
    if ((m = /^(export\s+)?(?:default\s+)?(?:async\s+)?function\*?\s+([\w$]+)/.exec(l))) out.push({ name: m[2], kind: 'function', line: i + 1, exported: !!m[1] });
    else if ((m = /^(export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([\w$]+)/.exec(l))) out.push({ name: m[2], kind: 'class', line: i + 1, exported: !!m[1] });
    else if ((m = /^(export\s+)?(?:declare\s+)?(?:type|interface|enum)\s+([\w$]+)/.exec(l))) out.push({ name: m[2], kind: 'type', line: i + 1, exported: !!m[1] });
    else if ((m = /^(export\s+)?(?:const|let|var)\s+([\w$]+)\s*(?::[^=]+)?=\s*(.*)$/.exec(l))) {
      const fn = /^(async\s+)?(\([^)]*\)|[\w$]+)\s*=>|^(async\s+)?function\b/.test(m[3]);
      out.push({ name: m[2], kind: fn ? 'function' : 'const', line: i + 1, value: fn ? null : literal(m[3].replace(/\s*;\s*(\/\/.*)?$/, '').replace(/\s+\/\/.*$/, '').trim()), exported: !!m[1] });
    }
  }
  return out;
}

// The import graph of the project's code: { edges: Map file -> [{ spec, to, line, dynamic }], symbols: Map file -> [...],
// unread: [file], dynamic: Map file -> [{ line }], parser: 'regex' | 'auto: typescript, python ast' }. `to` is a project file, a
// folder ending in '/' (a Go package, a JVM package), or null; `kind` says what null means: 'resolved' | 'external' (a package,
// stdlib, crate not in the project) | 'unresolved' (looks like it should be in the project, resolves nowhere). Rust, JVM, Go and C/C++ are always read with regexes against one index (lib/langs.mjs).
export function importGraph(projectRoot, files, config = {}) {
  const fileSet = new Set(files);
  const dirs = new Set();
  for (const f of files) { let d = path.posix.dirname(f); while (d !== '.' && !dirs.has(d)) { dirs.add(d); d = path.posix.dirname(d); } }
  const aliases = aliasMap(projectRoot, files, config);
  const code = codeFiles(files);
  const auto = config.parsers === 'auto';
  const ts = auto ? projectTypescript(projectRoot) : null;
  const pyFiles = code.filter((f) => f.endsWith('.py'));
  const pyIndex = new Map();
  for (const f of pyFiles) { const b = path.posix.basename(f, '.py'); if (b !== '__init__') pyIndex.set(b, [...(pyIndex.get(b) || []), f]); }
  const py = auto ? pythonAst(projectRoot, pyFiles) : null;
  const pyDirs = new Set(); // folders holding Python code (what a project-package import can name)
  for (const f of pyFiles) { let d = path.posix.dirname(f); while (d !== '.' && !pyDirs.has(d)) { pyDirs.add(d); d = path.posix.dirname(d); } }
  const used = [ts && 'typescript', py && 'python ast'].filter(Boolean);
  const edges = new Map();
  const symbols = new Map();
  const texts = new Map();
  const unread = []; // code files that could not be read (over 2 MB, or binary)
  const dynamic = new Map(); // file -> [{ line }]: import(x) / require(x) the graph cannot follow
  for (const f of files) if (isLang(f) || /(^|\/)(Cargo\.toml|go\.mod)$/.test(f)) texts.set(f, readSafe(path.join(projectRoot, f)));
  const idx = langIndex(files, texts);
  const cache = parseCache(projectRoot, ts ? 'ts' : 'regex');
  for (const f of code) {
    // JS/TS, HTML, CSS and (without Python's ast) Python are parsed once per change of the file; the languages of
    // lib/langs.mjs read against one index of every file's text, so they are always read
    const c = isLang(f) || (f.endsWith('.py') && py) ? null : cache.get(f);
    const hit = c?.hit;
    if (hit?.unread) { unread.push(f); continue; }
    const text = hit ? null : texts.has(f) ? texts.get(f) : readSafe(path.join(projectRoot, f));
    if (!hit && text === null) { unread.push(f); if (c) cache.set(f, c.key, { unread: true }); continue; }
    let list = [];
    if (isLang(f)) {
      list = langImports(f, text, idx);
      symbols.set(f, langSymbols(text, f));
    } else if (f.endsWith('.py')) {
      const info = py?.get(f);
      const p = hit || { imps: info ? info.imports : pyImports(text), sysPath: /\bsys\.path\b/.test(text),
        sym: info ? info.symbols.map((s) => ({ ...s, exported: !s.name.startsWith('_') })) : regexSymbols(text, f) };
      if (c && !hit) cache.set(f, c.key, p);
      for (const imp of p.imps) {
        const spec = '.'.repeat(imp.level) + imp.module + (imp.module ? '' : imp.names.join(','));
        const targets = resolvePy(imp, f, fileSet, pyIndex, p.sysPath);
        if (!targets.length) list.push({ spec, to: null, line: imp.line, dynamic: false, kind: pyMiss(imp, f, fileSet, pyDirs) });
        for (const t of targets) list.push({ spec, to: t, line: imp.line, dynamic: false });
      }
      symbols.set(f, p.sym);
    } else if (JS_EXT.test(f) || /\.(html?|s?css)$/i.test(f)) {
      let p = hit;
      if (!p) {
        let imps;
        if (ts && JS_EXT.test(f) && !/\.(vue|svelte|astro)$/.test(f)) {
          const info = ts.preProcessFile(text, true, true);
          imps = info.importedFiles.map((x) => ({ spec: x.fileName, line: lineOf(text, x.pos), dynamic: false }));
        } else imps = jsImports(text, f);
        p = JS_EXT.test(f) ? { imps, sym: regexSymbols(text, f), dyn: jsDynamicImports(text) } : { imps };
        if (c) cache.set(f, c.key, p);
      }
      for (const imp of p.imps) {
        const to = resolveJs(imp.spec, f, fileSet, aliases, dirs);
        list.push({ ...imp, to, ...(to ? {} : { kind: jsMiss(imp.spec, f, aliases) }) });
      }
      if (p.sym) symbols.set(f, p.sym);
      if (p.dyn?.length) dynamic.set(f, p.dyn);
    } else if (c && !hit) cache.set(f, c.key, {}); // code the graph does not parse (Ruby, PHP, shell...): nothing to keep but the key
    const seen = new Set();
    list = list.filter((e) => { const k = `${e.spec}\0${e.to}`; if (seen.has(k)) return false; seen.add(k); return true; });
    for (const e of list) e.kind = e.to ? 'resolved' : e.kind || 'external';
    edges.set(f, list);
  }
  cache.save();
  return { edges, symbols, unread, dynamic, parser: used.length ? `auto: ${used.join(', ')}` : 'regex' };
}

// What each code file's text says (its imports before resolution, its symbols, its dynamic imports), kept between runs in
// .specdoctor/parse-cache.json keyed by size and mtime, so a run reads only the files that changed. Which project file an import
// names depends on the whole file list, so resolution is always worked out afresh. Written only where .specdoctor/ already
// exists (the hooks make it), so a one-off run leaves nothing behind; a file that went away drops out at the next save.
const PARSE_CACHE_VERSION = 1;
export const parseCacheFile = (projectRoot) => path.join(projectRoot, '.specdoctor', 'parse-cache.json');
function parseCache(projectRoot, mode) {
  const file = parseCacheFile(projectRoot);
  let old = {};
  try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); if (d.version === PARSE_CACHE_VERSION && d.mode === mode) old = d.files || {}; } catch { /* none yet */ }
  const next = {};
  let changed = false;
  return {
    get(f) {
      let st;
      try { st = fs.statSync(path.join(projectRoot, f)); } catch { return { key: null, hit: null }; }
      const key = `${st.size}:${st.mtimeMs}`;
      const hit = old[f]?.k === key ? old[f] : null;
      if (hit) next[f] = hit;
      return { key, hit };
    },
    set(f, key, value) { if (key) { next[f] = { k: key, ...value }; changed = true; } },
    save() {
      if (!changed && Object.keys(next).length === Object.keys(old).length) return;
      if (!fs.existsSync(path.dirname(file))) return;
      const tmp = `${file}.${process.pid}.tmp`;
      try { fs.writeFileSync(tmp, JSON.stringify({ version: PARSE_CACHE_VERSION, mode, files: next })); fs.renameSync(tmp, file); }
      catch { try { fs.rmSync(tmp, { force: true }); } catch { /* gone */ } }
    },
  };
}

// Who imports each file: Map file -> [importing file]. A folder target ('dir/': a Go or JVM package) also counts as importing
// each code file directly in that folder.
export function importedBy(graph) {
  const by = new Map();
  const inDir = new Map();
  for (const f of graph.edges.keys()) { const d = path.posix.dirname(f) + '/'; inDir.set(d, [...(inDir.get(d) || []), f]); }
  const add = (to, f) => { if (to !== f) { const s = by.get(to) || new Set(); s.add(f); by.set(to, s); } };
  for (const [f, list] of graph.edges) {
    for (const e of list) {
      if (!e.to) continue;
      add(e.to, f);
      if (e.to.endsWith('/')) for (const g of inDir.get(e.to) || []) add(g, f);
    }
  }
  return new Map([...by].map(([k, v]) => [k, [...v]]));
}

// Area -> area use counts: Map from -> Map to -> [{ file, to, spec, line }] (same-area imports left out).
export function areaEdges(graph, areas) {
  const out = new Map();
  for (const [f, list] of graph.edges) {
    const a = areaOf(f, areas);
    if (!a) continue;
    for (const e of list) {
      if (!e.to) continue;
      const b = areaOf(e.to.replace(/\/$/, '') + (e.to.endsWith('/') ? '/x' : ''), areas);
      if (!b || b === a) continue;
      if (!out.has(a.name)) out.set(a.name, new Map());
      const m = out.get(a.name);
      m.set(b.name, [...(m.get(b.name) || []), { file: f, to: e.to, spec: e.spec, line: e.line }]);
    }
  }
  return out;
}

// What the graph could and could not read, per area: Map area name -> { resolved, external, unresolved, dynamic, unresolvedList:
// [{ file, line, spec }], dynamicList: [{ file, line }], unparsed: [{ file, reason }] } plus `total` (the same sums). Unparsed =
// code files in a language we list but do not parse (Ruby, PHP, C#, Swift, Lua, shell...) and code files that could not be read.
// Tests and a vendored specdoctor (exempt) are left out, as are files in no area.
const PARSED = /\.(py|html?|s?css)$/i;
export const isParsed = (f) => JS_EXT.test(f) || PARSED.test(f) || isLang(f);
export function importStats(graph, files, areas, exempt = () => false) {
  const blank = () => ({ resolved: 0, external: 0, unresolved: 0, dynamic: 0, codeFiles: 0, unresolvedList: [], dynamicList: [], unparsed: [] });
  const byArea = new Map(areas.map((a) => [a.name, blank()]));
  const total = blank();
  const at = (f) => (exempt(f) ? null : byArea.get(areaOf(f, areas)?.name));
  const unread = new Set(graph.unread || []);
  for (const f of codeFiles(files)) {
    const s = at(f);
    if (!s) continue;
    s.codeFiles++;
    if (!isParsed(f)) s.unparsed.push({ file: f, reason: path.posix.extname(f).slice(1).toLowerCase() });
    else if (unread.has(f)) s.unparsed.push({ file: f, reason: 'unreadable' });
  }
  for (const [f, list] of graph.edges) {
    const s = at(f);
    if (!s) continue;
    for (const e of list) {
      s[e.kind || (e.to ? 'resolved' : 'external')]++;
      if (e.kind === 'unresolved') s.unresolvedList.push({ file: f, line: e.line, spec: e.spec });
    }
  }
  for (const [f, list] of graph.dynamic || []) {
    const s = at(f);
    if (!s) continue;
    s.dynamic += list.length;
    for (const d of list) s.dynamicList.push({ file: f, line: d.line });
  }
  for (const s of byArea.values()) for (const k of ['resolved', 'external', 'unresolved', 'dynamic', 'codeFiles']) total[k] += s[k];
  for (const s of byArea.values()) { total.unresolvedList.push(...s.unresolvedList); total.dynamicList.push(...s.dynamicList); total.unparsed.push(...s.unparsed); }
  byArea.total = total;
  return byArea;
}

// ---------- boundary facts ----------

// `area A uses B only via "spec"` | `area A never uses B` | `area A uses only B, C` | `area A uses nothing`.
export function parseBoundary(line) {
  let m = /^area\s+(\S+)\s+uses\s+(\S+)\s+only\s+via\s+"(.+)"$/.exec(line);
  if (m) return { line, kind: 'boundary', rule: 'via', from: m[1], to: m[2], via: m[3] };
  m = /^area\s+(\S+)\s+never\s+uses\s+(\S+)$/.exec(line);
  if (m) return { line, kind: 'boundary', rule: 'never', from: m[1], to: m[2] };
  m = /^area\s+(\S+)\s+uses\s+only\s+(.+)$/.exec(line);
  if (m) return { line, kind: 'boundary', rule: 'only', from: m[1], allowed: m[2].split(',').map((s) => s.trim()).filter(Boolean) };
  m = /^area\s+(\S+)\s+uses\s+nothing$/.exec(line);
  if (m) return { line, kind: 'boundary', rule: 'only', from: m[1], allowed: [] };
  return /^area\s/.test(line) ? { line, kind: 'boundary', rule: 'malformed' } : null;
}

// Checks a boundary fact against the architecture { areas, uses }. Returns { ok, actual, note, breaks }.
export function evalBoundary(f, arch) {
  if (f.rule === 'malformed') return { ok: false, actual: null, note: 'malformed boundary (area A uses B only via "x" | area A never uses B | area A uses only B, C | area A uses nothing)' };
  const names = new Set(arch.areas.map((a) => a.name));
  for (const n of [f.from, f.to, ...(f.allowed || [])].filter(Boolean)) if (!names.has(n)) return { ok: false, actual: null, note: `no area named "${n}" (areas: ${[...names].join(', ')})` };
  const uses = arch.uses.get(f.from) || new Map();
  let breaks = [];
  if (f.rule === 'never') breaks = uses.get(f.to) || [];
  else if (f.rule === 'via') breaks = (uses.get(f.to) || []).filter((e) => !(e.spec === f.via || ['/', '::', '.'].some((sep) => e.spec.startsWith(f.via + sep))));
  else breaks = [...uses].filter(([to]) => !f.allowed.includes(to)).flatMap(([, list]) => list);
  if (!breaks.length) return { ok: true, actual: 'holds', note: 'holds', breaks };
  const first = breaks[0];
  const actual = `${breaks.length} import${breaks.length > 1 ? 's break' : ' breaks'} it: ${first.file}:${first.line} imports "${first.spec}"`;
  return { ok: false, actual, note: actual, breaks };
}

// ---------- git history ----------

// Commit times per file over the last `days` days: Map file -> [unix seconds], newest first. Empty without git.
export function gitHistory(projectRoot, days = 90) {
  const out = git(projectRoot, 'log', `--since=${days}.days`, '--relative', '--name-only', '--no-renames', '--format=%x00%ct');
  const map = new Map();
  if (!out) return map;
  for (const chunk of out.split('\0').filter(Boolean)) {
    const [time, ...names] = chunk.trim().split('\n');
    for (const n of names.filter(Boolean)) map.set(n, [...(map.get(n) || []), Number(time)]);
  }
  return map;
}

// The last commit time of each file under a folder (unix seconds), from one git log. Empty without git.
export function lastChanged(projectRoot, dir = '.') {
  const out = git(projectRoot, 'log', '--relative', '--name-only', '--no-renames', '--format=%x00%ct', '--', dir);
  const map = new Map();
  if (!out) return map;
  for (const chunk of out.split('\0').filter(Boolean)) {
    const [time, ...names] = chunk.trim().split('\n');
    for (const n of names.filter(Boolean)) if (!map.has(n)) map.set(n, Number(time));
  }
  return map;
}

// ---------- which code deserves a page ----------

export const RECENT_DAYS = 14; // model.recent: commit times of the last 14 days (the overview's "recent change")
export const CHURN_DAYS = 30; // a file with CHURN_COMMITS or more commits in the last CHURN_DAYS days is still changing
export const CHURN_COMMITS = 3;

// Files ranked by how much a page would pay: [{ file, importers, days, recent, changing, fresh }]. importers: files that import it;
// with git, days since its last commit (365 = a year or more), commits in the last CHURN_DAYS days, and fresh (never committed).
// Settled files first (most imported, then longest unchanged), changing ones last. Without git: importers only, nothing changing.
export function rankFiles(model, files, now = Date.now()) {
  const by = model.importedBy, hist = model.yearHistory, tracked = model.tracked;
  const nowS = now / 1000, cut = nowS - CHURN_DAYS * 86400;
  const rows = files.map((file) => {
    const importers = (by.get(file) || []).length;
    if (!tracked) return { file, importers, days: null, recent: null, changing: false, fresh: false };
    const times = hist.get(file) || [];
    const fresh = !tracked.has(file);
    const recent = times.filter((t) => t >= cut).length;
    const days = times.length ? Math.floor((nowS - times[0]) / 86400) : fresh ? 0 : 365;
    return { file, importers, days, recent, changing: fresh || recent >= CHURN_COMMITS, fresh };
  });
  return rows.sort((a, b) => a.changing - b.changing || b.importers - a.importers || (b.days || 0) - (a.days || 0) || a.file.localeCompare(b.file));
}

// ---------- the model ----------

// Everything the overview, hooks, map and survey read, computed once per run and only as far as asked:
// model.files, .exempt (a predicate: files that need no page), .areas, .claims, .graph, .uses (area edges), .importedBy, .history, .recent, .pageTimes.
export function projectModel(root, projectRoot, config, pages) {
  const memo = {};
  const once = (k, f) => () => (k in memo ? memo[k] : (memo[k] = f()));
  const m = { root, projectRoot, config, pages };
  const files = once('files', () => projectFiles(projectRoot));
  const areas = once('areas', () => loadAreas(config, files()));
  const exempt = once('exempt', () => exemptFilter(files()));
  const claims = once('claims', () => claimList(pages, projectRoot));
  const graph = once('graph', () => importGraph(projectRoot, files(), config));
  const uses = once('uses', () => areaEdges(graph(), areas()));
  const by = once('importedBy', () => importedBy(graph()));
  const stats = once('importStats', () => importStats(graph(), files(), areas(), exempt()));
  const history = once('history', () => gitHistory(projectRoot, 90));
  const recent = once('recent', () => gitHistory(projectRoot, RECENT_DAYS)); // the overview's "recent change": one short git log
  const pageTimes = once('pageTimes', () => lastChanged(projectRoot, slash(path.relative(projectRoot, root)) || '.'));
  const yearHistory = once('yearHistory', () => gitHistory(projectRoot, 365));
  // files git tracks (project-relative), or null without git: rankFiles' "fresh" and whether there is history at all
  const tracked = once('tracked', () => { const out = git(projectRoot, 'ls-files', '-z'); return out === null ? null : new Set(out.split('\0').filter(Boolean)); });
  Object.defineProperties(m, {
    files: { get: files }, exempt: { get: exempt }, areas: { get: areas }, claims: { get: claims }, graph: { get: graph }, uses: { get: uses },
    importedBy: { get: by }, importStats: { get: stats }, history: { get: history }, recent: { get: recent }, pageTimes: { get: pageTimes },
    yearHistory: { get: yearHistory }, tracked: { get: tracked },
  });
  return m;
}

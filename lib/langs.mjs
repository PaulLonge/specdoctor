// specdoctor: imports and symbols of Rust, the JVM languages (Java, Scala, Kotlin), Go and C/C++, read with regexes.
// Node built-ins only. One index per graph (crates, packages, modules, include folders), built once from the files' texts.

import path from 'node:path';

const P = path.posix;
export const RUST = /\.rs$/i;
export const JVM = /\.(java|scala|sc|kt|kts)$/i;
export const GO = /\.go$/i;
export const CFAM = /\.(c|h|cc|cpp|cxx|hpp|hh|hxx|cu|cuh)$/i;
export const isLang = (f) => RUST.test(f) || JVM.test(f) || GO.test(f) || CFAM.test(f);

const lineOf = (text, i) => { let n = 1; for (let k = text.indexOf('\n'); k !== -1 && k < i; k = text.indexOf('\n', k + 1)) n++; return n; };
// Comments blanked (line numbers kept); `//` after `:` (URLs) is left alone. Strings are not understood.
const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:\\])\/\/[^\n]*/g, (m, pre) => pre + ' '.repeat(m.length - pre.length));

// A literal value (number, with a Rust/Java/Kotlin type suffix; quoted string up to 60 chars; true/false) as written, or null.
export function literal(v) {
  if (/^-?\d[\d_]*(\.\d+)?(e-?\d+)?([iu](8|16|32|64|128|size)|f32|f64|[LlFfDd])?$/i.test(v)) return v;
  if (/^(true|false|True|False)$/.test(v)) return v;
  if (/^(['"`])[^'"`\n]{0,60}\1$/.test(v)) return v;
  return null;
}

// ---------- the index ----------

// Built once per graph from texts (Map rel -> text, code files only).
export function langIndex(files, texts) {
  const fileSet = new Set(files);
  const idx = { fileSet, rust: null, jvm: null, go: null, c: null };
  const has = (re) => files.some((f) => re.test(f));
  if (has(RUST)) idx.rust = rustIndex(files, texts, fileSet);
  if (has(JVM)) idx.jvm = jvmIndex(files, texts);
  if (has(GO)) idx.go = goIndex(files, texts);
  if (has(CFAM)) idx.c = { ...cIndex(files), fileSet };
  return idx;
}

// Imports of one file of these languages: [{ spec, to, line, dynamic }] (to: a project file, a folder ending in '/', or null).
export function langImports(f, text, idx) {
  if (RUST.test(f)) return idx.rust ? rustImports(f, text, idx.rust) : [];
  if (JVM.test(f)) return idx.jvm ? jvmImports(f, text, idx.jvm) : [];
  if (GO.test(f)) return idx.go ? goImports(f, text, idx.go) : [];
  if (CFAM.test(f)) return idx.c ? cImports(f, text, idx.c) : [];
  return null;
}

// ---------- Rust ----------

const tomlSections = (text) => {
  const out = {};
  let sec = '';
  for (const raw of text.split('\n')) {
    const l = raw.replace(/#.*$/, '').trim();
    const h = /^\[\[?([\w.-]+)\]\]?$/.exec(l);
    if (h) { sec = h[1]; out[sec] = out[sec] || {}; continue; }
    const kv = /^([\w-]+)\s*=\s*"([^"]*)"/.exec(l);
    if (kv && sec) out[sec][kv[1]] = kv[2];
  }
  return out;
};
const words = (s) => s.toLowerCase().split(/[-_/.]+/).filter(Boolean);
const NOISE = new Set(['lib', 'src', 'rust', 'rs', 'crate', 'crates']);

// Crates: from Cargo.toml ([package] name, [lib] name/path, src/lib.rs, src/main.rs), and any other lib.rs/main.rs as a crate
// root whose name is guessed (Bazel-style trees have no Cargo.toml).
function rustIndex(files, texts, fileSet) {
  const crates = [];
  const roots = new Set();
  const cargoDirs = new Set();
  for (const f of files.filter((x) => P.basename(x) === 'Cargo.toml')) {
    const dir = P.dirname(f) === '.' ? '' : P.dirname(f) + '/';
    cargoDirs.add(P.dirname(f));
    const t = texts.get(f);
    if (t == null) continue;
    const toml = tomlSections(t);
    if (!toml.package?.name) continue;
    const name = (toml.lib?.name || toml.package.name).replace(/-/g, '_');
    const lib = P.normalize(dir + (toml.lib?.path || 'src/lib.rs'));
    const main = dir + 'src/main.rs';
    if (fileSet.has(lib)) { crates.push({ name, root: lib, lib: true, cargo: true }); roots.add(lib); }
    if (fileSet.has(main)) { crates.push({ name: toml.package.name.replace(/-/g, '_'), root: main, lib: false, cargo: true }); roots.add(main); }
  }
  for (const f of files.filter((x) => /(^|\/)(lib|main)\.rs$/.test(x) && !roots.has(x))) {
    const d = P.dirname(f);
    const nameDir = P.basename(d) === 'src' ? P.dirname(d) : d;
    crates.push({ name: P.basename(nameDir === '.' ? '' : nameDir).replace(/-/g, '_'), root: f, lib: P.basename(f) === 'lib.rs', cargo: false, nameDir });
    roots.add(f);
  }
  for (const c of crates) c.dir = P.dirname(c.root) === '.' ? '' : P.dirname(c.root) + '/';
  const byDir = new Map();
  for (const c of crates) { const d = P.dirname(c.root); const prev = byDir.get(d); if (!prev || (c.lib && !prev.lib)) byDir.set(d, c); }
  const byName = new Map();
  for (const c of crates.filter((x) => x.lib)) if (c.name && !byName.has(c.name)) byName.set(c.name, c);
  return { crates, byDir, byName, roots, cargoDirs, fileSet, guess: new Map(), crateOf: new Map() };
}

// A crate named in a `use` that no Cargo.toml names: a lib crate whose folder words are all in the name and whose path holds
// the name's words (a leading vendor word like `xai_` may be missing). Unique best match, else null.
function guessCrate(name, ri) {
  if (ri.guess.has(name)) return ri.guess.get(name);
  const w = words(name);
  let best = null, score = 0, tie = false;
  for (const c of ri.crates) {
    if (!c.lib || c.cargo) continue;
    const fw = words(c.nameDir === '.' ? '' : c.nameDir.split('/').pop()).filter((x) => !NOISE.has(x));
    if (!fw.length || !fw.every((x) => w.includes(x))) continue;
    const pw = new Set(words(c.nameDir));
    if (!(w.every((x) => pw.has(x)) || w.slice(1).every((x) => pw.has(x)))) continue;
    const s = fw.length;
    if (s > score) { best = c; score = s; tie = false; } else if (s === score) tie = true;
  }
  const out = tie ? null : best;
  ri.guess.set(name, out);
  return out;
}

function crateOf(f, ri) {
  if (ri.crateOf.has(f)) return ri.crateOf.get(f);
  let out = null;
  if (ri.roots.has(f)) out = ri.crates.find((c) => c.root === f);
  else {
    for (let d = P.dirname(f); ; d = P.dirname(d)) {
      if (ri.byDir.has(d)) { out = ri.byDir.get(d); break; }
      if (ri.cargoDirs.has(d) || d === '.') break; // tests/, benches/, build.rs: their own crate root
    }
    if (!out) out = { name: null, root: f, dir: P.dirname(f) === '.' ? '' : P.dirname(f) + '/', lib: false };
  }
  ri.crateOf.set(f, out);
  return out;
}
const modFile = (c, segs, fileSet) => {
  if (!segs.length) return c.root;
  const p = c.dir + segs.join('/');
  return fileSet.has(p + '.rs') ? p + '.rs' : fileSet.has(p + '/mod.rs') ? p + '/mod.rs' : null;
};
const modPath = (f, c) => {
  if (f === c.root) return [];
  const segs = f.slice(c.dir.length).replace(/\.rs$/, '').split('/');
  if (segs.at(-1) === 'mod') segs.pop();
  return segs;
};

// `use a::{b, c::{D as E, *}}` -> [['a','b'], ['a','c','D'], ['a','c','*']].
export function expandUse(s) {
  const toks = s.match(/::|[{}*,]|[\w#]+/g) || [];
  const out = [];
  const tree = (i, prefix) => {
    const segs = [...prefix];
    while (i < toks.length) {
      const t = toks[i];
      if (t === '{') {
        i++;
        while (i < toks.length && toks[i] !== '}') { i = tree(i, segs); if (toks[i] === ',') i++; }
        return i + 1;
      }
      if (t === '*') { out.push([...segs, '*']); return i + 1; }
      if (t === '::') { i++; continue; }
      if (t === ',' || t === '}') break;
      segs.push(t.replace(/^r#/, '')); i++;
      if (toks[i] === 'as') i += 2;
      if (toks[i] !== '::') { out.push(segs[segs.length - 1] === 'self' ? segs.slice(0, -1) : segs); return i; }
    }
    if (segs.length > prefix.length) out.push(segs);
    return i;
  };
  for (let i = 0; i < toks.length;) { const j = tree(i, []); i = toks[j] === ',' ? j + 1 : Math.max(j, i + 1); }
  return out.filter((x) => x.length);
}

// Resolves a Rust path from file f: the deepest module file it names (a project file), or { ext: crate } for another crate.
function rustPath(segs, f, ri) {
  const c = crateOf(f, ri);
  const here = modPath(f, c);
  let crate = c, base, rest;
  const [first] = segs;
  if (first === 'crate') { base = []; rest = segs.slice(1); }
  else if (first === 'self' || first === 'super') {
    base = here; rest = segs;
    while (rest[0] === 'self' || rest[0] === 'super') { if (rest[0] === 'super') base = base.slice(0, -1); rest = rest.slice(1); }
  } else if (modFile(c, [...here, first], ri.fileSet)) { base = here; rest = segs; }
  else {
    const other = ri.byName.get(first) || guessCrate(first, ri);
    if (!other) return { ext: first };
    crate = other; base = []; rest = segs.slice(1);
  }
  let to = modFile(crate, base, ri.fileSet) || (crate === c && !base.length ? c.root : null);
  let cur = base;
  for (const s of rest) {
    if (s === '*' || s === 'self') break;
    const hit = modFile(crate, [...cur, s], ri.fileSet);
    if (!hit) break;
    cur = [...cur, s]; to = hit;
  }
  return { to: to || f };
}

function rustImports(f, text, ri) {
  const code = stripComments(text);
  const out = [];
  const c = crateOf(f, ri);
  const here = modPath(f, c);
  const dir = P.dirname(f) === '.' ? '' : P.dirname(f) + '/';
  for (const m of code.matchAll(/(?:#\[path\s*=\s*"([^"]+)"\]\s*)?(?:#\[[^\]\n]*\]\s*)*(?:^|[\s;{}])(?:pub(?:\s*\([^)]*\))?\s+)?mod\s+(?:r#)?(\w+)\s*;/gm)) {
    const to = m[1] ? P.normalize(dir + m[1]) : modFile(c, [...here, m[2]], ri.fileSet);
    const found = to && ri.fileSet.has(to);
    out.push({ spec: `mod ${m[2]}`, to: found ? to : null, line: lineOf(text, m.index + m[0].indexOf('mod ')), dynamic: false, ...(found ? {} : { kind: 'unresolved' }) }); // `mod x;` names a file of this crate: a miss is generated or cfg'd code
  }
  for (const m of code.matchAll(/(?:^|[\s;{}])extern\s+crate\s+(\w+)/g)) {
    const other = ri.byName.get(m[1]) || guessCrate(m[1], ri);
    out.push({ spec: m[1], to: other ? other.root : null, line: lineOf(text, m.index + m[0].indexOf('extern')), dynamic: false });
  }
  for (const m of code.matchAll(/(?:^|[\s;{}])(?:pub(?:\s*\([^)]*\))?\s+)?use\s+([\w:{}\s,*#]+?);/g)) {
    const line = lineOf(text, m.index + m[0].search(/\S/));
    const seen = new Set();
    for (const segs of expandUse(m[1])) {
      if (['std', 'core', 'alloc'].includes(segs[0])) { if (!seen.has(segs[0])) { seen.add(segs[0]); out.push({ spec: segs[0], to: null, line, dynamic: false }); } continue; }
      const r = rustPath(segs, f, ri);
      const key = r.ext ? `ext:${r.ext}` : r.to;
      if (seen.has(key) || r.to === f) continue;
      seen.add(key);
      out.push({ spec: r.ext ? r.ext : segs.join('::'), to: r.ext ? null : r.to, line, dynamic: false });
    }
  }
  return out.sort((a, b) => a.line - b.line);
}

// ---------- JVM: Java, Scala, Kotlin ----------

const JVM_TYPE = /^(\s*)(?:@?(?:public|private|protected|final|abstract|sealed|open|data|static|implicit|case|inner|enum|annotation|value|inline|override|internal|strictfp|non-sealed|private\[\w+\]|protected\[\w+\])\s+)*(class|object|trait|interface|enum|record|@interface)\s+(\w+)/;

// The packages of a JVM file: Java/Kotlin `package a.b;`; Scala chained `package a` + `package b` (= a.b) and `package c { ... }`
// blocks (nested in the enclosing package, ending at their closing brace). Returns [{ pkg, from, to }] (line indexes, inclusive).
function jvmPackages(lines) {
  const out = [];
  let chain = '';
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*package\s+([\w.]+)\s*(\{)?\s*;?\s*$/.exec(lines[i]);
    if (!m || /^\s*package\s+object\b/.test(lines[i])) continue;
    const outer = out.filter((p) => p.block && p.from < i && p.to >= i).at(-1)?.pkg || chain;
    const pkg = outer ? `${outer}.${m[1]}` : m[1];
    if (!m[2]) { chain = pkg; out.push({ pkg, from: i, to: lines.length, block: false }); continue; }
    let depth = 0, j = i;
    for (; j < lines.length; j++) {
      for (const ch of lines[j]) { if (ch === '{') depth++; else if (ch === '}') depth--; }
      if (depth <= 0 && j > i) break;
    }
    out.push({ pkg, from: i, to: j, block: true });
  }
  return out;
}

function jvmIndex(files, texts) {
  const types = new Map(); // fqn -> file
  const pkgDirs = new Map(); // package -> Set(dir)
  const pkgOf = new Map(); // file -> [packages]
  const add = (fqn, f) => { if (!types.has(fqn)) types.set(fqn, f); };
  for (const f of files.filter((x) => JVM.test(x))) {
    const text = texts.get(f);
    if (text == null) continue;
    const lines = stripComments(text).split('\n');
    const pkgs = jvmPackages(lines);
    const blocks = pkgs.some((p) => p.block);
    const pkgAt = (i) => {
      const inBlock = pkgs.filter((x) => x.block && x.from <= i && x.to >= i).at(-1);
      if (inBlock) return inBlock.pkg;
      let p = ''; for (const x of pkgs) if (!x.block && x.from <= i) p = x.pkg; return p;
    };
    pkgOf.set(f, [...new Set(pkgs.map((p) => p.pkg))]);
    for (const p of pkgs) { if (!pkgDirs.has(p.pkg)) pkgDirs.set(p.pkg, new Set()); pkgDirs.get(p.pkg).add(P.dirname(f)); }
    const prefix = (i) => { const p = pkgAt(i); return p ? p + '.' : ''; };
    const maxIndent = blocks ? 4 : 0;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      let m = /^(\s*)package\s+object\s+(\w+)/.exec(l);
      if (m) { add(prefix(i) + m[2], f); continue; }
      m = JVM_TYPE.exec(l);
      if (m && m[1].replace(/\t/g, '    ').length <= maxIndent) add(prefix(i) + m[3], f);
    }
    if (!/\.scala$|\.sc$/.test(f)) add(prefix(0) + P.basename(f).replace(/\.\w+$/, ''), f);
  }
  return { types, pkgDirs, pkgOf };
}

// Imports of a JVM text: [{ path: [segments], wild, line }]. Java `import (static) a.b.C;` / `a.b.*`; Kotlin `import a.b.C as X`;
// Scala `import a.b.C`, `a.b.{C, D => E, _}`, `a.b._`, `a.b.*`, `a.b.given`, several separated by commas.
export function jvmImportList(text) {
  const code = stripComments(text);
  const out = [];
  for (const m of code.matchAll(/^[ \t]*import\s+(?:static\s+)?([^;\n]+)/gm)) {
    const line = lineOf(text, m.index + m[0].search(/\S/));
    let body = m[1].replace(/\s+as\s+\w+\s*$/, '').trim();
    // join a brace group continued on the next lines
    if (body.includes('{') && !body.includes('}')) { const rest = code.slice(m.index + m[0].length); body += rest.slice(0, rest.indexOf('}') + 1); }
    const parts = [];
    let depth = 0, cur = '';
    for (const ch of body) { if (ch === '{') depth++; if (ch === '}') depth--; if (ch === ',' && !depth) { parts.push(cur); cur = ''; } else cur += ch; }
    parts.push(cur);
    for (const part of parts) {
      const g = /^\s*([\w.`]+?)\.?\{([^}]*)\}/.exec(part);
      if (g) {
        for (const sel of g[2].split(',')) {
          const name = sel.trim().split(/\s*(?:=>|\bas\b)\s*/)[0].trim();
          if (!name) continue;
          const wild = name === '_' || name === '*' || name === 'given';
          out.push({ path: g[1].replace(/`/g, '').split('.').filter(Boolean).concat(wild ? [] : [name]), wild, line });
        }
        continue;
      }
      const p = part.trim().replace(/`/g, '').replace(/;$/, '');
      if (!/^[\w.]+(\.\*)?$/.test(p)) continue;
      const segs = p.split('.');
      const wild = ['_', '*', 'given'].includes(segs.at(-1));
      out.push({ path: wild ? segs.slice(0, -1) : segs, wild, line });
    }
  }
  return out;
}

// Resolves an import: an exact type, else the longest prefix that is a type (a member import); a package (wildcard or a
// package itself) gives the package's folder(s); Kotlin top-level functions give their package's folder.
function jvmResolve(segs, wild, ji, kotlin, min = 1) {
  const full = segs.join('.');
  const out = [];
  if (ji.types.has(full)) out.push(ji.types.get(full));
  if (ji.pkgDirs.has(full) && (wild || !out.length)) for (const d of ji.pkgDirs.get(full)) out.push(d === '.' ? null : d + '/');
  if (out.length) return out.filter(Boolean);
  for (let k = segs.length - 1; k >= min; k--) {
    const s = segs.slice(0, k).join('.');
    // a package object (a type that is also a package) owns a member only one segment down, never a subpackage
    if (ji.types.has(s) && !(ji.pkgDirs.has(s) && (wild || k < segs.length - 1))) return [ji.types.get(s)];
    if (kotlin && k === segs.length - 1 && /^[a-z]/.test(segs.at(-1)) && ji.pkgDirs.has(s)) return [...ji.pkgDirs.get(s)].map((d) => d + '/');
    if (ji.pkgDirs.has(s)) break; // below a project package: a subpackage that is not here (generated code)
  }
  return [];
}

function jvmImports(f, text, ji) {
  const out = [];
  const scala = /\.(scala|sc)$/.test(f);
  const kotlin = /\.kts?$/.test(f);
  const pkgs = ji.pkgOf.get(f) || [];
  for (const imp of jvmImportList(text)) {
    const spec = imp.path.join('.') + (imp.wild ? '._' : '');
    let to = jvmResolve(imp.path, imp.wild, ji, kotlin);
    // Scala imports may be relative to the enclosing packages (`package a.b` + `import c.D` reads a.b.c.D)
    if (!to.length && scala) {
      for (const p of pkgs) {
        const parts = p.split('.');
        for (let k = parts.length; k >= 1 && !to.length; k--) to = jvmResolve([...parts.slice(0, k), ...imp.path], imp.wild, ji, false, k + 1);
        if (to.length) break;
      }
    }
    if (to.length && to.every((t) => t === f)) continue; // a file importing its own members
    to = to.filter((t) => t !== f);
    // a miss under a package of the project (a generated subpackage, a type absent from the tree) is unresolved; java.*, org.* etc. are external
    const inProject = imp.path.some((_, k) => ji.pkgDirs.has(imp.path.slice(0, k + 1).join('.')));
    if (!to.length) out.push({ spec, to: null, line: imp.line, dynamic: false, kind: inProject ? 'unresolved' : 'external' });
    for (const t of new Set(to)) out.push({ spec, to: t, line: imp.line, dynamic: false });
  }
  return out;
}

// ---------- Go ----------

function goIndex(files, texts) {
  const mods = [];
  for (const f of files.filter((x) => P.basename(x) === 'go.mod')) {
    const m = /^\s*module\s+(\S+)/m.exec(texts.get(f) || '');
    if (m) mods.push({ path: m[1].replace(/"/g, ''), dir: P.dirname(f) === '.' ? '' : P.dirname(f) + '/' });
  }
  const dirs = new Set(files.filter((x) => GO.test(x)).map((x) => P.dirname(x)));
  return { mods: mods.sort((a, b) => b.path.length - a.path.length), dirs, files: files.filter((x) => GO.test(x)) };
}

function goImports(f, text, gi) {
  const code = stripComments(text);
  const specs = [];
  for (const m of code.matchAll(/^[ \t]*import\s+(?:[\w.]+\s+)?"([^"]+)"/gm)) specs.push([m[1], m.index]);
  for (const m of code.matchAll(/^[ \t]*import\s*\(([^)]*)\)/gm)) {
    for (const s of m[1].matchAll(/"([^"]+)"/g)) specs.push([s[1], m.index + m[0].indexOf('(') + 1 + s.index]);
  }
  return specs.map(([spec, i]) => {
    let to = null, kind = 'external';
    for (const mod of gi.mods) {
      if (spec !== mod.path && !spec.startsWith(mod.path + '/')) continue;
      const d = (mod.dir + spec.slice(mod.path.length + 1)).replace(/\/$/, '') || '.';
      kind = gi.dirs.has(d) ? 'resolved' : 'unresolved'; // under the module's own path: a package of the project, there or not
      if (gi.dirs.has(d)) to = d === '.' ? null : d + '/';
      break;
    }
    return { spec, to, line: lineOf(text, i), dynamic: false, kind };
  }).sort((a, b) => a.line - b.line);
}

// ---------- C / C++ ----------

function cIndex(files) {
  const incDirs = new Set();
  for (const f of files) { const parts = f.split('/'); for (let i = 0; i < parts.length - 1; i++) if (parts[i] === 'include') incDirs.add(parts.slice(0, i + 1).join('/')); }
  const byBase = new Map();
  for (const f of files.filter((x) => CFAM.test(x))) { const b = P.basename(f); byBase.set(b, [...(byBase.get(b) || []), f]); }
  const dirNames = new Set();
  for (const f of files) for (const d of f.split('/').slice(0, -1)) dirNames.add(d);
  return { incDirs: [...incDirs], byBase, dirNames };
}

// `#include "x.h"`: the including file's folder, then every `include/` folder, then the root, then the one project file whose
// path ends with it. `#include <x>` and misses are external.
function cImports(f, text, ci) {
  const out = [];
  for (const m of text.matchAll(/^[ \t]*#[ \t]*include[ \t]*(["<])([^">\n]+)[">]/gm)) {
    const spec = m[2].trim();
    let to = null;
    if (m[1] === '"') {
      const tries = [P.join(P.dirname(f), spec), ...ci.incDirs.map((d) => P.join(d, spec)), P.normalize(spec)];
      to = tries.find((t) => !t.startsWith('..') && ci.fileSet.has(t)) || null;
      if (!to) {
        const cands = (ci.byBase.get(P.basename(spec)) || []).filter((x) => x === spec || x.endsWith('/' + spec));
        if (cands.length === 1) to = cands[0];
      }
    }
    // a quoted include that is nowhere: unresolved when it looks like ours (no folder, `./`, or a folder the project has), else a library's
    const first = spec.split('/')[0];
    const ours = m[1] === '"' && !to && (!spec.includes('/') || first.startsWith('.') || ci.dirNames.has(first));
    out.push({ spec, to: to === f ? null : to, line: lineOf(text, m.index), dynamic: false, ...(to === f ? { kind: 'resolved' } : ours ? { kind: 'unresolved' } : {}) });
  }
  return out;
}

// ---------- symbols ----------

const vis = (mods) => !/\b(private|protected|internal)\b/.test(mods || '');

// Top-level declarations and constants with literal values: [{ name, kind, line, value?, exported }], or null for other languages.
export function langSymbols(text, file) {
  if (!isLang(file)) return null;
  const lines = text.split('\n');
  const out = [];
  const push = (name, kind, i, exported, value) => out.push(value === undefined ? { name, kind, line: i + 1, exported } : { name, kind, line: i + 1, value, exported });
  const val = (v) => literal(v.replace(/\s*;\s*(\/\/.*)?$/, '').replace(/\s+\/\/.*$/, '').trim());
  let goConst = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let m;
    if (RUST.test(file)) {
      if ((m = /^(pub(?:\([^)]*\))?\s+)?(?:const\s+|async\s+|unsafe\s+|extern\s+"\w+"\s+)*fn\s+(\w+)/.exec(l))) push(m[2], 'function', i, !!m[1]);
      else if ((m = /^(pub(?:\([^)]*\))?\s+)?(struct|enum|union|trait)\s+(\w+)/.exec(l))) push(m[3], m[2] === 'trait' ? 'type' : 'class', i, !!m[1]);
      else if ((m = /^(pub(?:\([^)]*\))?\s+)?type\s+(\w+)/.exec(l))) push(m[2], 'type', i, !!m[1]);
      else if ((m = /^(pub(?:\([^)]*\))?\s+)?(?:const|static)\s+(?:mut\s+)?(\w+)\s*:[^=]+=\s*(.*)$/.exec(l))) push(m[2], 'const', i, !!m[1], val(m[3]));
    } else if (/\.(scala|sc)$/i.test(file)) {
      if ((m = /^((?:(?:private|protected)(?:\[\w+\])?|final|sealed|abstract|implicit|case|override|lazy)\s+)*(class|object|trait|enum)\s+(\w+)/.exec(l))) push(m[3], 'class', i, vis(m[1]));
      else if ((m = /^((?:private|protected|override|implicit|final|inline)(?:\[\w+\])?\s+)*def\s+(\w+)/.exec(l))) push(m[2], 'function', i, vis(m[1]));
      else if ((m = /^((?:private|protected|opaque)(?:\[\w+\])?\s+)*type\s+(\w+)/.exec(l))) push(m[2], 'type', i, vis(m[1]));
      else if ((m = /^( {0,2})((?:(?:private|protected)(?:\[\w+\])?|final|lazy|override|implicit)\s+)*val\s+(\w+)\s*(?::\s*[^=]+)?=\s*(.*)$/.exec(l))) push(m[3], 'const', i, vis(m[2]), val(m[4]));
    } else if (/\.java$/i.test(file)) {
      if ((m = /^((?:public|final|abstract|sealed|non-sealed|strictfp)\s+)*(class|interface|enum|record|@interface)\s+(\w+)/.exec(l))) push(m[3], 'class', i, /\bpublic\b/.test(m[1] || ''));
      else if ((m = /^\s+((?:public|private|protected)\s+)?(?:static\s+final|final\s+static)\s+[\w<>[\],.? ]+?\s+(\w+)\s*=\s*(.*)$/.exec(l))) push(m[2], 'const', i, !/\bprivate\b/.test(m[1] || ''), val(m[3]));
    } else if (/\.kts?$/i.test(file)) {
      if ((m = /^((?:public|private|internal|protected|data|sealed|abstract|open|enum|annotation|value|inline|inner|final)\s+)*(class|interface|object)\s+(\w+)/.exec(l))) push(m[3], 'class', i, vis(m[1]));
      else if ((m = /^((?:public|private|internal|inline|suspend|operator|infix|tailrec)\s+)*fun\s+(?:<[^>]*>\s*)?(?:[\w.<>?]+\.)?(\w+)/.exec(l))) push(m[2], 'function', i, vis(m[1]));
      else if ((m = /^\s*((?:public|private|internal|protected)\s+)?const\s+val\s+(\w+)\s*(?::\s*[^=]+)?=\s*(.*)$/.exec(l)) || (m = /^((?:public|private|internal)\s+)?val\s+(\w+)\s*(?::\s*[^=]+)?=\s*(.*)$/.exec(l))) push(m[2], 'const', i, vis(m[1]), val(m[3]));
      else if ((m = /^((?:public|private|internal)\s+)?typealias\s+(\w+)/.exec(l))) push(m[2], 'type', i, vis(m[1]));
    } else if (GO.test(file)) {
      if (goConst) {
        if (/^\)/.test(l)) { goConst = false; continue; }
        if ((m = /^\s+(\w+)(?:\s+[\w.[\]*]+)?\s*=\s*(.*)$/.exec(l))) push(m[1], 'const', i, /^[A-Z]/.test(m[1]), val(m[2]));
        continue;
      }
      if (/^(const|var)\s*\($/.test(l)) { goConst = true; continue; }
      if ((m = /^func\s+(?:\([^)]*\)\s*)?(\w+)/.exec(l))) push(m[1], 'function', i, /^[A-Z]/.test(m[1]));
      else if ((m = /^type\s+(\w+)/.exec(l))) push(m[1], 'type', i, /^[A-Z]/.test(m[1]));
      else if ((m = /^(?:const|var)\s+(\w+)(?:\s+[\w.[\]*]+)?\s*=\s*(.*)$/.exec(l))) push(m[1], 'const', i, /^[A-Z]/.test(m[1]), val(m[2]));
    } else if (CFAM.test(file)) {
      if ((m = /^(?:static\s+|inline\s+)*(?:constexpr|const)\s+[\w:<>]+(?:\s+const)?\s+(\w+)\s*=\s*(.*)$/.exec(l))) push(m[1], 'const', i, !/^static\b/.test(l), val(m[2]));
      else if ((m = /^(?:class|struct)\s+(\w+)\s*(?:final\s*)?(?:[:{]|$)/.exec(l))) push(m[1], 'class', i, true);
    }
  }
  return out;
}

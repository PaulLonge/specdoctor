// specdoctor: code text without comments, for stamps that a comment or formatting edit does not change. One small scanner per
// language family; strings, template literals and regex literals are kept verbatim (a `//` inside "http://x" is not a comment).
// Node built-ins only; no imports from the tool.

// Family by extension: comment markers, string rules and how whitespace is normalised.
//   tight: whitespace dropped except between two word characters (reflowed C-like code hashes the same)
//   lines: line structure kept (Python: plus indentation; newlines inside brackets are whitespace)
//   collapse: any whitespace run is one space (CSS selectors, HTML, SQL, Lua: a space can matter)
const FAMILIES = [
  [/\.(m?[jt]sx?|c[jt]s|mts)$/i, { name: 'js', line: ['//'], block: ['/*', '*/'], quotes: '\'"`', ws: 'tight', regex: true }],
  [/\.rs$/i, { name: 'rust', line: ['//'], block: ['/*', '*/'], nest: true, quotes: '"', ws: 'tight', rust: true }],
  [/\.go$/i, { name: 'go', line: ['//'], block: ['/*', '*/'], quotes: '\'"`', raw: '`', ws: 'tight' }],
  [/\.(java|kts?|scala|sc|swift|cs)$/i, { name: 'jvm', line: ['//'], block: ['/*', '*/'], quotes: '\'"', triple: true, ws: 'tight' }],
  [/\.(c|h|cc|cpp|cxx|hpp|hh|hxx|cu|cuh|php)$/i, { name: 'c', line: ['//'], block: ['/*', '*/'], quotes: '\'"', ws: 'tight' }],
  [/\.(py|gd)$/i, { name: 'py', line: ['#'], quotes: '\'"', triple: true, ws: 'lines', indent: true, docstrings: true }],
  [/\.(sh|rb)$/i, { name: 'sh', line: ['#'], wordHash: true, quotes: '\'"', ws: 'lines' }],
  [/\.css$/i, { name: 'css', line: [], block: ['/*', '*/'], quotes: '\'"', ws: 'collapse' }],
  [/\.scss$/i, { name: 'scss', line: ['//'], block: ['/*', '*/'], quotes: '\'"', ws: 'collapse' }],
  [/\.(html?|vue|svelte|astro)$/i, { name: 'html', line: [], block: ['<!--', '-->'], quotes: '', ws: 'collapse' }],
  [/\.lua$/i, { name: 'lua', line: ['--'], block: ['--[[', ']]'], quotes: '\'"', ws: 'collapse' }],
  [/\.sql$/i, { name: 'sql', line: ['--'], block: ['/*', '*/'], quotes: '\'"', ws: 'collapse' }],
];

export const codeFamily = (file) => FAMILIES.find(([re]) => re.test(file))?.[1] || null;

const WORD = /[\p{L}\p{N}_$]/u;
const REGEX_AFTER = /(^|[(,=:[!&|?{};+\-*%<>~^]|\b(return|typeof|case|do|else|in|of|new|delete|void|throw|yield|await))\s*$/;

// Scans code text. Returns { fp, lines } or null for a file that is not code: fp is the normalised code (comments gone,
// whitespace per family), lines[i] the normalised code on source line i ('' for a comment-only or blank line).
export function scanCode(text, file) {
  const fam = codeFamily(file);
  if (!fam) return null;
  text = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const lines = [''];
  let fp = '', last = '', pending = false, depth = 0, lineStart = true, indent = 0, ln = 0;
  // emit a token (code chars or a whole string) with the whitespace rule applied before it
  const emit = (tok, srcLine = ln) => {
    if (!tok) return;
    if (fam.ws === 'lines' && lineStart) {
      if (fp && !fp.endsWith('\n')) fp += '\n';
      if (fam.indent && indent) fp += ' '.repeat(indent);
      lineStart = false; pending = false;
    }
    let sep = '';
    if (pending && last) {
      if (fam.ws === 'collapse' || fam.ws === 'lines' && !fam.indent) sep = ' ';
      else if (WORD.test(last) && WORD.test(tok[0])) sep = ' ';
      else if ((last === '+' || last === '-') && tok[0] === last) sep = ' ';
    }
    fp += sep + tok;
    lines[srcLine] = (lines[srcLine] ? lines[srcLine] + sep : '') + tok;
    last = tok[tok.length - 1];
    pending = false;
  };
  const newline = () => {
    ln++; lines[ln] = '';
    if (fam.ws === 'lines' && !(fam.indent && depth > 0)) { lineStart = true; indent = 0; }
    else pending = true;
  };
  const n = text.length;
  let i = 0;
  // scan a quoted string starting at i; returns the end index (exclusive) or -1 when it does not close on this line
  const quoted = (q, from = i) => {
    let j = from + 1;
    for (; j < n; j++) {
      const c = text[j];
      if (c === '\\') { j++; continue; }
      if (c === q) return j + 1;
      if (c === '\n') return -1;
    }
    return -1;
  };
  // a JS template literal: `${...}` holds code that may hold more templates and strings
  const template = (j) => {
    for (j++; j < n; j++) {
      const c = text[j];
      if (c === '\\') { j++; continue; }
      if (c === '`') return j + 1;
      if (c === '$' && text[j + 1] === '{') {
        let d = 1;
        for (j += 2; j < n && d; j++) {
          const k = text[j];
          if (k === '{') d++;
          else if (k === '}') d--;
          else if (k === '`') j = template(j) - 1;
          else if (k === '"' || k === '\'') { const e = quoted(k, j); if (e > 0) j = e - 1; }
        }
        j--;
      }
    }
    return n;
  };
  const countLines = (s) => { for (const c of s) if (c === '\n') { ln++; lines[ln] = ''; } };
  while (i < n) {
    const c = text[i];
    if (c === '\n') { newline(); i++; continue; }
    if (c === ' ' || c === '\t' || c === '\f' || c === '\v') {
      if (lineStart && fam.indent) indent += c === '\t' ? 8 - (indent % 8) : 1;
      else pending = true;
      i++; continue;
    }
    // block comments (Lua's --[[ before its -- line comment)
    if (fam.block && text.startsWith(fam.block[0], i)) {
      let d = 1, j = i + fam.block[0].length;
      while (j < n && d) {
        if (fam.nest && text.startsWith(fam.block[0], j)) { d++; j += fam.block[0].length; }
        else if (text.startsWith(fam.block[1], j)) { d--; j += fam.block[1].length; }
        else j++;
      }
      for (let k = i; k < j; k++) if (text[k] === '\n') newline();
      pending = true;
      i = j; continue;
    }
    if (fam.line.some((m) => text.startsWith(m, i)) && (fam.wordHash ? i === 0 || /[\s;|&(]/.test(text[i - 1]) : text[i - 1] !== ':')) {
      while (i < n && text[i] !== '\n') i++;
      pending = true;
      continue;
    }
    // strings
    if (fam.triple && (c === '"' || c === '\'') && text.startsWith(c.repeat(3), i)) {
      const end = text.indexOf(c.repeat(3), i + 3);
      const j = end < 0 ? n : end + 3;
      const tok = text.slice(i, j);
      const doc = fam.docstrings && lineStart && depth === 0;
      if (!doc) emit(tok);
      countLines(tok);
      i = j; continue;
    }
    if (fam.rust && c === 'r' && /^r#*"/.test(text.slice(i, i + 8)) && !(i && WORD.test(text[i - 1]))) {
      const hashes = /^r(#*)"/.exec(text.slice(i, i + 64))[1];
      const end = text.indexOf('"' + hashes, i + 2 + hashes.length);
      const j = end < 0 ? n : end + 1 + hashes.length;
      const tok = text.slice(i, j); emit(tok); countLines(tok); i = j; continue;
    }
    if (fam.rust && c === '\'') {
      const m = /^'(\\(u\{[0-9a-fA-F]{1,6}\}|x[0-9a-fA-F]{2}|.)|[^\\'\n])'/u.exec(text.slice(i, i + 16));
      if (m) { emit(m[0]); i += m[0].length; continue; }
      emit(c); i++; continue; // a lifetime
    }
    if (fam.rust && c === '"') { // Rust strings may span lines
      let j = i + 1;
      for (; j < n; j++) { if (text[j] === '\\') j++; else if (text[j] === '"') break; }
      const tok = text.slice(i, j + 1); emit(tok); countLines(tok); i = j + 1; continue;
    }
    if (fam.raw && c === fam.raw) {
      const end = text.indexOf(fam.raw, i + 1);
      const j = end < 0 ? n : end + 1;
      const tok = text.slice(i, j); emit(tok); countLines(tok); i = j; continue;
    }
    if (fam.regex && c === '`') {
      const j = template(i);
      const tok = text.slice(i, j); emit(tok); countLines(tok); i = j; continue;
    }
    if (fam.quotes.includes(c)) {
      const j = quoted(c);
      if (j > 0) { emit(text.slice(i, j)); i = j; continue; }
      emit(c); i++; continue; // does not close on its line: an apostrophe, not a string
    }
    if (fam.regex && c === '/' && REGEX_AFTER.test(fp.slice(-12))) {
      let j = i + 1, cls = false;
      for (; j < n; j++) {
        const k = text[j];
        if (k === '\\') { j++; continue; }
        if (k === '\n') { j = -1; break; }
        if (k === '[') cls = true;
        else if (k === ']') cls = false;
        else if (k === '/' && !cls) break;
      }
      if (j > 0 && j < n) {
        let e = j + 1;
        while (e < n && /[a-z]/i.test(text[e])) e++;
        emit(text.slice(i, e)); i = e; continue;
      }
    }
    if (c === '\\' && i + 1 < n) {
      if (text[i + 1] === '\n' && fam.ws === 'lines') { i += 2; ln++; lines[ln] = ''; pending = true; continue; } // a line continuation
      if (text[i + 1] === '\n') { emit('\\'); i++; continue; }
      emit(text.slice(i, i + 2)); i += 2; continue;
    }
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c) && depth > 0) depth--;
    emit(c); i++;
  }
  return { fp: fp.replace(/\n+$/, ''), lines: lines.map((l) => l || '') };
}

// The normalised code of a file's text, or null when the file is not code.
export const codeText = (text, file) => scanCode(text, file)?.fp ?? null;

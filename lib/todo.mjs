// specdoctor to-do lists: open work as dated files of tick boxes, counted by the tool, so a state file only needs to point at them.
// One file per piece of work in <docs>/todo/ (next to the pages root), named YYYY-MM-DD-what.md. An item that waits on the human
// starts with their name ("- [ ] Paul: pick a colour"; specdoc.json "human") or with "human:".

import fs from 'node:fs';
import path from 'node:path';
import { slash, git } from '../specdoc.mjs';

export const TODO_SHOWN = 6; // lists named at session start; the rest are counted
const ITEM = /^\s*[-*+]\s+\[([ xX])\]\s+(.+?)\s*$/;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const todoDir = (root) => path.join(path.dirname(path.resolve(root)), 'todo');

// The items of one list: [{ line, done, who: 'human' | null, text }]. Boxes inside code fences are examples, not items.
export function todoItems(text, human = '') {
  const names = ['human', ...(human ? [human] : [])].map(escapeRe).join('|');
  const mine = new RegExp(`^(?:\\*\\*)?(?:${names})(?::\\*\\*|\\*\\*:|:)\\s*(.+)$`, 'i');
  const out = [];
  let fence = null;
  String(text).split(/\r?\n/).forEach((l, i) => {
    const f = l.match(/^\s*(```|~~~)/);
    if (f) { fence = fence === null ? f[1] : fence === f[1] ? null : fence; return; }
    const m = fence === null && l.match(ITEM);
    if (!m) return;
    const h = m[2].match(mine);
    out.push({ line: i + 1, done: m[1] !== ' ', who: h ? 'human' : null, text: h ? h[1] : m[2] });
  });
  return out;
}

// Whole days since the list last changed: its last commit, or the file's own time when it has uncommitted changes (or no git).
function idleDays(projectRoot, rel, abs, now) {
  const dirty = git(projectRoot, 'status', '--porcelain', '--', rel);
  const at = dirty === '' ? Number((git(projectRoot, 'log', '-n1', '--format=%ct', '--', rel) || '').trim()) * 1000 : 0;
  return Math.max(0, Math.floor((now - (at || fs.statSync(abs).mtimeMs)) / 86400000));
}

// Every list, oldest first: { id, file, title, date, items, done, total, waiting, finished, idle }.
export function readTodos(root, projectRoot, config = {}, { now = Date.now() } = {}) {
  const dir = todoDir(root);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md').sort().map((f) => {
    const abs = path.join(dir, f);
    const text = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
    const id = f.slice(0, -3);
    const items = todoItems(text, config.human);
    const done = items.filter((i) => i.done).length;
    const rel = slash(path.relative(projectRoot, abs));
    return {
      id, file: rel, title: (text.match(/^#\s+(.+?)\s*$/m) || [])[1] || id, date: (id.match(/^\d{4}-\d{2}-\d{2}(?=-)/) || [])[0] || null,
      items, done, total: items.length, waiting: items.filter((i) => !i.done && i.who).length,
      finished: items.length > 0 && done === items.length, idle: idleDays(projectRoot, rel, abs, now),
    };
  });
}

const whoName = (config) => config.human || 'the human';
export const todoLine = (t, config = {}) => `${t.title}${t.date ? ` (${t.date})` : ''}: ${t.finished ? 'finished' : 'incomplete'}, ${t.done}/${t.total} done${t.waiting ? `, ${t.waiting} waiting on ${whoName(config)}` : ''}${t.idle ? `, untouched ${t.idle} day${t.idle === 1 ? '' : 's'}` : ''} -> ${t.file}`;

// `specdoc todo`: a line per list, then everything waiting on the human as one numbered list.
export function todoText(todos, config = {}) {
  if (!todos.length) return ['no to-do lists'];
  const out = todos.map((t) => todoLine(t, config));
  const waiting = todos.flatMap((t) => t.items.filter((i) => !i.done && i.who).map((i) => ({ t, i })));
  if (waiting.length) out.push('', `Waiting on ${whoName(config)}:`, ...waiting.map(({ t, i }, n) => `${n + 1}. ${i.text} [${t.title}, ${t.file}:${i.line}]`));
  return out;
}

// The session-start lines: unfinished lists, newest first, held to TODO_SHOWN. '' when there are none.
export function todoBrief(todos, config = {}, tool = 'specdoc') {
  const open = todos.filter((t) => !t.finished).reverse();
  if (!open.length) return '';
  const more = open.length - TODO_SHOWN;
  return ['', `To-do lists (\`${tool} todo\` lists what waits on ${whoName(config)}):`, ...open.slice(0, TODO_SHOWN).map((t) => `- ${todoLine(t, config)}`),
    ...(more > 0 ? [`- and ${more} more`] : [])].join('\n') + '\n';
}

// What `check` warns about: [{ file, msg }].
export const todoProblems = (todos) => todos.flatMap((t) => [
  ...(t.date ? [] : [{ file: t.file, msg: 'to-do list name has no date (name it YYYY-MM-DD-what.md)' }]),
  ...(t.total ? [] : [{ file: t.file, msg: 'to-do list has no tick boxes ("- [ ] item")' }]),
  ...(t.finished ? [{ file: t.file, msg: `to-do list is finished (${t.done}/${t.total}): move anything lasting to its page, then delete the file (git keeps it)` }] : []),
]);

// To-do lists: counting, who waits, the command, check's warnings and the hooks. Every fixture is a fresh temp dir.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { todoItems, readTodos, todoBrief, TODO_SHOWN } from './lib/todo.mjs';

const TOOL = path.join(path.dirname(fileURLToPath(import.meta.url)), 'specdoc.mjs');
function proj(t, files, config = { human: 'Sam' }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoctor-todo-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
  fs.mkdirSync(path.join(dir, '.git'));
  put('docs/pages/specdoc.json', JSON.stringify(config));
  put('docs/pages/one.md', '---\nid: one\ntitle: One\nstatus: planned\nsummary: One thing.\n---\nText.\n');
  for (const [k, v] of Object.entries(files)) put(k, v);
  const run = (args, input) => { const r = spawnSync(process.execPath, [TOOL, ...args], { cwd: dir, encoding: 'utf8', input }); return { code: r.status, out: r.stdout, err: r.stderr }; };
  return { dir, put, run };
}
const RUN = '# Overnight run\n- [x] Draw props\n- [X] Paul picked\n- [ ] Watch the render\n- [ ] Sam: pick a title\n- [ ] **Sam:** and a colour\n- [ ] human: say when\n';

test('items: ticks, who waits (name, bold, human:), fences and plain bullets ignored', () => {
  const i = todoItems(`${RUN}- not a box\n\`\`\`\n- [ ] Sam: an example\n\`\`\`\n  * [ ] nested\n`, 'Sam');
  assert.equal(i.length, 7);
  assert.deepEqual(i.filter((x) => x.who).map((x) => x.text), ['pick a title', 'and a colour', 'say when']);
  assert.equal(todoItems('- [ ] Samantha: no\n- [ ] Sam picks\n', 'Sam').filter((x) => x.who).length, 0);
  assert.equal(todoItems('- [ ] a.c: x\n- [ ] abc: x\n', 'a.c').filter((x) => x.who).length, 1, 'a name is text, not a pattern');
});

test('todo: a line per list, then one numbered list of what waits on the human', (t) => {
  const p = proj(t, { 'docs/todo/2026-11-19-overnight-run.md': RUN, 'docs/todo/2026-11-20-b.md': '# B\r\n- [ ] Sam: choose\r\n' });
  const r = p.run(['todo']);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^Overnight run \(2026-11-19\): incomplete, 2\/6 done, 3 waiting on Sam -> docs\/todo\/2026-11-19-overnight-run\.md$/m);
  assert.match(r.out, /^Waiting on Sam:\n1\. pick a title \[Overnight run, docs\/todo\/2026-11-19-overnight-run\.md:5\]/m);
  assert.match(r.out, /^4\. choose \[B, /m);
  assert.equal(JSON.parse(p.run(['todo', '--json']).out)[0].waiting, 3);
  assert.equal(proj(t, {}).run(['todo']).out, 'no to-do lists\n');
});

test('check warns about finished, undated and empty lists, and stays green', (t) => {
  const p = proj(t, { 'docs/todo/2026-11-19-a.md': '- [x] a\n', 'docs/todo/later.md': '- [ ] a\n', 'docs/todo/2026-11-20-c.md': 'words\n' });
  const r = p.run(['check']);
  assert.equal(r.code, 0);
  assert.match(r.out, /WARN docs\/todo\/2026-11-19-a\.md: to-do list is finished \(1\/1\)/);
  assert.match(r.out, /WARN docs\/todo\/later\.md: to-do list name has no date/);
  assert.match(r.out, /WARN docs\/todo\/2026-11-20-c\.md: to-do list has no tick boxes/);
  assert.match(proj(t, {}, { human: 3 }).run(['check']).err, /human must be a name/);
});

test('hooks: session start names open lists; stop says once that a list is finished', (t) => {
  const p = proj(t, { 'docs/todo/2026-11-19-open.md': RUN, 'docs/todo/2026-11-20-done.md': '# Done one\n- [x] a\n' });
  const session_id = `todo-${process.pid}-${Date.now()}`;
  const hook = (e) => { const o = p.run(['hook', e], JSON.stringify({ session_id, cwd: p.dir })).out; return o ? JSON.parse(o) : null; };
  const ctx = hook('session-start').hookSpecificOutput.additionalContext;
  assert.match(ctx, /- Overnight run \(2026-11-19\): incomplete, 2\/6 done/);
  assert.doesNotMatch(ctx, /Done one/);
  const s = hook('stop');
  assert.equal(s.decision, 'block');
  assert.match(s.reason, /finished to-do lists: docs\/todo\/2026-11-20-done\.md \(1\/1\)/);
  assert.equal(hook('stop'), null);
});

test('session start is held to a few lists, newest first; idle days come from the file time without git', (t) => {
  const files = Object.fromEntries(Array.from({ length: TODO_SHOWN + 3 }, (_, i) => [`docs/todo/2026-11-0${i + 1}-l.md`, '- [ ] x\n']));
  const p = proj(t, files);
  const todos = readTodos(path.join(p.dir, 'docs/pages'), p.dir, {}, { now: Date.now() + 3 * 86400000 + 1000 });
  assert.equal(todos[0].idle, 3);
  const b = todoBrief(todos).trim().split('\n');
  assert.equal(b.length, TODO_SHOWN + 2);
  assert.match(b[1], /2026-11-09/);
  assert.equal(b.at(-1), '- and 3 more');
});

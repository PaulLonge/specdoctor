// Tests for the v7 server side: the trail, the comments inbox (CLI and hook delivery), `specdoc serve` and changes.
// Run: node --test "*.test.mjs". Every fixture is a fresh temp dir; servers bind port 0 on 127.0.0.1.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mergeHooks } from './lib/hooks.mjs';
import { startServer } from './lib/serve.mjs';
import { trailAppend, readTrail, TRAIL_MAX, TRAIL_KEEP } from './lib/trail.mjs';
import { createThread, listThreads } from './lib/inbox.mjs';

const TOOL = path.join(path.dirname(fileURLToPath(import.meta.url)), 'specdoc.mjs');
const SRC = { 'src/ui/view.ts': 'export const MAX_ROWS = 50;\nexport function view() { return MAX_ROWS; }\n', 'src/db/query.ts': 'export const TIMEOUT_MS = 3000;\n' };

function proj(files = SRC) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoctor-v7-'));
  fs.mkdirSync(path.join(dir, '.git'));
  const put = (rel, text) => { const abs = path.join(dir, rel); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, text); };
  for (const [k, v] of Object.entries(files)) put(k, v);
  const page = (id, fields = {}, body = '') => {
    const f = { id, title: `Title ${id}`, status: 'built', summary: `Summary of ${id}.`, ...fields };
    put(`docs/pages/${id}.md`, `---\n${Object.entries(f).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n${body}\n`);
  };
  const run = (args, input) => {
    const r = spawnSync(process.execPath, [TOOL, ...args], { cwd: dir, encoding: 'utf8', input });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  const session = `s-${path.basename(dir)}`;
  const hook = (event, input = {}, sid = session) => {
    const r = run(['hook', event], JSON.stringify({ session_id: sid, cwd: dir, ...input }));
    assert.equal(r.code, 0);
    return r.out.trim() ? JSON.parse(r.out) : null;
  };
  const read = (rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
  return { dir, put, page, run, hook, read, session, root: path.join(dir, 'docs/pages'), done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

// ---------- the trail ----------

test('trail: hooks append start, read, edit, owed, create, stop and stamp; each line is valid JSON with a time and session', () => {
  const p = proj();
  p.page('view', { code: '[src/ui/view.ts]' });
  p.run(['stamp', 'view']);
  p.hook('session-start');
  p.hook('post-tool', { tool_name: 'Read', tool_input: { file_path: 'src/ui/view.ts' } });
  p.put('src/ui/view.ts', SRC['src/ui/view.ts'].replace('= 50', '= 51')); // a code change: the page is owed
  p.hook('post-tool', { tool_name: 'Edit', tool_input: { file_path: 'src/ui/view.ts' } });
  p.hook('post-tool', { tool_name: 'Write', tool_input: { file_path: 'src/ui/new.ts' }, tool_response: { type: 'create' } });
  p.hook('stop');
  const lines = p.read('.specdoctor/trail.jsonl').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(lines.map((l) => l.kind), ['stamp', 'start', 'read', 'edit', 'owed', 'create', 'stop']);
  assert.equal(lines[0].session, null);
  assert.deepEqual(lines[0].pages, ['view']);
  assert.equal(lines[1].session, p.session);
  assert.match(lines[1].t, /^\d{4}-\d\d-\d\dT[\d:.]+Z$/);
  assert.deepEqual([lines[2].file, lines[2].pages], ['src/ui/view.ts', ['view']]);
  assert.deepEqual([lines[4].kind, lines[4].file, lines[4].pages], ['owed', 'src/ui/view.ts', ['view']]);
  assert.equal(lines[5].file, 'src/ui/new.ts');
  p.done();
});

test('trail: over 2000 lines it keeps the last 1000; an append is fast and never throws', () => {
  const p = proj();
  const file = path.join(p.dir, '.specdoctor', 'trail.jsonl');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Array.from({ length: TRAIL_MAX + 100 }, (_, i) => JSON.stringify({ t: 'x', session: 's', kind: 'read', file: `f${i}.ts` })).join('\n') + '\n');
  trailAppend(p.dir, { session: 's', kind: 'edit', file: 'last.ts' });
  const lines = readTrail(p.dir);
  assert.equal(lines.length, TRAIL_KEEP);
  assert.equal(lines.at(-1).file, 'last.ts');
  assert.equal(lines[0].file, `f${TRAIL_MAX + 100 - (TRAIL_KEEP - 1)}.ts`);
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 20; i++) trailAppend(p.dir, { session: 's', kind: 'read', file: 'a.ts' });
  // 20 ms, not 5: the suite runs its files in parallel and a loaded machine missed 5 ms now and then (an append alone is ~1 ms)
  assert.ok(Number(process.hrtime.bigint() - t0) / 1e6 / 20 < 20, 'under 20 ms an append');
  assert.equal(trailAppend('\0not/a/dir', { kind: 'read' }), null, 'a bad path is a null, not a throw');
  p.done();
});

// ---------- the inbox ----------

test('comments: comment, comments, answer, close; bad targets are usage errors; -- lets text start with a dash', () => {
  const p = proj();
  p.page('view', { code: '[src/ui/view.ts]' });
  assert.equal(p.run(['comment', 'nope', 'hello']).code, 2);
  assert.equal(p.run(['comment', 'area:nope', 'hello']).code, 2);
  assert.equal(p.run(['comment', 'view']).code, 2, 'text is required');
  const made = p.run(['comment', 'view', 'why', 'is', 'MAX_ROWS', '50?']);
  assert.equal(made.code, 0);
  const id = /comment (\S+) on page view/.exec(made.out)[1];
  assert.match(id, /^\d{14}-[0-9a-f]{6}$/);
  p.run(['comment', 'area:ui', '--', '-- dashes ok']);
  p.run(['comment', 'file:src/db/query.ts', 'timeout?']);
  p.run(['comment', 'project', 'overall']);
  const open = JSON.parse(p.run(['comments', '--json']).out);
  assert.deepEqual(open.map((t) => `${t.target.kind}:${t.target.id}`), ['page:view', 'area:ui', 'file:src/db/query.ts', 'project:project']);
  const t = open[0];
  assert.deepEqual([t.text, t.by, t.status, t.delivered, t.answers], ['why is MAX_ROWS 50?', 'you', 'open', [], []]);
  assert.equal(open[1].text, '-- dashes ok');
  assert.equal(p.run(['answer', id, 'Because', 'it fits one screen.']).code, 0);
  const after = JSON.parse(p.run(['comments', '--all', '--json']).out).find((x) => x.id === id);
  assert.equal(after.status, 'answered');
  assert.equal(after.answers[0].by, 'claude');
  assert.equal(after.answers[0].text, 'Because it fits one screen.');
  assert.ok(!JSON.parse(p.run(['comments', '--json']).out).some((x) => x.id === id), 'answered threads are not open');
  assert.match(p.run(['comments', '--all']).out, /answered {2}page view[^\n]*\n {4}claude: Because it fits/);
  assert.equal(p.run(['close', open[2].id]).code, 0);
  assert.equal(JSON.parse(p.run(['comments', '--all', '--json']).out).find((x) => x.id === open[2].id).status, 'closed');
  assert.equal(p.run(['answer', 'nonesuch', 'x']).code, 2);
  p.done();
});

test('comments: hooks deliver an open comment once per session (PostToolUse and UserPromptSubmit); Stop owes it until answered', () => {
  const p = proj();
  p.page('view', { code: '[src/ui/view.ts]' });
  p.run(['stamp', 'view']);
  const id = /comment (\S+) on/.exec(p.run(['comment', 'view', 'check the row cap']).out)[1];
  const read = p.hook('post-tool', { tool_name: 'Read', tool_input: { file_path: 'src/db/query.ts' } });
  const ctx = read.hookSpecificOutput.additionalContext;
  assert.match(ctx, new RegExp(`specdoctor: the user commented on page view: "check the row cap" — reply with \`[^\`]*answer ${id} "\\.\\.\\."\` \\(or act on it, then answer\\)\\.`));
  assert.equal(p.hook('post-tool', { tool_name: 'Read', tool_input: { file_path: 'src/db/query.ts' } }), null, 'delivered once');
  assert.equal(p.hook('user-prompt', { prompt: 'hi' }), null, 'and not again at the next prompt');
  assert.deepEqual(JSON.parse(p.run(['comments', '--json']).out)[0].delivered, [p.session]);
  assert.ok(readTrail(p.dir).some((e) => e.kind === 'comment' && e.session === p.session && e.pages?.[0] === 'view'));
  const other = p.hook('user-prompt', { prompt: 'hi' }, 'another-session');
  assert.equal(other.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
  assert.match(other.hookSpecificOutput.additionalContext, /the user commented on page view/);
  const s1 = p.hook('stop');
  assert.equal(s1.decision, 'block');
  assert.match(s1.reason, new RegExp(`comment ${id} on page view is still unanswered`));
  assert.equal(p.hook('stop'), null, 'reported once, never blocks twice');
  p.run(['answer', id, 'done']);
  assert.equal(p.hook('stop', {}, 'another-session'), null, 'answered: nothing owed');
  p.done();
});

test('init --hooks adds UserPromptSubmit and `hook user-prompt` is wired; mergeHooks replaces it, not duplicates', () => {
  const p = proj();
  p.page('view', {});
  p.run(['init', '--hooks']);
  const s = JSON.parse(p.read('.claude/settings.json'));
  assert.match(s.hooks.UserPromptSubmit[0].hooks[0].command, /hook user-prompt$/);
  assert.equal(JSON.parse(mergeHooks(p.read('.claude/settings.json'), 'node specdoc.mjs')).hooks.UserPromptSubmit.length, 1);
  assert.match(p.run(['--help']).out, /serve \[--port N\] \[--open\]/);
  p.done();
});

// ---------- serve ----------

function raw(port, { method = 'GET', url = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: url, headers: { ...(body !== undefined ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } : {}), ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}
const call = async (s, method, url, obj, headers) => {
  const r = await raw(s.port, { method, url, headers, body: obj === undefined ? undefined : JSON.stringify(obj) });
  let json = null;
  try { json = JSON.parse(r.text); } catch { /* html */ }
  return { ...r, json };
};

// Opens /events; waits(name, test) resolves with the first matching event's parsed data.
function events(port) {
  const seen = [];
  const waiters = [];
  let buf = '';
  const req = http.get({ host: '127.0.0.1', port, path: '/events' }, (res) => {
    res.setEncoding('utf8');
    res.on('data', (c) => {
      buf += c;
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, i); buf = buf.slice(i + 2);
        const name = /^event: (.*)$/m.exec(block)?.[1];
        const data = /^data: (.*)$/m.exec(block)?.[1];
        if (!name) continue;
        const ev = { name, data: JSON.parse(data) };
        seen.push(ev);
        for (const w of [...waiters]) if (w.name === ev.name && w.test(ev.data)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(ev.data); }
      }
    });
  });
  req.on('error', () => {});
  const wait = (name, test = () => true, ms = 8000) => {
    const old = seen.find((e) => e.name === name && test(e.data));
    if (old) return Promise.resolve(old.data);
    return new Promise((resolve, reject) => {
      const w = { name, test, resolve };
      waiters.push(w);
      setTimeout(() => { if (waiters.includes(w)) reject(new Error(`no "${name}" event in ${ms} ms (saw ${seen.map((e) => e.name).join(', ')})`)); }, ms).unref();
    });
  };
  return { wait, seen, close: () => req.destroy() };
}

const up = (p, extra = {}) => startServer({ root: p.root, projectRoot: p.dir, port: 0, debounceMs: 60, io: { stdout: { write() {} }, stderr: { write(s) { if (process.env.V7_DEBUG) process.stderr.write(s); } } }, ...extra });

test('serve: / is the map with live set, /api/data is the map JSON, serve.json is written and removed', async () => {
  const p = proj();
  p.page('view', { code: '[src/ui/view.ts]' });
  const s = await up(p);
  try {
    assert.deepEqual(JSON.parse(p.read('.specdoctor/serve.json')), { port: s.port, pid: process.pid });
    const page = await call(s, 'GET', '/');
    assert.equal(page.status, 200);
    assert.match(page.headers['content-type'], /text\/html/);
    const data = JSON.parse(/<script type="application\/json" id="data">(.*?)<\/script>/s.exec(page.text)[1]);
    assert.deepEqual(data.live, { api: '/api', events: '/events' });
    assert.ok(data.pages.some((x) => x.id === 'view'));
    const api = await call(s, 'GET', '/api/data');
    assert.equal(api.json.pages[0].id, 'view');
    assert.equal(api.json.live, undefined, '/api/data is the plain map data');
    assert.equal((await call(s, 'GET', '/nope')).status, 404);
    assert.equal((await call(s, 'GET', '/api/ask')).status, 405);
  } finally { await s.close(); }
  assert.ok(!fs.existsSync(path.join(p.dir, '.specdoctor', 'serve.json')), 'serve.json removed on exit');
  p.done();
});

test('serve: Host must be local, POST Origin must match, bodies over 64 KB and bad JSON are refused', async () => {
  const p = proj();
  p.page('view', {});
  const s = await up(p);
  try {
    assert.equal((await raw(s.port, { headers: { host: 'evil.example' } })).status, 403);
    assert.equal((await raw(s.port, { headers: { host: `localhost:${s.port}` } })).status, 200);
    const good = JSON.stringify({ target: 'view', text: 'ok' });
    assert.equal((await raw(s.port, { method: 'POST', url: '/api/comments', body: good, headers: { origin: 'http://evil.example' } })).status, 403);
    assert.equal((await raw(s.port, { method: 'POST', url: '/api/comments', body: good, headers: { origin: 'null' } })).status, 403);
    assert.equal((await raw(s.port, { method: 'POST', url: '/api/comments', body: good, headers: { origin: `http://127.0.0.1:${s.port}` } })).status, 201);
    assert.equal((await raw(s.port, { method: 'POST', url: '/api/comments', body: JSON.stringify({ target: 'view', text: 'x'.repeat(70000) }) })).status, 413);
    assert.equal((await raw(s.port, { method: 'POST', url: '/api/comments', body: '{nope' })).status, 400);
    assert.equal((await call(s, 'POST', '/api/comments', { target: 'ghost', text: 'x' })).status, 400);
    assert.equal((await call(s, 'POST', '/api/comments', { target: 'view', text: '  ' })).status, 400);
    assert.equal(listThreads(p.dir).length, 1, 'only the one good comment was written');
  } finally { await s.close(); }
  p.done();
});

test('serve: /events sends comments on connect and when the inbox changes; POST and close update it', async () => {
  const p = proj();
  p.page('view', {});
  const s = await up(p);
  const ev = events(s.port);
  try {
    assert.deepEqual(await ev.wait('comments'), []);
    const made = await call(s, 'POST', '/api/comments', { target: { kind: 'page', id: 'view' }, text: 'from the map' });
    assert.equal(made.status, 201);
    assert.deepEqual([made.json.target, made.json.text, made.json.by, made.json.status], [{ kind: 'page', id: 'view' }, 'from the map', 'you', 'open']);
    const list = await ev.wait('comments', (l) => l.length === 1);
    assert.equal(list[0].id, made.json.id);
    // a comment written by the CLI (another process) is picked up too
    const cli = /comment (\S+) on/.exec(p.run(['comment', 'area:ui', 'second']).out)[1];
    await ev.wait('comments', (l) => l.some((t) => t.id === cli));
    // an answer from the CLI shows as answered, still in the list
    p.run(['answer', made.json.id, 'ok']);
    await ev.wait('comments', (l) => l.find((t) => t.id === made.json.id)?.status === 'answered');
    assert.equal((await call(s, 'POST', `/api/comments/${made.json.id}/close`)).json.status, 'closed');
    await ev.wait('comments', (l) => !l.some((t) => t.id === made.json.id));
    assert.equal((await call(s, 'GET', '/api/comments')).json.length, 1);
    assert.equal((await call(s, 'GET', '/api/comments?all=1')).json.length, 2);
    assert.equal((await call(s, 'POST', '/api/comments/ghost/close')).status, 404);
  } finally { ev.close(); await s.close(); }
  p.done();
});

test('serve: a page or code change rebuilds and sends reload {generated}; ignored folders do not', async () => {
  const p = proj();
  p.page('view', { code: '[src/ui/view.ts]' });
  p.put('docs/pages/specdoc.json', JSON.stringify({ coverage: { src: ['src'], ignore: ['src/gen/**'] } }));
  const s = await up(p);
  const ev = events(s.port);
  try {
    await ev.wait('comments');
    const before = (await call(s, 'GET', '/api/data')).json.project.generated;
    fs.mkdirSync(path.join(p.dir, 'node_modules/x'), { recursive: true });
    fs.writeFileSync(path.join(p.dir, 'node_modules/x/a.js'), 'x');
    fs.mkdirSync(path.join(p.dir, 'src/gen'), { recursive: true });
    fs.writeFileSync(path.join(p.dir, 'src/gen/a.ts'), 'export const a = 1;\n');
    await new Promise((r) => setTimeout(r, 600));
    assert.equal(ev.seen.filter((e) => e.name === 'reload').length, 0, 'node_modules and coverage-ignored files do not rebuild');
    p.page('second', { summary: 'A second page.' });
    const r = await ev.wait('reload');
    assert.ok(r.generated && r.generated !== before);
    assert.ok((await call(s, 'GET', '/api/data')).json.pages.some((x) => x.id === 'second'), 'the served map has the new page');
    const code = ev.wait('reload', (d) => d.generated !== r.generated);
    p.put('src/ui/view.ts', 'export const MAX_ROWS = 51;\n');
    await code;
  } finally { ev.close(); await s.close(); }
  p.done();
});

test('serve: lines appended to the trail arrive as trail events (the line as written)', async () => {
  const p = proj();
  p.page('view', { code: '[src/ui/view.ts]' });
  p.run(['stamp', 'view']);
  const s = await up(p);
  const ev = events(s.port);
  try {
    await ev.wait('comments');
    p.put('src/ui/view.ts', SRC['src/ui/view.ts'].replace('= 50', '= 51')); // a code change: the page is owed
    p.hook('post-tool', { tool_name: 'Edit', tool_input: { file_path: 'src/ui/view.ts' } });
    const e = await ev.wait('trail', (d) => d.kind === 'edit');
    assert.deepEqual([e.file, e.pages, e.session], ['src/ui/view.ts', ['view'], p.session]);
    await ev.wait('trail', (d) => d.kind === 'owed');
    assert.equal((await call(s, 'GET', '/api/trail?limit=1')).json.length, 1);
  } finally { ev.close(); await s.close(); }
  p.done();
});

test('serve: /api/plan writes a planned page and reindexes; /api/needs adds a stamped link; both check clean', async () => {
  const p = proj();
  p.page('view', { code: '[src/ui/view.ts]', area: 'ui' });
  p.put('docs/pages/specdoc.json', JSON.stringify({ areas: { ui: 'src/ui', db: 'src/db' } }));
  p.run(['index']);
  const s = await up(p);
  const ev = events(s.port);
  try {
    await ev.wait('comments');
    const a = await call(s, 'POST', '/api/plan', { area: 'db', title: 'Paging: the [big] one', summary: 'Page through rows.' });
    assert.equal(a.status, 200);
    assert.equal(a.json.id, 'paging-the-big-one');
    const text = p.read('docs/pages/paging-the-big-one.md');
    assert.match(text, /^---\nid: paging-the-big-one\ntitle: "Paging: the \[big\] one"|^---\nid: paging-the-big-one\ntitle: Paging: the \[big\] one\nstatus: planned\nsummary: Page through rows\.\narea: db\n---/);
    assert.match(p.read('docs/pages/INDEX.md'), /paging-the-big-one/);
    assert.equal((await call(s, 'POST', '/api/plan', { area: 'db', title: 'Paging: the [big] one' })).json.id, 'paging-the-big-one-2', 'ids stay unique');
    assert.equal((await call(s, 'POST', '/api/plan', { area: 'nope', title: 'X' })).status, 400);
    assert.equal((await call(s, 'POST', '/api/plan', { area: 'db', title: '  ' })).status, 400);
    assert.ok((await call(s, 'GET', '/api/data')).json.pages.some((x) => x.id === 'paging-the-big-one' && x.status === 'planned' && x.areas.includes('db')), 'the served map already has it');

    const n = await call(s, 'POST', '/api/needs', { from: 'paging-the-big-one', to: 'view' });
    assert.deepEqual(n.json, { from: 'paging-the-big-one', to: 'view', added: true });
    assert.match(p.read('docs/pages/paging-the-big-one.md'), /\nlinks: \[view@[0-9a-f]{8}\]\n/);
    assert.equal((await call(s, 'POST', '/api/needs', { from: 'paging-the-big-one', to: 'view' })).json.added, false, 'idempotent');
    assert.equal((await call(s, 'POST', '/api/needs', { from: 'view', to: 'view' })).status, 400);
    assert.equal((await call(s, 'POST', '/api/needs', { from: 'view', to: 'ghost' })).status, 400);
    assert.ok((await call(s, 'GET', '/api/data')).json.pages.find((x) => x.id === 'paging-the-big-one').links.includes('view'));
  } finally { ev.close(); await s.close(); }
  const check = p.run(['check', '--json']);
  assert.equal(JSON.parse(check.out).errors.length, 0, check.out);
  p.done();
});

test('serve: /api/ask queues a comment when llm is off, and answers from the pages when llm is "api"', async () => {
  const p = proj();
  p.page('view', { code: '[src/ui/view.ts]' }, 'The row cap is 50.');
  const s = await up(p);
  try {
    const q = await call(s, 'POST', '/api/ask', { target: 'view', question: 'What is the row cap?' });
    assert.equal(q.status, 200);
    assert.deepEqual(Object.keys(q.json), ['queued']);
    const t = listThreads(p.dir).find((x) => x.id === q.json.queued);
    assert.deepEqual([t.target, t.text], [{ kind: 'page', id: 'view' }, 'What is the row cap?']);
  } finally { await s.close(); }

  const seenBodies = [];
  const fake = http.createServer((req, res) => {
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => { seenBodies.push(JSON.parse(b)); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ answer: 'It is 50.' }) }] })); });
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  const old = { url: process.env.ANTHROPIC_BASE_URL, key: process.env.SPECDOC_TEST_KEY };
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${fake.address().port}`;
  process.env.SPECDOC_TEST_KEY = 'test-key';
  p.put('docs/pages/specdoc.json', JSON.stringify({ llm: { route: 'api', model: 'test-model', keyEnv: 'SPECDOC_TEST_KEY' } }));
  const s2 = await up(p);
  try {
    const a = await call(s2, 'POST', '/api/ask', { target: 'view', question: 'What is the row cap?' });
    assert.deepEqual(a.json, { answer: 'It is 50.' });
    const prompt = seenBodies[0].messages[0].content;
    assert.match(prompt, /What is the row cap\?/);
    assert.match(prompt, /The row cap is 50\./, 'the pack of the page is the context');
    assert.equal(listThreads(p.dir).length, 1, 'no new thread on the api route');
    const bad = await call(s2, 'POST', '/api/ask', { target: 'ghost', question: 'x' });
    assert.equal(bad.status, 400);
  } finally {
    await s2.close(); fake.close();
    if (old.url === undefined) delete process.env.ANTHROPIC_BASE_URL; else process.env.ANTHROPIC_BASE_URL = old.url;
    delete process.env.SPECDOC_TEST_KEY;
  }
  p.done();
});

function git(dir, ...args) {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

test('changes: files vs the merge-base plus uncommitted, the pages claiming them, the pages edited', async () => {
  const p = proj();
  fs.rmSync(path.join(p.dir, '.git'), { recursive: true });
  p.page('view', { code: '[src/ui/view.ts]' });
  p.page('query', { code: '[src/db/query.ts]' });
  git(p.dir, 'init', '-q', '-b', 'main');
  git(p.dir, 'add', '-A');
  git(p.dir, 'commit', '-qm', 'base');
  git(p.dir, 'checkout', '-qb', 'feature');
  p.put('src/ui/view.ts', 'export const MAX_ROWS = 60;\n');
  p.page('view', { code: '[src/ui/view.ts]', summary: 'Changed summary.' });
  git(p.dir, 'commit', '-qam', 'work');
  p.put('src/db/query.ts', 'export const TIMEOUT_MS = 1;\n');
  p.put('src/db/extra.ts', 'export const x = 1;\n');
  const s = await up(p);
  try {
    const c = (await call(s, 'GET', '/api/changes')).json;
    assert.equal(c.base, 'main');
    assert.match(c.mergeBase, /^[0-9a-f]{7}$/);
    const by = Object.fromEntries(c.files.map((f) => [f.path, f]));
    assert.deepEqual([by['src/ui/view.ts'].status, by['src/ui/view.ts'].uncommitted], ['M', false]);
    assert.deepEqual([by['src/db/query.ts'].status, by['src/db/query.ts'].uncommitted], ['M', true]);
    assert.deepEqual([by['src/db/extra.ts'].status, by['src/db/extra.ts'].uncommitted], ['A', true]);
    assert.ok(!c.files.some((f) => f.path.startsWith('.specdoctor')));
    assert.deepEqual(c.claiming.map((x) => [x.id, x.files]).sort(), [['query', ['src/db/query.ts']], ['view', ['src/ui/view.ts']]]);
    assert.deepEqual(c.pagesEdited, [{ id: 'view', status: 'built' }]);
    const bad = (await call(s, 'GET', '/api/changes?base=nonesuch')).json;
    assert.match(bad.error, /unknown ref/);
    assert.deepEqual(bad.files, []);
    assert.match((await call(s, 'GET', '/api/changes?base=--output=x')).json.error, /unknown ref/);
  } finally { await s.close(); }
  p.done();
});

test('serve (CLI): starts on a free port, writes serve.json, serves the map, and the port retries upward when busy', async () => {
  const p = proj();
  p.page('view', {});
  const blocker = http.createServer();
  await new Promise((r) => blocker.listen(0, '127.0.0.1', r));
  const busy = blocker.address().port;
  const child = spawn(process.execPath, [TOOL, 'serve', '--port', String(busy)], { cwd: p.dir, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (c) => { out += c; });
  try {
    const file = path.join(p.dir, '.specdoctor', 'serve.json');
    // wait for both: serve.json written in full and the URL printed (they are not written in one step, so either may come first)
    let info = null;
    for (let i = 0; i < 150; i++) {
      try { info = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { info = null; }
      if (info && /http:\/\/127\.0\.0\.1:\d+\//.test(out)) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(info, 'serve.json written');
    assert.ok(info.port > busy && info.port <= busy + 10, `moved up from ${busy} to ${info.port}`);
    assert.equal(info.pid, child.pid);
    assert.match(out, new RegExp(`http://127\\.0\\.0\\.1:${info.port}/`));
    const r = await raw(info.port);
    assert.equal(r.status, 200);
    assert.match(r.text, /"live":\{"api":"\/api","events":"\/events"\}/);
  } finally {
    child.kill();
    await new Promise((r) => child.on('exit', r));
    blocker.close();
  }
  p.done();
});

test('serve: createThread feeds the same files the CLI reads (library and CLI agree)', () => {
  const p = proj();
  p.page('view', {});
  const t = createThread(p.dir, 'view', 'library comment');
  assert.ok(JSON.parse(p.run(['comments', '--json']).out).some((x) => x.id === t.id));
  p.done();
});

test('map: every tool command the map tells you to run is a real command', () => {
  const js = fs.readFileSync(path.join(path.dirname(TOOL), 'lib', 'map.js'), 'utf8');
  const named = [...js.matchAll(/D\.project\.tool \+ ' ([a-z-]+)/g)].map((m) => m[1]);
  assert.ok(named.length >= 3, 'found the commands the map names');
  const usage = spawnSync(process.execPath, [TOOL], { encoding: 'utf8' }).stderr;
  for (const c of new Set(named)) assert.match(usage, new RegExp(`^  ${c}\\b`, 'm'), `map.js names "${c}", which is not a command`);
});

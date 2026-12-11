// specdoctor v7: `specdoc serve`. The map, live, on this computer only (127.0.0.1). Node built-ins, no dependencies.
//   GET  /                      the map HTML (data carries live: { api: '/api', events: '/events' })
//   GET  /api/data              the map JSON (as `map --json`)
//   GET  /events                server-sent events: reload {generated}, trail <line>, comments [threads]
//   GET  /api/comments[?all=1]  threads (open + answered; all adds closed)     POST /api/comments {target, text}
//   POST /api/comments/<id>/close
//   POST /api/ask {target, question}        -> {answer} (llm "api") or {queued: id} (a comment thread)
//   POST /api/plan {area, title, summary}   -> {id}      a planned page, then `index`
//   POST /api/needs {from, to}              -> {from, to, added}   to joins from's links:, then `index`
//   GET  /api/changes[?base=<ref>]          files changed on this branch, the pages claiming them, the pages edited
//   GET  /api/trail[?limit=N]               the last events of .specdoctor/trail.jsonl
// Writes go through the page format and the `index` command; every POST checks Host and Origin and is capped at 64 KB.

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadConfig, loadPages, slash, isOutside, globRe, renderPack, stampsOf, main as runCli, UsageError } from '../specdoc.mjs';
import { projectModel, claimsOf } from './project.mjs';
import { overview, areaSummaries } from './overview.mjs';
import { mapData, renderMap, SKINS } from './map.mjs';
import { askJson } from './llm.mjs';
import { createThread, closeThread, listThreads, parseTarget } from './inbox.mjs';
import { trailFile, readTrail } from './trail.mjs';
import { changesAgainst } from './changes.mjs';

const BODY_MAX = 64 * 1024;
const LIVE = { api: '/api', events: '/events' };
const HEARTBEAT_MS = 25000;
const POLL_MS = 1000;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const quiet = { stdout: { write() {} }, stderr: { write() {} } };

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

const hostName = (host) => String(host || '').toLowerCase().replace(/:\d+$/, '');
const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^\x00-\x7f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
const headerValue = (s) => { const v = String(s).replace(/\s+/g, ' ').trim(); return v.startsWith('[') ? `"${v.replace(/"/g, "'")}"` : v; };

// Adds `entry` to the `key:` list of a page's header in place (only that line changes; line endings kept). Returns false when
// it was already there.
function addToHeaderList(p, key, entry, target) {
  const raw = fs.readFileSync(p.abs, 'utf8');
  const parts = raw.split(/(?<=\n)/);
  let at = -1, close = -1;
  for (let i = 1; i < parts.length && close < 0; i++) {
    const line = parts[i].replace(/\r?\n$/, '');
    if (line.trim() === '---') close = i;
    else if (new RegExp(`^${key}\\s*:`).test(line)) at = i;
  }
  if (!/^---\s*$/.test(parts[0] || '') || close < 0) throw new HttpError(400, `${p.file} has no header to edit`);
  const eol = (at >= 0 ? /\r?\n$/.exec(parts[at])?.[0] : null) ?? (raw.includes('\r\n') ? '\r\n' : '\n');
  const m = at >= 0 ? new RegExp(`^(${key}\\s*:\\s*)(.*?)\\s*$`).exec(parts[at].replace(/\r?\n$/, '')) : null;
  const inner = m ? (m[2].startsWith('[') && m[2].endsWith(']') ? m[2].slice(1, -1) : m[2]) : '';
  const list = inner.split(',').map((s) => s.trim()).filter(Boolean);
  if (list.some((x) => x.replace(/@[0-9a-f]{8}$/, '') === target)) return false;
  list.push(entry);
  const line = `${m ? m[1] : `${key}: `}[${list.join(', ')}]${eol}`;
  if (at >= 0) parts[at] = line; else parts.splice(close, 0, line);
  fs.writeFileSync(p.abs, parts.join(''));
  return true;
}

// The pages an "ask" answers from, as one markdown pack (capped).
function contextFor(target, cur, tool) {
  const { byId, model } = cur;
  const pack = (ids) => renderPack(byId, ids, { depth: ids.length === 1 ? 1 : 0 }).text;
  let text;
  if (target.kind === 'page') {
    if (!byId.has(target.id)) throw new HttpError(400, `no page "${target.id}"`);
    text = pack([target.id]);
  } else if (target.kind === 'area') {
    const s = areaSummaries(model).find((x) => x.area.name === target.id);
    if (!s) throw new HttpError(400, `no area "${target.id}"`);
    const ids = s.pages.filter((p) => p.complete && p.id).map((p) => p.id);
    text = ids.length ? pack(ids) : `(no pages in area ${target.id}; it holds ${s.files.length} files)`;
  } else if (target.kind === 'file') {
    const ids = [...new Set(claimsOf(target.id, model.claims).map((c) => c.page.id))];
    text = ids.length ? pack(ids) : `(no page claims ${target.id})`;
  } else text = overview(model, byId, { tool }).text;
  return text.length > 60000 ? `${text.slice(0, 60000)}\n\n(cut here: the pages are longer than this)` : text;
}

export async function startServer({ root, projectRoot, port = 4317, tool = 'specdoc', open = false, io = process, signals = false, debounceMs = 400 }) {
  const stateDir = path.join(projectRoot, '.specdoctor');
  const serveFile = path.join(stateDir, 'serve.json');
  fs.mkdirSync(stateDir, { recursive: true });
  const rootRel = slash(path.relative(projectRoot, root));
  const log = (s) => { try { io.stderr.write(s + '\n'); } catch { /* closed */ } };

  // ----- the model: built once, rebuilt (debounced) when pages or code change -----
  let cur = null;
  function build() {
    const config = loadConfig(root);
    const { pages, byId } = loadPages(root);
    const model = projectModel(root, projectRoot, config, pages);
    const data = mapData(model, byId, { tool });
    const skin = SKINS[config.map.skin] ? config.map.skin : 'paper';
    if (config.map.skin && !SKINS[config.map.skin]) log(`warning: unknown skin "${config.map.skin}" (skins: ${Object.keys(SKINS).join(', ')}); using paper`);
    return { config, pages, byId, model, data, html: renderMap({ ...data, live: LIVE }, { skin }) };
  }
  cur = build();

  const clients = new Set();
  const send = (res, event, data) => { try { res.write(`event: ${event}\ndata: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`); } catch { clients.delete(res); } };
  const broadcast = (event, data) => { for (const c of clients) send(c, event, data); };
  const commentList = () => listThreads(projectRoot, ['open', 'answered']);

  // build() is synchronous, so rebuilds never overlap; one asked for while another runs is simply run after it.
  let running = false, again = false;
  async function rebuild() {
    if (running) { again = true; return; }
    running = true;
    try {
      do {
        again = false;
        try { cur = build(); broadcast('reload', { generated: cur.data.project.generated }); } catch (e) { log(`specdoc serve: rebuild failed (${e.message}); keeping the last map`); }
      } while (again);
    } finally { running = false; }
  }
  let timer = null;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(() => { timer = null; rebuild(); }, debounceMs); };

  // ----- watching: code and pages (debounced rebuild), the trail and the inbox (tailed) -----
  const ignoreGlobs = (cur.config.coverage?.ignore || []).map(globRe);
  const ignoreDirs = cur.config.mapIgnore || [];
  const ignored = (rel) => {
    const r = rel.split(path.sep).join('/');
    return r.split('/').some((s) => s.startsWith('.') || s === 'node_modules') || ignoreGlobs.some((re) => re.test(r) || re.test(`${r}/`)) || ignoreDirs.some((d) => r === d || r.startsWith(`${d.replace(/\/$/, '')}/`));
  };
  const watchers = [];
  const watch = (dir, onChange) => {
    try { const w = fs.watch(dir, { recursive: true, persistent: false }, (_e, name) => onChange(name ? String(name) : '')); w.on('error', () => {}); watchers.push(w); } catch (e) { log(`specdoc serve: cannot watch ${dir} (${e.message})`); }
  };
  // A folder's own entry (Windows reports one for the parent of every change) says nothing: the file inside has its own event.
  const isDir = (rel) => { try { return fs.statSync(path.join(projectRoot, rel)).isDirectory(); } catch { return false; } };
  watch(projectRoot, (name) => { if (name && !ignored(name) && !isDir(name)) schedule(); });
  if (isOutside(projectRoot, root)) watch(root, (name) => { if (!name || !name.startsWith('.')) schedule(); });

  let trailPos = 0, trailRest = Buffer.alloc(0);
  try { trailPos = fs.statSync(trailFile(projectRoot)).size; } catch { /* no trail yet */ }
  function pollTrail() {
    let size;
    try { size = fs.statSync(trailFile(projectRoot)).size; } catch { trailPos = 0; trailRest = Buffer.alloc(0); return; }
    if (size < trailPos) { trailPos = size; trailRest = Buffer.alloc(0); return; } // capped: the file was cut
    if (size === trailPos) return;
    let buf;
    try {
      const fd = fs.openSync(trailFile(projectRoot), 'r');
      try { buf = Buffer.alloc(size - trailPos); fs.readSync(fd, buf, 0, buf.length, trailPos); } finally { fs.closeSync(fd); }
    } catch { return; }
    trailPos = size;
    let all = Buffer.concat([trailRest, buf]);
    const end = all.lastIndexOf(10);
    if (end < 0) { trailRest = all; return; }
    trailRest = all.subarray(end + 1);
    for (const line of all.subarray(0, end).toString('utf8').split('\n')) {
      if (!line.trim()) continue;
      try { JSON.parse(line); } catch { continue; }
      broadcast('trail', line);
    }
  }
  const inboxSig = () => {
    const dir = path.join(stateDir, 'inbox');
    try { return fs.readdirSync(dir).sort().map((n) => { const s = fs.statSync(path.join(dir, n)); return `${n}:${s.size}:${s.mtimeMs}`; }).join('|'); } catch { return ''; }
  };
  let lastInbox = inboxSig();
  function pollInbox() {
    const sig = inboxSig();
    if (sig === lastInbox) return;
    lastInbox = sig;
    broadcast('comments', commentList());
  }
  const poll = () => { pollTrail(); pollInbox(); };
  let pollSoon = null;
  watch(stateDir, (name) => { if (/^(trail\.jsonl|inbox)/.test(name.replace(/\\/g, '/'))) { clearTimeout(pollSoon); pollSoon = setTimeout(poll, 30); } });
  const pollTimer = setInterval(poll, POLL_MS);
  const beat = setInterval(() => { for (const c of clients) { try { c.write(': heartbeat\n\n'); } catch { clients.delete(c); } } }, HEARTBEAT_MS);
  pollTimer.unref(); beat.unref();

  // ----- HTTP -----
  const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  const readBody = (req) => new Promise((resolve, reject) => {
    const chunks = [];
    let n = 0;
    let over = false;
    req.on('data', (c) => { n += c.length; if (n > BODY_MAX) { if (!over) { over = true; chunks.length = 0; reject(new HttpError(413, 'body over 64 KB')); } } else if (!over) chunks.push(c); });
    req.on('end', () => {
      if (over) return;
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) return resolve({});
      try { const v = JSON.parse(text); resolve(v && typeof v === 'object' && !Array.isArray(v) ? v : (() => { throw new Error('not an object'); })()); } catch { reject(new HttpError(400, 'body must be a JSON object')); }
    });
    req.on('error', reject);
  });
  const str = (v, name, max = 10000, required = true) => {
    const s = typeof v === 'string' ? v.trim() : '';
    if (required && !s) throw new HttpError(400, `${name} is required`);
    if (s.length > max) throw new HttpError(400, `${name} is over ${max} characters`);
    return s;
  };
  const target = (spec) => {
    let t;
    try { t = parseTarget(spec); } catch (e) { throw new HttpError(400, e.message); }
    if (t.kind === 'page' && !cur.byId.has(t.id)) throw new HttpError(400, `no page "${t.id}"`);
    if (t.kind === 'area' && !cur.model.areas.some((a) => a.name === t.id)) throw new HttpError(400, `no area "${t.id}"`);
    return t;
  };
  const reindex = () => runCli(['index', '--root', root, '--project', projectRoot], quiet);

  async function route(req, res, u) {
    const p = u.pathname, m = req.method;
    if (m === 'GET' && (p === '/' || p === '/index.html')) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); return res.end(cur.html); }
    if (m === 'GET' && p === '/api/data') return json(res, 200, cur.data);
    if (m === 'GET' && p === '/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
      res.write(`retry: 2000\n: connected\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
      send(res, 'comments', commentList());
      return undefined;
    }
    if (m === 'GET' && p === '/api/comments') return json(res, 200, u.searchParams.get('all') ? listThreads(projectRoot) : commentList());
    if (m === 'GET' && p === '/api/trail') return json(res, 200, readTrail(projectRoot, Math.min(1000, Number(u.searchParams.get('limit')) || 200)));
    if (m === 'GET' && p === '/api/changes') return json(res, 200, changesAgainst(cur.model, u.searchParams.get('base') || null));
    if (m === 'POST' && p === '/api/comments') {
      const b = await readBody(req);
      const t = createThread(projectRoot, target(b.target), str(b.text, 'text'));
      pollInbox();
      return json(res, 201, t);
    }
    const close = /^\/api\/comments\/([\w-]+)\/close$/.exec(p);
    if (m === 'POST' && close) {
      await readBody(req);
      let t;
      try { t = closeThread(projectRoot, close[1]); } catch (e) { throw new HttpError(404, e.message); }
      pollInbox();
      return json(res, 200, t);
    }
    if (m === 'POST' && p === '/api/ask') {
      const b = await readBody(req);
      const t = target(b.target);
      const question = str(b.question, 'question', 4000);
      if (cur.config.llm.route === 'api') {
        const prompt = ['Answer the question from these design pages only. Be plain and brief. If the pages do not say, say so; do not guess.', '', `Question: ${question}`, '', '--- pages ---', contextFor(t, cur, tool)].join('\n');
        try { const r = await askJson(cur.config.llm, prompt, { type: 'object', additionalProperties: false, required: ['answer'], properties: { answer: { type: 'string' } } }, { maxTokens: 4000 }); return json(res, 200, { answer: String(r.answer) }); } catch (e) { throw new HttpError(502, e.message); }
      }
      const q = createThread(projectRoot, t, question);
      pollInbox();
      return json(res, 200, { queued: q.id });
    }
    if (m === 'POST' && p === '/api/plan') {
      const b = await readBody(req);
      const title = str(b.title, 'title', 200);
      const summary = str(b.summary, 'summary', 500, false) || `Planned: ${title}`;
      const area = str(b.area, 'area', 80, false);
      if (area && !cur.model.areas.some((a) => a.name === area)) throw new HttpError(400, `no area "${area}"`);
      const fresh = loadPages(root);
      const base = slug(title) || 'page';
      let id = base;
      for (let n = 2; fresh.byId.has(id) || fs.existsSync(path.join(root, `${id}.md`)); n++) id = `${base}-${n}`;
      const lines = ['---', `id: ${id}`, `title: ${headerValue(title)}`, 'status: planned', `summary: ${headerValue(summary)}`, ...(area && cur.config.areas ? [`area: ${area}`] : []), '---',
        'Planned from the map. Say what it is for and how it will work before building it.', ''];
      fs.writeFileSync(path.join(root, `${id}.md`), lines.join('\n'));
      reindex();
      await rebuild();
      return json(res, 200, { id });
    }
    if (m === 'POST' && p === '/api/needs') {
      const b = await readBody(req);
      const from = str(b.from, 'from', 200), to = str(b.to, 'to', 200);
      const fresh = loadPages(root);
      if (!fresh.byId.has(from)) throw new HttpError(400, `no page "${from}"`);
      if (!fresh.byId.has(to)) throw new HttpError(400, `no page "${to}"`);
      if (from === to) throw new HttpError(400, 'a page cannot need itself');
      const [s] = stampsOf('links', to, fresh.byId, projectRoot);
      const added = addToHeaderList(fresh.byId.get(from), 'links', s ? `${to}@${s}` : to, to);
      if (added) { reindex(); await rebuild(); }
      return json(res, 200, { from, to, added });
    }
    const known = ['/', '/index.html', '/api/data', '/events', '/api/comments', '/api/trail', '/api/changes', '/api/ask', '/api/plan', '/api/needs'];
    if (known.includes(p) || close || /^\/api\/comments\/[\w-]+\/close$/.test(p)) throw new HttpError(405, 'method not allowed');
    throw new HttpError(404, 'not found');
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (!LOCAL_HOSTS.has(hostName(req.headers.host))) throw new HttpError(403, 'only localhost is served');
      if (req.method === 'POST') {
        const origin = req.headers.origin;
        if (origin !== undefined && origin !== `http://${req.headers.host}`) throw new HttpError(403, 'cross-origin request refused');
      }
      await route(req, res, new URL(req.url, 'http://localhost'));
    } catch (e) {
      const status = e instanceof HttpError ? e.status : e instanceof UsageError ? 400 : 500;
      if (status === 500) log(`specdoc serve: ${e.stack || e.message}`);
      if (res.headersSent) { try { res.end(); } catch { /* gone */ } return; }
      json(res, status, { error: status === 500 ? 'internal error' : e.message });
    }
  });

  const tries = port === 0 ? 1 : 11;
  let bound = null;
  for (let i = 0; i < tries && bound === null; i++) {
    try {
      await new Promise((ok, bad) => { server.once('error', bad); server.listen(port + i, '127.0.0.1', () => { server.off('error', bad); ok(); }); });
      bound = server.address().port;
    } catch (e) {
      if (e.code !== 'EADDRINUSE' || i === tries - 1) { for (const w of watchers) w.close(); clearInterval(pollTimer); clearInterval(beat); throw e; }
    }
  }
  fs.writeFileSync(serveFile, JSON.stringify({ port: bound, pid: process.pid }) + '\n');
  const url = `http://127.0.0.1:${bound}/`;

  let finish;
  const stopped = new Promise((r) => { finish = r; });
  let closed = false;
  function close() {
    if (closed) return stopped;
    closed = true;
    clearTimeout(timer); clearTimeout(pollSoon); clearInterval(pollTimer); clearInterval(beat);
    for (const w of watchers) { try { w.close(); } catch { /* closed */ } }
    for (const c of clients) { try { c.end(); } catch { /* gone */ } }
    clients.clear();
    try { const s = JSON.parse(fs.readFileSync(serveFile, 'utf8')); if (s.pid === process.pid && s.port === bound) fs.rmSync(serveFile, { force: true }); } catch { /* already gone */ }
    server.close(() => finish(0));
    server.closeAllConnections?.();
    return stopped;
  }
  if (signals) {
    const stop = () => { close(); };
    process.once('SIGINT', stop); process.once('SIGTERM', stop);
    process.once('exit', () => { try { const s = JSON.parse(fs.readFileSync(serveFile, 'utf8')); if (s.pid === process.pid) fs.rmSync(serveFile, { force: true }); } catch { /* gone */ } });
  }
  if (signals) io.stdout.write(`specdoc serve: ${url} (pages in ${rootRel || '.'}; Ctrl+C to stop; localhost only)\n`);
  if (open) {
    try {
      const [cmd, args] = process.platform === 'win32' ? ['cmd.exe', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
      const c = spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true });
      c.on('error', () => log(`specdoc serve: could not open a browser; open ${url}`));
      c.unref();
    } catch { log(`specdoc serve: could not open a browser; open ${url}`); }
  }
  return { port: bound, url, close, stopped, rebuild, clients };
}

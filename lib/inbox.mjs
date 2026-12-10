// specdoctor v7: the comments inbox. One file per thread in <project>/.specdoctor/inbox/<id>.json:
// { id, at, target: { kind: page|area|file|project, id }, text, by: 'you', status: open|answered|closed, delivered: [session ids],
//   answers: [{ at, by: 'claude', text }] }. Hooks deliver open threads to a running session once; `answer` and `close` end them.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const KINDS = ['page', 'area', 'file', 'project'];
export const inboxDir = (projectRoot) => path.join(projectRoot, '.specdoctor', 'inbox');
const fileOf = (projectRoot, id) => path.join(inboxDir(projectRoot), `${id}.json`);
const SAFE_ID = /^[\w-]{1,80}$/;

// "road-floors", "page:road-floors", "area:ui", "file:src/a.ts", "project" (or { kind, id }) -> { kind, id }. Throws a plain Error.
export function parseTarget(spec) {
  if (spec && typeof spec === 'object') {
    const kind = String(spec.kind || '');
    if (!KINDS.includes(kind)) throw new Error(`unknown target kind "${kind}" (page, area, file or project)`);
    const id = kind === 'project' ? String(spec.id || 'project') : String(spec.id || '');
    if (!id.trim()) throw new Error(`target ${kind} needs an id`);
    return { kind, id: id.trim() };
  }
  const s = String(spec || '').trim();
  if (!s) throw new Error('a target is needed: <page-id> | area:NAME | file:PATH | project');
  if (s === 'project') return { kind: 'project', id: 'project' };
  const m = /^(page|area|file|project):(.*)$/.exec(s);
  if (m) return parseTarget({ kind: m[1], id: m[2] });
  return { kind: 'page', id: s };
}

export const newId = (now = new Date()) => `${now.toISOString().replace(/\D/g, '').slice(0, 14)}-${crypto.randomBytes(3).toString('hex')}`;

// Writes a new open thread. Returns it.
export function createThread(projectRoot, target, text, { by = 'you' } = {}) {
  const body = String(text || '').trim();
  if (!body) throw new Error('a comment needs some text');
  const thread = { id: newId(), at: new Date().toISOString(), target: parseTarget(target), text: body, by, status: 'open', delivered: [], answers: [] };
  fs.mkdirSync(inboxDir(projectRoot), { recursive: true });
  fs.writeFileSync(fileOf(projectRoot, thread.id), JSON.stringify(thread, null, 2) + '\n');
  return thread;
}

export function readThread(projectRoot, id) {
  if (!SAFE_ID.test(String(id))) return null;
  try { return JSON.parse(fs.readFileSync(fileOf(projectRoot, id), 'utf8')); } catch { return null; }
}

// All threads, oldest first. status: a list of statuses to keep (default: all).
export function listThreads(projectRoot, status = null) {
  let names;
  try { names = fs.readdirSync(inboxDir(projectRoot)); } catch { return []; }
  const out = [];
  for (const n of names) {
    if (!n.endsWith('.json')) continue;
    try { out.push(JSON.parse(fs.readFileSync(path.join(inboxDir(projectRoot), n), 'utf8'))); } catch { /* being written */ }
  }
  return out.filter((t) => t && t.id && (!status || status.includes(t.status))).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1));
}

function save(projectRoot, t) { fs.writeFileSync(fileOf(projectRoot, t.id), JSON.stringify(t, null, 2) + '\n'); return t; }

export function answerThread(projectRoot, id, text) {
  const t = readThread(projectRoot, id);
  if (!t) throw new Error(`no comment "${id}" (specdoc comments --all)`);
  const body = String(text || '').trim();
  if (!body) throw new Error('an answer needs some text');
  t.answers.push({ at: new Date().toISOString(), by: 'claude', text: body });
  t.status = 'answered';
  return save(projectRoot, t);
}

export function closeThread(projectRoot, id) {
  const t = readThread(projectRoot, id);
  if (!t) throw new Error(`no comment "${id}" (specdoc comments --all)`);
  t.status = 'closed';
  return save(projectRoot, t);
}

// Open threads not yet delivered to this session; marks them delivered. [] when there is no session.
export function takeUndelivered(projectRoot, session) {
  if (!session) return [];
  const out = [];
  for (const t of listThreads(projectRoot, ['open'])) {
    if ((t.delivered || []).includes(session)) continue;
    t.delivered = [...(t.delivered || []), session];
    try { save(projectRoot, t); out.push(t); } catch { /* best effort */ }
  }
  return out;
}

// Threads delivered to this session that are still open.
export const openDelivered = (projectRoot, session) => (session ? listThreads(projectRoot, ['open']).filter((t) => (t.delivered || []).includes(session)) : []);

export const oneLine = (s, n = 400) => { const t = String(s).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

// The context line a hook adds for a delivered comment.
export function deliveryLine(t, tool = 'specdoc') {
  const where = t.target.kind === 'project' ? 'project' : `${t.target.kind} ${t.target.id}`;
  return `specdoctor: the user commented on ${where}: "${oneLine(t.text)}" — reply with \`${tool} answer ${t.id} "..."\` (or act on it, then answer).`;
}

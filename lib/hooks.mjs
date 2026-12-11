// specdoctor v6: Claude Code hooks. Pages arrive with the files they describe (3); new code is born claimed and edited code
// leaves its pages owed until re-read (4); decisions from chat (6, optional). Hooks never fail the session: any problem is silent.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { staleEntries, pageFacts, factLines, ACTIVE, GONE, slash, isOutside, stampPages, stampEvents } from '../specdoc.mjs';
import { relevanceContext, pageVerdict, verdictNote, hunkLines, pageLinesFor, suggestFacts } from './relevance.mjs';
import { claimList, claimsOf, CODE_EXT, areaOf } from './project.mjs';
import { overview, needsPage } from './overview.mjs';
import { humanMessages, proposals, proposalBrief } from './decisions.mjs';
import { trailAppend } from './trail.mjs';
import { takeUndelivered, openDelivered, deliveryLine, oneLine } from './inbox.mjs';

const EDIT_TOOLS = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit'];
const FILE_TOOLS = ['Read', ...EDIT_TOOLS];

// Per-session state, kept outside the project: { seen: [page ids shown], edited: [files], created: [files], reported: [keys], decided: [uuids] }.
function statePath(projectRoot, session) {
  const key = crypto.createHash('sha256').update(path.resolve(projectRoot).toLowerCase()).digest('hex').slice(0, 12);
  return path.join(os.tmpdir(), 'specdoctor', `${key}-${String(session || 'none').replace(/[^\w-]/g, '_')}.json`);
}
export function loadState(projectRoot, session) {
  const empty = { seen: [], edited: [], created: [], reported: [], decided: [] };
  try { return { ...empty, ...JSON.parse(fs.readFileSync(statePath(projectRoot, session), 'utf8')) }; } catch { return empty; }
}
export function saveState(projectRoot, session, state) {
  const file = statePath(projectRoot, session);
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(state)); } catch { /* best effort */ }
}

// One page as it arrives with a file (~100 tokens): title, status, summary, its facts, where it lives.
export function pageCard(p, root, projectRoot, anchors = []) {
  const facts = factLines(p.body).slice(0, 4);
  const file = slash(path.relative(projectRoot, path.join(root, p.file)));
  const lines = [`- ${p.id} (${p.status}${p.type ? `, ${p.type}` : ''}): ${p.title}. ${p.summary}${anchors.length ? ` [claims #${anchors.join(', #')}]` : ''}`];
  if (facts.length) lines.push(`  facts: ${facts.join('; ')}`);
  lines.push(`  page: ${file}`);
  return lines.join('\n');
}

// The project-relative file a hook's tool call touched, or null (outside the project, or no file).
function touched(input, projectRoot) {
  const f = input?.tool_input?.file_path || input?.tool_input?.notebook_path;
  if (!f) return null;
  const abs = path.resolve(input.cwd || projectRoot, f);
  return isOutside(projectRoot, abs) ? null : slash(path.relative(projectRoot, abs));
}

// specdoc.json hooks.level: observe (log to the trail only), warn (notes, Stop only says) or block (notes, Stop sends back once: the default).
export const levelOf = (model) => model.config?.hooks?.level || 'block';

// SessionStart: the overview, as context (not at level observe, which injects nothing).
export function sessionStart(model, byId, opts, input = {}) {
  trailAppend(model.projectRoot, { session: input.session_id || null, kind: 'start' });
  if (levelOf(model) === 'observe') return null;
  const { text } = overview(model, byId, opts);
  return { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } };
}

// PostToolUse on Read/Edit/Write: the pages claiming the file arrive (once per session each); an edit records the file
// (its pages are owed a re-read); a new code file no page claims is recorded too, and the agent is told to claim it.
export function postTool(input, model, byId, { tool = 'specdoc' } = {}) {
  const files = fileNotes(input, model, byId, tool); // always run: it keeps the session state and the trail
  const notes = [...deliverComments(input, model, tool), ...(levelOf(model) === 'observe' ? [] : files)]; // comments are the human's words: every level
  if (!notes.length) return null;
  return { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: notes.join('\n') } };
}

// Open comments this session has not seen yet: one context line each, marked delivered, and a `comment` event on the trail.
function deliverComments(input, model, tool) {
  try {
    const got = takeUndelivered(model.projectRoot, input.session_id);
    for (const t of got) trailAppend(model.projectRoot, { session: input.session_id, kind: 'comment', ...(t.target.kind === 'file' ? { file: t.target.id } : {}), ...(t.target.kind === 'page' ? { pages: [t.target.id] } : {}) });
    return got.map((t) => deliveryLine(t, tool));
  } catch { return []; }
}

// UserPromptSubmit: comments waiting for this session arrive with the next prompt, even before any tool call.
export function userPrompt(input, model, byId, { tool = 'specdoc' } = {}) {
  const notes = deliverComments(input, model, tool);
  if (!notes.length) return null;
  return { hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: notes.join('\n') } };
}

// The file part of PostToolUse: the notes (lines) for the pages claiming the file, owed pages and new files.
function fileNotes(input, model, byId, tool) {
  const { projectRoot, root } = model;
  if (!FILE_TOOLS.includes(input.tool_name)) return [];
  const rel = touched(input, projectRoot);
  if (!rel) return [];
  const pagesRel = slash(path.relative(projectRoot, root));
  if (rel === pagesRel || rel.startsWith(pagesRel + '/')) return []; // a page itself: nothing to add
  const state = loadState(projectRoot, input.session_id);
  const edit = EDIT_TOOLS.includes(input.tool_name);
  const claims = claimsOf(rel, claimList(model.pages, projectRoot)).filter((c) => !GONE.includes(c.page.status) || !edit);
  const notes = [];
  const session = input.session_id || null;
  const ids = claims.map((c) => c.page.id);
  if (!edit) trailAppend(projectRoot, { session, kind: 'read', file: rel, pages: ids });
  const fresh = claims.filter((c) => !state.seen.includes(c.page.id)).slice(0, 3);
  if (fresh.length) {
    notes.push(`specdoctor: ${rel} is described by:`, ...fresh.map((c) => pageCard(c.page, root, projectRoot, c.whole ? [] : c.anchors)));
    if (claims.length > fresh.length + claims.filter((c) => state.seen.includes(c.page.id)).length) notes.push(`  (and more: ${tool} list --json)`);
    state.seen.push(...fresh.map((c) => c.page.id));
  }
  if (edit) {
    if (!state.edited.includes(rel)) state.edited.push(rel);
    const active = claims.filter((c) => ACTIVE.includes(c.page.status));
    const isNew = input.tool_response?.type === 'create' || (input.tool_name === 'Write' && !claims.length);
    trailAppend(projectRoot, { session, kind: input.tool_response?.type === 'create' ? 'create' : 'edit', file: rel, pages: ids });
    // owed: only pages whose stamp on this file no longer matches (a comment or formatting edit leaves none)
    const owed = [];
    let rctx = null;
    for (const c of active) {
      const stale = staleEntries(c.page, byId, projectRoot).filter((e) => coversFile(e.target, rel));
      if (!stale.length) continue;
      rctx = rctx || relevanceContext(projectRoot);
      owed.push({ page: c.page, v: pageVerdict(rctx, c.page, stale) });
    }
    if (owed.length) trailAppend(projectRoot, { session, kind: 'owed', file: rel, pages: owed.map((o) => o.page.id) });
    for (const { page, v } of owed) {
      const key = `note:${page.id}:${v.verdict}:${v.terms.join(',')}`;
      if (state.reported.includes(key)) continue;
      state.reported.push(key);
      notes.push(...owedNote(rctx, page, v, rel, root, projectRoot, tool, model));
    }
    rctx?.save();
    if (isNew && !claims.length && CODE_EXT.test(rel) && areaOf(rel, model.areas) !== null && needsPage(model.config, model.exempt)(rel)) {
      if (!state.created.includes(rel)) state.created.push(rel);
      notes.push(`specdoctor: no page claims the new file ${rel}. Before you finish, claim it on the page it belongs to (\`${tool} claim <id> ${rel}\`), or write a page for it (status planned or built).`);
    }
  }
  saveState(projectRoot, input.session_id, state);
  return notes;
}

// True when a page entry's target (file, file#anchor or folder/) covers the project-relative file rel.
const coversFile = (target, rel) => {
  const file = target.split('#')[0].replace(/\/+$/, '');
  return file === rel || rel.startsWith(file + '/');
};

// The note for a page an edit left owed, by verdict. likely: the changed lines (capped), only the page lines that mention
// what changed, a fact to add when a stated name or number changed; unlikely: one line (stamped at stop if its facts pass);
// unknown: re-read the page.
export function owedNote(rctx, page, v, rel, root, projectRoot, tool, model = null) {
  const file = slash(path.relative(projectRoot, page.abs || path.join(root, page.file)));
  if (v.verdict === 'unlikely') return [`specdoctor: your edit to ${rel} changed code ${page.id} claims, but nothing ${page.id} states names what changed (unlikely to need a change); it is stamped at stop if its facts pass.`];
  if (v.verdict === 'unknown') return [`specdoctor: editing ${rel} leaves ${page.id} owed: re-read it (${file}) against your change, fix the page if needed, then \`${tool} stamp ${page.id}\`.`];
  const out = [`specdoctor: your edit to ${rel} changes what ${page.id} states (likely: ${v.terms.join(', ')}). Changed:`];
  out.push(...hunkLines(v).map((l) => `  ${l}`));
  const lines = pageLinesFor(page, v.terms);
  if (lines.length) out.push(`${file} says:`, ...lines.map((l) => `  ${l.n}: ${l.text.trim()}`));
  out.push(`If ${lines.length ? 'these lines are' : 'the page is'} still true, \`${tool} stamp ${page.id}\`; if not, fix ${lines.length ? 'them' : 'it'} first.`);
  const facts = suggestFacts(rctx, page, v, model);
  if (facts.length) out.push(`Add ${facts.length > 1 ? 'these facts' : 'this fact'} to its facts block so check catches the next change with no reading:`, ...facts.map((f) => `  ${f}`));
  return out;
}

// What is owed for this session's edits: pages changed since stamped (with their verdict) or with failing facts, and new
// files still unclaimed. Items: { key, text, page?, verdict? }.
export function owedNow(model, byId, state) {
  const { projectRoot } = model;
  const claims = claimList(model.pages, projectRoot);
  const pages = new Map();
  for (const f of state.edited) for (const c of claimsOf(f, claims)) if (ACTIVE.includes(c.page.status)) pages.set(c.page.id, c.page);
  const owed = [];
  let rctx = null;
  for (const p of pages.values()) {
    const stale = staleEntries(p, byId, projectRoot);
    const failing = (pageFacts(p, projectRoot, false, model) || []).filter((f) => !f.ok);
    if (failing.length) owed.push({ key: `fail:${p.id}:${failing.map((f) => f.line).join('|')}`, text: `${p.id}: fact fails: ${failing[0].line} (${failing[0].note})`, page: p, verdict: 'fail' });
    else if (stale.length) {
      rctx = rctx || relevanceContext(projectRoot);
      const v = pageVerdict(rctx, p, stale);
      const note = verdictNote(v);
      owed.push({ key: `stale:${p.id}:${stale.map((e) => e.target).join('|')}`, page: p, verdict: v.verdict, text: `${p.id}: ${stale.map((e) => e.target).join(', ')} changed since stamped${note ? ` (${note})` : ''} (re-read, fix, \`stamp ${p.id}\`)` });
    }
  }
  rctx?.save();
  for (const f of state.created) {
    if (!fs.existsSync(path.join(projectRoot, f))) continue;
    if (!claimsOf(f, claims).some((c) => !GONE.includes(c.page.status))) owed.push({ key: `new:${f}`, text: `${f}: new file, no page claims it (\`claim <id> ${f}\`)` });
  }
  return owed;
}

// Stop: at level block, sends the agent back once while pages it touched are owed (or decisions from chat wait). It may fix
// them, or say why not; the second stop (stop_hook_active) always passes, and items already reported never block again.
// Level warn says the same as a message to the person and lets the agent stop; observe only writes the trail.
export function stop(input, model, byId, { tool = 'specdoc', root = 'docs/pages' } = {}) {
  if (input.stop_hook_active) return null;
  const { projectRoot } = model;
  const level = levelOf(model);
  const state = loadState(projectRoot, input.session_id);
  const owed = owedNow(model, byId, state);
  try {
    for (const t of openDelivered(projectRoot, input.session_id)) {
      owed.push({ key: `comment:${t.id}`, text: `comment ${t.id} on ${t.target.kind === 'project' ? 'the project' : `${t.target.kind} ${t.target.id}`} is still unanswered: "${oneLine(t.text, 160)}" (\`${tool} answer ${t.id} "..."\`)` });
    }
  } catch { /* the inbox never fails the session */ }
  // unlikely pages (their facts pass: a failing page is a `fail` item) are stamped here, not sent back; never at observe
  const auto = level === 'observe' ? [] : owed.filter((o) => o.verdict === 'unlikely').map((o) => o.page);
  if (auto.length) {
    try {
      stampPages(byId, auto.map((p) => p.id), projectRoot);
      stampEvents(projectRoot, auto, { session: input.session_id || null, auto: true });
    } catch { auto.length = 0; }
    owed.splice(0, owed.length, ...owed.filter((o) => o.verdict !== 'unlikely'));
  }
  trailAppend(projectRoot, { session: input.session_id || null, kind: 'stop', pages: [...new Set(owed.flatMap((o) => (/^(fail|stale):/.test(o.key) ? [o.key.split(':')[1]] : [])))] });
  if (level === 'observe') return null; // trail only: nothing reported, nothing marked
  owed.splice(0, owed.length, ...owed.filter((o) => !state.reported.includes(o.key)));
  const parts = [];
  const autoLine = auto.length ? `specdoctor: stamped automatically (the change names nothing they state): ${auto.map((p) => p.id).join(', ')}.` : '';
  if (owed.length) {
    parts.push(`specdoctor: pages you touched are owed before you finish:`, ...owed.map((o) => `- ${o.text}`),
      `Re-read each page against your change and fix it, then stamp it (\`${tool} stamp <id>\`) and run \`${tool} check\`. If one should stay as it is, say why in one line. Answer open comments with \`${tool} answer <id> "..."\`.`);
    state.reported.push(...owed.map((o) => o.key));
  }
  if (model.config.decisions && input.transcript_path) {
    const props = proposals(humanMessages(input.transcript_path), new Set(state.decided));
    state.decided.push(...humanMessages(input.transcript_path).map((m) => m.uuid));
    if (props.length) parts.push(proposalBrief(props, { tool, root }));
  }
  saveState(projectRoot, input.session_id, state);
  if (!parts.length) return autoLine ? { systemMessage: autoLine } : null;
  if (autoLine) parts.push(autoLine);
  return level === 'warn' ? { systemMessage: parts.join('\n\n') } : { decision: 'block', reason: parts.join('\n\n') };
}

// The hooks block for .claude/settings.json: SessionStart (overview), PostToolUse on file tools (pages arrive, edits owed),
// Stop (owed pages, decisions). cmd: the command prefix, e.g. node "$CLAUDE_PROJECT_DIR/tools/specdoc/specdoc.mjs" --root ...
export function hooksBlock(cmd) {
  const h = (event) => [{ type: 'command', command: `${cmd} hook ${event}`, timeout: 30 }];
  return {
    SessionStart: [{ matcher: 'startup|resume|clear|compact', hooks: h('session-start') }],
    PostToolUse: [{ matcher: FILE_TOOLS.join('|'), hooks: h('post-tool') }],
    UserPromptSubmit: [{ hooks: h('user-prompt') }],
    Stop: [{ hooks: h('stop') }],
  };
}

// Merges the hooks into a settings.json text (our own entries replaced, everything else kept). Returns the new text.
export function mergeHooks(oldText, cmd) {
  let data = {};
  if (oldText && oldText.trim()) data = JSON.parse(oldText);
  const ours = (entry) => (entry.hooks || []).some((x) => / hook (session-start|post-tool|user-prompt|stop)$/.test(x.command || '') && /specdoc/.test(x.command || ''));
  const want = hooksBlock(cmd);
  data.hooks = data.hooks || {};
  for (const [event, entries] of Object.entries(want)) data.hooks[event] = [...(data.hooks[event] || []).filter((e) => !ours(e)), ...entries];
  return JSON.stringify(data, null, 2) + '\n';
}

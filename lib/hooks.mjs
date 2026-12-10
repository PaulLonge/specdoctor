// specdoctor v6: Claude Code hooks. Pages arrive with the files they describe (3); new code is born claimed and edited code
// leaves its pages owed until re-read (4); decisions from chat (6, optional). Hooks never fail the session: any problem is silent.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { staleEntries, pageFacts, factLines, ACTIVE, GONE, slash, isOutside } from '../specdoc.mjs';
import { claimList, claimsOf, CODE_EXT, areaOf } from './project.mjs';
import { overview, needsPage } from './overview.mjs';
import { humanMessages, proposals, proposalBrief } from './decisions.mjs';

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

// SessionStart: the overview, as context.
export function sessionStart(model, byId, opts) {
  const { text } = overview(model, byId, opts);
  return { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } };
}

// PostToolUse on Read/Edit/Write: the pages claiming the file arrive (once per session each); an edit records the file
// (its pages are owed a re-read); a new code file no page claims is recorded too, and the agent is told to claim it.
export function postTool(input, model, byId, { tool = 'specdoc' } = {}) {
  const { projectRoot, root } = model;
  if (!FILE_TOOLS.includes(input.tool_name)) return null;
  const rel = touched(input, projectRoot);
  if (!rel) return null;
  const pagesRel = slash(path.relative(projectRoot, root));
  if (rel === pagesRel || rel.startsWith(pagesRel + '/')) return null; // a page itself: nothing to add
  const state = loadState(projectRoot, input.session_id);
  const edit = EDIT_TOOLS.includes(input.tool_name);
  const claims = claimsOf(rel, claimList(model.pages, projectRoot)).filter((c) => !GONE.includes(c.page.status) || !edit);
  const notes = [];
  const fresh = claims.filter((c) => !state.seen.includes(c.page.id)).slice(0, 3);
  if (fresh.length) {
    notes.push(`specdoctor: ${rel} is described by:`, ...fresh.map((c) => pageCard(c.page, root, projectRoot, c.whole ? [] : c.anchors)));
    if (claims.length > fresh.length + claims.filter((c) => state.seen.includes(c.page.id)).length) notes.push(`  (and more: ${tool} list --json)`);
    state.seen.push(...fresh.map((c) => c.page.id));
  }
  if (edit) {
    if (!state.edited.includes(rel)) state.edited.push(rel);
    const active = claims.filter((c) => ACTIVE.includes(c.page.status));
    if (active.length && !state.reported.includes(`edit:${rel}`)) {
      notes.push(`specdoctor: editing ${rel} leaves ${active.map((c) => c.page.id).join(', ')} owed: re-read ${active.length > 1 ? 'them' : 'it'} against your change, fix the page if needed, then \`${tool} stamp ${active.map((c) => c.page.id).join(' ')}\`.`);
      state.reported.push(`edit:${rel}`);
    }
    const isNew = input.tool_response?.type === 'create' || (input.tool_name === 'Write' && !claims.length);
    if (isNew && !claims.length && CODE_EXT.test(rel) && areaOf(rel, model.areas) !== null && needsPage(model.config)(rel)) {
      if (!state.created.includes(rel)) state.created.push(rel);
      notes.push(`specdoctor: no page claims the new file ${rel}. Before you finish, claim it on the page it belongs to (\`${tool} claim <id> ${rel}\`), or write a page for it (status planned or built).`);
    }
  }
  saveState(projectRoot, input.session_id, state);
  if (!notes.length) return null;
  return { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: notes.join('\n') } };
}

// What is owed for this session's edits: pages changed since stamped or with failing facts, and new files still unclaimed.
export function owedNow(model, byId, state) {
  const { projectRoot } = model;
  const claims = claimList(model.pages, projectRoot);
  const pages = new Map();
  for (const f of state.edited) for (const c of claimsOf(f, claims)) if (ACTIVE.includes(c.page.status)) pages.set(c.page.id, c.page);
  const owed = [];
  for (const p of pages.values()) {
    const stale = staleEntries(p, byId, projectRoot);
    const failing = (pageFacts(p, projectRoot, false, model) || []).filter((f) => !f.ok);
    if (failing.length) owed.push({ key: `fail:${p.id}:${failing.map((f) => f.line).join('|')}`, text: `${p.id}: fact fails: ${failing[0].line} (${failing[0].note})` });
    else if (stale.length) owed.push({ key: `stale:${p.id}:${stale.map((e) => e.target).join('|')}`, text: `${p.id}: ${stale.map((e) => e.target).join(', ')} changed since stamped (re-read, fix, \`stamp ${p.id}\`)` });
  }
  for (const f of state.created) {
    if (!fs.existsSync(path.join(projectRoot, f))) continue;
    if (!claimsOf(f, claims).some((c) => !GONE.includes(c.page.status))) owed.push({ key: `new:${f}`, text: `${f}: new file, no page claims it (\`claim <id> ${f}\`)` });
  }
  return owed;
}

// Stop: sends the agent back once while pages it touched are owed (or decisions from chat wait). It may fix them, or say why
// not; the second stop (stop_hook_active) always passes, and items already reported never block again.
export function stop(input, model, byId, { tool = 'specdoc', root = 'docs/pages' } = {}) {
  if (input.stop_hook_active) return null;
  const { projectRoot } = model;
  const state = loadState(projectRoot, input.session_id);
  const owed = owedNow(model, byId, state).filter((o) => !state.reported.includes(o.key));
  const parts = [];
  if (owed.length) {
    parts.push(`specdoctor: pages you touched are owed before you finish:`, ...owed.map((o) => `- ${o.text}`),
      `Re-read each page against your change and fix it, then stamp it (\`${tool} stamp <id>\`) and run \`${tool} check\`. If one should stay as it is, say why in one line.`);
    state.reported.push(...owed.map((o) => o.key));
  }
  if (model.config.decisions && input.transcript_path) {
    const props = proposals(humanMessages(input.transcript_path), new Set(state.decided));
    state.decided.push(...humanMessages(input.transcript_path).map((m) => m.uuid));
    if (props.length) parts.push(proposalBrief(props, { tool, root }));
  }
  saveState(projectRoot, input.session_id, state);
  return parts.length ? { decision: 'block', reason: parts.join('\n\n') } : null;
}

// The hooks block for .claude/settings.json: SessionStart (overview), PostToolUse on file tools (pages arrive, edits owed),
// Stop (owed pages, decisions). cmd: the command prefix, e.g. node "$CLAUDE_PROJECT_DIR/tools/specdoc/specdoc.mjs" --root ...
export function hooksBlock(cmd) {
  const h = (event) => [{ type: 'command', command: `${cmd} hook ${event}`, timeout: 30 }];
  return {
    SessionStart: [{ matcher: 'startup|resume|clear|compact', hooks: h('session-start') }],
    PostToolUse: [{ matcher: FILE_TOOLS.join('|'), hooks: h('post-tool') }],
    Stop: [{ hooks: h('stop') }],
  };
}

// Merges the hooks into a settings.json text (our own entries replaced, everything else kept). Returns the new text.
export function mergeHooks(oldText, cmd) {
  let data = {};
  if (oldText && oldText.trim()) data = JSON.parse(oldText);
  const ours = (entry) => (entry.hooks || []).some((x) => / hook (session-start|post-tool|stop)$/.test(x.command || '') && /specdoc/.test(x.command || ''));
  const want = hooksBlock(cmd);
  data.hooks = data.hooks || {};
  for (const [event, entries] of Object.entries(want)) data.hooks[event] = [...(data.hooks[event] || []).filter((e) => !ours(e)), ...entries];
  return JSON.stringify(data, null, 2) + '\n';
}

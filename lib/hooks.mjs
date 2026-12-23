// specdoctor v6: Claude Code hooks. Pages arrive with the files they describe (3); new code is born claimed and edited code
// leaves its pages owed until re-read (4); decisions from chat (6, optional). Hooks never fail the session: any problem is silent.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { staleEntries, pageFacts, factLines, ACTIVE, GONE, slash, isOutside, stampPages, stampEvents, git } from '../specdoc.mjs';
import { relevanceContext, pageVerdict, verdictNote, hunkLines, pageLinesFor, suggestFacts } from './relevance.mjs';
import { claimList, claimsOf, CODE_EXT, areaOf, rankFiles, CHURN_COMMITS } from './project.mjs';
import { overview, needsPage, unclaimed, isSurveyDraft } from './overview.mjs';
import { humanMessages, proposals, proposalBrief } from './decisions.mjs';
import { trailAppend } from './trail.mjs';
import { readTodos, todoBrief } from './todo.mjs';
import { takeUndelivered, openDelivered, deliveryLine, oneLine } from './inbox.mjs';

const EDIT_TOOLS = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit'];
const FILE_TOOLS = ['Read', ...EDIT_TOOLS];

// Per-session state, kept outside the project: { seen: [page ids shown], edited: [files], created: [files], reported: [keys],
// decided: [uuids], draftEdited: [areas edited while their area page is a survey draft], deserving: [[file, importers]] still to rank, or null (SessionStart did not run) }.
function statePath(projectRoot, session) {
  const key = crypto.createHash('sha256').update(path.resolve(projectRoot).toLowerCase()).digest('hex').slice(0, 12);
  return path.join(os.tmpdir(), 'specdoctor', `${key}-${String(session || 'none').replace(/[^\w-]/g, '_')}.json`);
}
export function loadState(projectRoot, session) {
  const empty = { seen: [], edited: [], created: [], reported: [], decided: [], draftEdited: [], deserving: null };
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
  const { text, unclaimed: loose } = overview(model, byId, opts);
  const state = loadState(model.projectRoot, input.session_id);
  state.deserving = deservingCandidates(model, loose); // the graph is built already: PostToolUse then needs none
  saveState(model.projectRoot, input.session_id, state);
  return { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text + todoNote(model, opts) } };
}

// The open to-do lists, after the overview (outside its budget: a few short lines). A problem reading them costs only these lines.
function todoNote(model, opts) {
  try { return todoBrief(readTodos(model.root, model.projectRoot, model.config), model.config, opts.tool); } catch { return ''; }
}
// Stop: a list with every box ticked is said once a session, so it is deleted rather than kept as a log.
function finishedTodos(model, state) {
  try {
    const done = readTodos(model.root, model.projectRoot, model.config).filter((t) => t.finished && !state.reported.includes(`todo:${t.id}`));
    state.reported.push(...done.map((t) => `todo:${t.id}`));
    return done.length ? `specdoctor: finished to-do lists: ${done.map((t) => `${t.file} (${t.done}/${t.total})`).join(', ')}. Check each item really is done, move anything lasting to its page, then delete the file and its line in the state file (git keeps it).` : '';
  } catch { return ''; }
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
  const isNew = edit && (input.tool_response?.type === 'create' || (input.tool_name === 'Write' && !claims.length));
  if (edit) {
    if (!state.edited.includes(rel)) state.edited.push(rel);
    const active = claims.filter((c) => ACTIVE.includes(c.page.status));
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
  notes.push(...coldNotes(rel, edit, isNew, claims, model, state, tool));
  saveState(projectRoot, input.session_id, state);
  return notes;
}

// Cold start ([[cold-start]]): pages are written as the work reaches the code. A read or edit in an area whose area page is
// still a survey draft gets one note per area per session (an edit is remembered for Stop); an edit to a settled file that
// DESERVE_IMPORTERS or more files import and no page claims gets one note per session (coverage ranking decides).
export const DESERVE_IMPORTERS = 3;
function coldNotes(rel, edit, isNew, claims, model, state, tool) {
  const notes = [];
  const draft = draftAreaOf(rel, model);
  if (draft) {
    if (edit && !state.draftEdited.includes(draft.area)) state.draftEdited.push(draft.area);
    if (!state.reported.includes(`draft:${draft.area}`)) {
      state.reported.push(`draft:${draft.area}`);
      notes.push(`specdoctor: area ${draft.area} has no purpose yet (${pageRel(draft.page, model)}). When this task is done, replace its "(survey draft: ...)" summary with 2-3 lines on what the area is for, from what you read.`);
    }
  }
  if (edit && !isNew && !state.reported.includes('deserve') && CODE_EXT.test(rel) && !claims.some((c) => !GONE.includes(c.page.status))) {
    if (state.deserving === null) state.deserving = deservingCandidates(model, unclaimed(model)); // no SessionStart ran: build the graph once
    const hit = state.deserving.find(([f]) => f === rel);
    if (hit) {
      state.deserving = state.deserving.filter(([f]) => f !== rel); // ranked once per file per session
      if (!fileRank(model, rel, hit[1]).changing) {
        state.reported.push('deserve');
        notes.push(`specdoctor: no page claims ${rel}; it is settled and ${hit[1]} files import it, so it deserves one. When done, write a page for it or claim it on one that fits (\`${tool} claim <id> ${rel}\`).`);
      }
    }
  }
  return notes;
}

// [[file, importers]]: the files imported by DESERVE_IMPORTERS or more, of the unclaimed ones given. SessionStart keeps them in the
// session state (the overview has just built the import graph), so an edit only ranks the one file it touched.
export function deservingCandidates(model, files) {
  if (model.config.noGraph) return [];
  try { return files.map((f) => [f, (model.importedBy.get(f) || []).length]).filter(([, n]) => n >= DESERVE_IMPORTERS); } catch { return []; }
}

// rankFiles for one file (still changing or settled), from one git call about that file instead of a year of the whole log:
// its newest CHURN_COMMITS commit times (enough to count the last 30 days); no commit at all reads as fresh, no git as settled.
function fileRank(model, file, importers) {
  const out = git(model.projectRoot, 'log', `-n${CHURN_COMMITS}`, '--format=%ct', '--', file);
  const times = (out || '').split('\n').filter(Boolean).map(Number);
  const shim = { importedBy: new Map([[file, Array(importers).fill('')]]), yearHistory: new Map([[file, times]]), tracked: out === null ? null : new Set(times.length ? [file] : []) };
  return rankFiles(shim, [file])[0];
}

const pageRel = (p, model) => slash(path.relative(model.projectRoot, p.abs || path.join(model.root, p.file)));
// Area pages (type: area) whose summary is still a survey draft.
const draftAreaPages = (model) => model.pages.filter((p) => p.complete && p.type === 'area' && !GONE.includes(p.status) && isSurveyDraft(p));
// { area, page } when the file's area has a draft area page; null otherwise (and with no draft area page, nothing is computed).
function draftAreaOf(rel, model) {
  const drafts = draftAreaPages(model);
  if (!drafts.length) return null;
  const a = areaOf(rel, model.areas);
  const page = a && drafts.find((p) => p.fields.area === a.name);
  return page ? { area: a.name, page } : null;
}

// Stop's one question per session: areas edited this session whose area page is still a draft. '' when there is nothing to ask.
function draftAsk(model, state, tool) {
  if (!state.draftEdited.length || state.reported.includes('ask:areas')) return '';
  const drafts = draftAreaPages(model).filter((p) => state.draftEdited.includes(p.fields.area));
  if (!drafts.length) return '';
  state.reported.push('ask:areas');
  return `specdoctor: you edited code in ${drafts.map((p) => `area ${p.fields.area} (${pageRel(p, model)})`).join(', ')}, whose page is still a survey draft. You have the context now: replace its "(survey draft: ...)" summary with 2-3 lines on what the area is for, then \`${tool} index\`.`;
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
  const ask = draftAsk(model, state, tool);
  if (ask) parts.push(ask);
  const lists = finishedTodos(model, state);
  if (lists) parts.push(lists);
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

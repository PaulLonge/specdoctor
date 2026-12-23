// specdoctor v6 commands: overview, areas, hook, survey, suggest, decisions, map, init --hooks.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UsageError, loadConfig, loadPages, slash, toolCommand, isOutside, installKind, renderIndex, stampPages, init } from '../specdoc.mjs';
import { projectModel, sourceFiles, areaOf, placeLabel, claimList, claimsOf } from './project.mjs';
import { overview, areaSummaries, importCounts, importsJson, importsText, blindSpots, areaCard, areaData, estimateTokens } from './overview.mjs';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
import { pageCard, sessionStart, postTool, userPrompt, stop, mergeHooks } from './hooks.mjs';
import { surveyPlan, writeSurvey, surveyBrief, suggestFacts } from './survey.mjs';
import { humanMessages, proposals, proposalBrief } from './decisions.mjs';
import { askJson } from './llm.mjs';
import { mapData, renderMap, SKINS } from './map.mjs';
import { parseTarget, createThread, listThreads, answerThread, closeThread, oneLine } from './inbox.mjs';
import { startServer } from './serve.mjs';
import { runMcp } from './mcp.mjs';
import { readTodos, todoText } from './todo.mjs';
import { readUsage } from './usage-counts.mjs';
import { usageRows, usageSummary, usageText, stampLine, pruneSuggestions, pruneText, PRUNE_DAYS } from './usage.mjs';

export const V6_COMMANDS = ['setup', 'overview', 'areas', 'hook', 'survey', 'suggest', 'decisions', 'map', 'comment', 'comments', 'answer', 'close', 'serve', 'which', 'mcp', 'usage', 'prune', 'todo'];
export { installMcp } from './mcp.mjs';
const TOOL_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'specdoc.mjs');

// Reads stdin (a hook's JSON input); {} when there is none.
function readInput() {
  // a byte-order mark (Windows PowerShell adds one when it pipes text) would make JSON.parse fail and the hook go silent
  try { const t = fs.readFileSync(0, 'utf8').replace(/^﻿/, ''); return t.trim() ? JSON.parse(t) : {}; } catch { return {}; }
}

// The `hook` command: never fails the session. Unknown events, a missing pages root or any error print nothing, exit 0.
function hook(event, root, projectRoot, io) {
  try {
    const input = readInput();
    if (!fs.existsSync(root)) return 0;
    const config = loadConfig(root);
    const { pages, byId } = loadPages(root);
    const model = projectModel(root, projectRoot, config, pages);
    const opts = { tool: toolCommand(root, projectRoot), root: slash(path.relative(projectRoot, root)) };
    const out = event === 'session-start' ? sessionStart(model, byId, opts, input)
      : event === 'post-tool' ? postTool(input, model, byId, opts)
        : event === 'user-prompt' ? userPrompt(input, model, byId, opts)
          : event === 'stop' ? stop(input, model, byId, opts) : null;
    if (out) io.stdout.write(JSON.stringify(out) + '\n');
  } catch (e) {
    if (process.env.SPECDOCTOR_DEBUG) io.stderr.write(`specdoctor hook ${event}: ${e.stack}\n`);
  }
  return 0;
}

// The hooks command prefix for .claude/settings.json: the tool and the pages root from $CLAUDE_PROJECT_DIR when they live in
// the project (so the settings work on every checkout), else absolute.
export function hookCommand(root, projectRoot) {
  const at = (p) => (isOutside(projectRoot, p) ? `"${slash(p)}"` : `"$CLAUDE_PROJECT_DIR/${slash(path.relative(projectRoot, p))}"`);
  // a global install runs as `specdoc` from the PATH, so an update reaches every project and no machine path is written down
  if (installKind(projectRoot, TOOL_FILE) === 'global') return `specdoc --root ${at(root)}`;
  return `node ${at(TOOL_FILE)} --root ${at(root)}`;
}

// init --hooks: merges the four hooks into <project>/.claude/settings.json (our own entries replaced, the rest kept).
export function installHooks(root, projectRoot) {
  const file = path.join(projectRoot, '.claude', 'settings.json');
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  let text;
  try { text = mergeHooks(old, hookCommand(root, projectRoot)); } catch (e) { throw new UsageError(`.claude/settings.json is not valid JSON (${e.message})`); }
  if (text === old) return 'hooks up to date in .claude/settings.json';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return `${old ? 'updated' : 'created'} .claude/settings.json: hooks SessionStart (overview), PostToolUse (pages arrive, edits owed), UserPromptSubmit (comments), Stop (owed pages${loadConfig(root).decisions ? ', decisions' : ''})`;
}

// setup ([[cold-start]]): one command for an existing project. init with the rules block in every agent file that exists
// (CLAUDE.md for Claude Code, also when only .claude/ exists; AGENTS.md; Cursor; CLAUDE.md when none), the hooks when that
// includes Claude Code, then survey's areas and one area page per area that has none (no detail pages), stamped and indexed.
// Never overwrites; a re-run changes nothing. Returns what it did and the one next step.
export function setup(root, projectRoot, { defaultRoot = false } = {}) {
  const has = (f) => fs.existsSync(path.join(projectRoot, f));
  const agents = [(has('CLAUDE.md') || has('.claude')) && 'claude', has('AGENTS.md') && 'agents-md', has('.cursor') && 'cursor'].filter(Boolean);
  if (!agents.length) agents.push('claude');
  const did = init(root, projectRoot, null, { defaultRoot, agents: agents.join(',') });
  if (agents.includes('claude')) did.push(installHooks(root, projectRoot));
  const config = loadConfig(root);
  const { pages, byId } = loadPages(root);
  const plan = surveyPlan(projectModel(root, projectRoot, config, pages), byId, { perArea: 0 });
  const have = new Set(pages.filter((p) => p.type === 'area').map((p) => p.fields.area));
  plan.pages = plan.pages.filter((p) => p.type === 'area' && !have.has(p.area));
  if (plan.pages.length || (!config.areas && plan.areas.length)) {
    did.push(...writeSurvey(plan, root, config).filter((l) => !/^wrote 0 /.test(l)).map((l) => l.replace('page drafts', 'area pages (survey drafts)')));
    const fresh = loadPages(root);
    const ids = plan.pages.map((p) => p.id).filter((id) => fresh.byId.has(id));
    if (ids.length) {
      stampPages(fresh.byId, ids, projectRoot);
      fs.writeFileSync(path.join(root, 'INDEX.md'), renderIndex(loadPages(root).pages));
      did.push(`stamped them and wrote ${slash(path.relative(projectRoot, root))}/INDEX.md`);
    }
  }
  const tool = toolCommand(root, projectRoot);
  const changed = did.filter((l) => !/^left alone|up to date/.test(l));
  return [...(changed.length ? changed : ['already set up: nothing changed']),
    `Next: commit the pages and rules, then work as usual: ${agents.includes('claude') ? 'the hooks ask your agent to write each area\'s purpose the first time its work reaches that area' : 'the overview your agent reads at session start lists the area purposes still to write'} (\`${tool} overview\` shows how far).`];
}

const API_AREAS = {
  type: 'object', additionalProperties: false, required: ['areas', 'pages'],
  properties: {
    areas: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'purpose'], properties: { name: { type: 'string' }, purpose: { type: 'string' } } } },
    pages: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'summary', 'why'], properties: { id: { type: 'string' }, summary: { type: 'string' }, why: { type: 'string' } } } },
  },
};

// With llm "api": the model writes the area purposes and the page summaries and "why" lines for a survey plan (in place).
async function fillWithModel(plan, model, llm, note) {
  const head = (f) => { try { return fs.readFileSync(path.join(model.projectRoot, f), 'utf8').split('\n').slice(0, 60).join('\n'); } catch { return ''; } };
  const parts = plan.pages.map((p) => `### page ${p.id} (area ${p.area}${p.type ? `, ${p.type}` : ''})\n${p.body.split('\n')[0]}\n${p.code.map((c) => `--- ${c}\n${head(c.split('#')[0])}`).join('\n')}`);
  const prompt = [
    'You are naming the parts of a software project for its design pages. For each area write one plain line on what it is for.',
    'For each page write a one-line summary (what the thing is for, under 20 words) and one or two sentences on why it is built this way, from the code shown.',
    'Write plainly, no marketing words. Do not guess beyond the code; say "unclear from the code" where it is.',
    '', `Areas: ${plan.areas.map((a) => `${a.name} (${a.folders.join(', ')}; uses ${a.uses.join(', ') || 'nothing'})`).join('; ')}`, '', ...parts,
  ].join('\n');
  note(`asking the model about ${plan.areas.length} areas and ${plan.pages.length} pages...`);
  const r = await askJson(llm, prompt, API_AREAS);
  for (const a of r.areas || []) { const x = plan.areas.find((y) => y.name === a.name); if (x) x.purpose = a.purpose; }
  for (const s of r.pages || []) {
    const p = plan.pages.find((y) => y.id === s.id);
    if (!p) continue;
    p.summary = s.summary.replace(/\n/g, ' ');
    p.body = p.body.replace(/<!-- survey: [^>]*-->/, s.why.trim());
  }
}

// Runs a v6 command. Returns an exit code (or a Promise of one, for the llm "api" route).
export function runV6(command, rest, opts, { root, projectRoot, io }) {
  const say = (s) => io.stdout.write(s + '\n');
  const note = (s) => io.stderr.write(s + '\n');
  if (command === 'hook') return hook(rest[0], root, projectRoot, io);
  if (command === 'setup') { setup(root, projectRoot, { defaultRoot: !opts.root }).forEach(say); return 0; }
  if (command === 'mcp') return runMcp({ root, projectRoot, io });
  if (!fs.existsSync(root) && command !== 'survey') throw new UsageError(`pages root not found: ${slash(root)}`);
  const config = loadConfig(root);
  const { pages, byId } = fs.existsSync(root) ? loadPages(root) : { pages: [], byId: new Map() };
  const model = projectModel(root, projectRoot, config, pages);
  const tool = toolCommand(root, projectRoot);
  const rootRel = slash(path.relative(projectRoot, root)) || '.';

  if (command === 'which') {
    if (!rest.length) throw new UsageError('which needs a file');
    const claims = claimList(pages, projectRoot);
    const found = rest.map((f) => {
      const abs = path.resolve(f);
      const rel = slash(path.relative(projectRoot, isOutside(projectRoot, abs) && !path.isAbsolute(f) ? path.resolve(projectRoot, f) : abs));
      return { file: rel, claims: claimsOf(rel, claims) };
    });
    if (opts.json) say(JSON.stringify(found.map((r) => ({ file: r.file, pages: r.claims.map((c) => ({ id: c.page.id, status: c.page.status, title: c.page.title, summary: c.page.summary, page: slash(path.relative(projectRoot, path.join(root, c.page.file))), anchors: c.anchors })) })), null, 2));
    else for (const r of found) say(r.claims.length ? [`${r.file} is described by:`, ...r.claims.map((c) => pageCard(c.page, root, projectRoot, c.whole ? [] : c.anchors))].join('\n') : `${r.file}: no page claims it (write or extend a page and claim it: ${tool} claim <id> ${r.file})`);
    return 0;
  }

  if (command === 'overview' && rest.length) { // layer 2: one area
    if (rest.length > 1) throw new UsageError('overview takes one area (a name, one of its folders, or a path inside it)');
    const cache = {};
    const text = areaCard(model, rest[0], { byId, tool, cache });
    if (opts.json) say(JSON.stringify({ ...areaData(model, rest[0], { byId, cache }), text }, null, 2));
    else io.stdout.write(text);
    note(`(~${estimateTokens(text)} tokens)`);
    return 0;
  }

  if (command === 'overview') {
    const r = overview(model, byId, { tool });
    if (opts.json) {
      const h = r.health;
      say(JSON.stringify({
        progress: h.progress, trust: { confirmed: h.confirmed, changed: h.changed, wrong: h.wrong, owed: h.owed }, byStatus: h.byStatus,
        areas: r.areas.map((s) => ({ name: s.area.name, folders: s.area.folders, purpose: s.area.purpose, files: s.files.length, pages: s.pages.map((p) => p.id), uses: s.uses, usedBy: s.usedBy })),
        unclaimed: r.unclaimed.length, text: r.text,
      }, null, 2));
    } else io.stdout.write(r.text);
    note(`(~${estimateTokens(r.text)} tokens)`);
    return 0;
  }

  if (command === 'areas') {
    const sums = areaSummaries(model);
    if (opts.json) {
      say(JSON.stringify(sums.map((s) => ({
        name: s.area.name, folders: s.area.folders, purpose: s.area.purpose, derived: s.area.derived, files: s.files.length, pages: s.pages.map((p) => p.id),
        uses: Object.fromEntries((s.uses || []).map((u) => [u, (model.uses.get(s.area.name)?.get(u) || []).length])), usedBy: s.usedBy,
        ...importsJson(model, s.area.name, !!opts.unresolved),
      })), null, 2));
      return 0;
    }
    if (opts.unresolved) {
      const t = importCounts(model);
      say(`${plural(t.imports.unresolved, 'unresolved import')}, ${plural(t.unparsed.count, 'file')} not parsed, ${plural(t.imports.dynamic, 'dynamic import')} not followed (imports read by ${model.graph.parser}):`);
      for (const s of sums) {
        const st = model.importStats.get(s.area.name);
        if (!st || !(st.unresolved || st.unparsed.length || st.dynamic)) continue;
        say(`${s.area.name}: ${st.unresolved} unresolved, ${st.unparsed.length} not parsed, ${st.dynamic} dynamic`);
        for (const u of st.unresolvedList.slice(0, 100)) say(`  ${u.file}:${u.line} "${u.spec}"`);
        if (st.unresolvedList.length > 100) say(`  ...and ${st.unresolvedList.length - 100} more (areas --unresolved --json)`);
        if (st.unparsed.length) { say(`  not parsed: ${st.unparsed.slice(0, 20).map((u) => u.file).join(', ')}${st.unparsed.length > 20 ? `, ...and ${st.unparsed.length - 20} more` : ''}`); }
        if (st.dynamic) say(`  dynamic (not followed): ${st.dynamicList.slice(0, 5).map((d) => `${d.file}:${d.line}`).join(', ')}${st.dynamic > 5 ? `, ...and ${st.dynamic - 5} more` : ''}`);
      }
      return 0;
    }
    say(`${sums.length} areas (${config.areas ? `from ${rootRel}/specdoc.json` : 'from folders; name them in specdoc.json "areas"'}; imports read by ${model.graph.parser}):`);
    for (const s of sums) {
      const uses = model.uses.get(s.area.name) || new Map();
      say(`${s.area.name}  ${s.area.folders.map((f) => placeLabel(f, model.files)).join(', ')}  ${s.files.length} files, ${s.pages.length} pages${s.area.purpose ? `: ${s.area.purpose}` : ''}`);
      if (uses.size) say(`  uses ${[...uses].map(([b, l]) => `${b} (${l.length})`).join(', ')}`);
      if (s.usedBy.length) say(`  used by ${s.usedBy.join(', ')}`);
      const imp = importsText(importCounts(model, s.area.name));
      if (imp) say(`  ${imp}`);
    }
    const blind = blindSpots(importCounts(model));
    if (blind) say(`${blind} (list: ${tool} areas --unresolved)`);
    const loose = sourceFiles(model.files).filter((f) => !model.exempt(f) && !areaOf(f, model.areas));
    if (loose.length) say(`${loose.length} code files in no area, e.g. ${loose.slice(0, 3).join(', ')}`);
    return 0;
  }

  if (command === 'todo') {
    const todos = readTodos(root, projectRoot, config);
    if (opts.json) say(JSON.stringify(todos, null, 2));
    else todoText(todos, config).forEach(say);
    return 0;
  }

  if (command === 'usage') {
    const u = readUsage(projectRoot);
    if (opts.json) { const s = usageSummary(u); say(JSON.stringify({ summary: { ...s, line: stampLine(s) }, pages: usageRows(model, u), pairs: u.pairs }, null, 2)); return 0; }
    usageText(model, u).forEach(say);
    return 0;
  }

  if (command === 'prune') {
    if (opts.days !== undefined && !/^\d+$/.test(opts.days)) throw new UsageError('--days must be a whole number');
    const r = pruneSuggestions(model, readUsage(projectRoot), { days: opts.days === undefined ? PRUNE_DAYS : Number(opts.days) });
    if (opts.json) { say(JSON.stringify(r, null, 2)); return 0; }
    pruneText(r, tool).forEach(say);
    return 0;
  }

  if (command === 'survey') {
    const plan = surveyPlan(model, byId, { perArea: opts.perArea ? Number(opts.perArea) : 5, max: opts.max ? Number(opts.max) : 40 });
    const finish = () => {
      if (opts.json) { say(JSON.stringify(plan, null, 2)); return 0; }
      if (!opts.write) {
        say(`survey (dry run; --write to write it): ${plan.areas.length} areas, ${plan.pages.length} page drafts`);
        for (const a of plan.areas) say(`area ${a.name}: ${a.folders.map((f) => placeLabel(f, model.files)).join(', ')}, ${a.files} files${a.uses.length ? `, uses ${a.uses.join(', ')}` : ''}`);
        for (const p of plan.pages) say(`  ${p.id}${p.type ? ` (${p.type})` : ''}: ${p.code.join(', ') || '-'}${p.facts.length ? `; ${p.facts.length} facts` : ''}${p.changing ? ' (still changing: a page can wait, or use status: sketch)' : ''}`);
        return 0;
      }
      writeSurvey(plan, root, config).forEach(say);
      const fresh = loadPages(root);
      const ids = plan.pages.map((p) => p.id).filter((id) => fresh.byId.has(id));
      say(stampPages(fresh.byId, ids, projectRoot).lines.at(-1));
      fs.writeFileSync(path.join(root, 'INDEX.md'), renderIndex(loadPages(root).pages));
      say(`wrote ${rootRel}/INDEX.md`);
      if (config.llm.route !== 'api') { say(''); say(surveyBrief(plan, { tool, rootRel })); }
      return 0;
    };
    if (config.llm.route === 'api' && (opts.write || opts.json)) return fillWithModel(plan, model, config.llm, note).then(finish);
    return finish();
  }

  if (command === 'suggest') {
    const [id] = rest;
    if (!id) throw new UsageError('suggest needs a page id');
    const p = byId.get(id);
    if (!p) throw new UsageError(`no page with id "${id}"`);
    const facts = suggestFacts(p, model);
    if (opts.json) { say(JSON.stringify(facts, null, 2)); return 0; }
    if (!facts.length) { say(`no facts to suggest for ${id} (it states no current value of a constant in the files it names)`); return 0; }
    if (!opts.write) {
      say(`suggested facts for ${id} (each holds today; --write adds them):`);
      for (const f of facts) say(`  ${f.line}    # ${f.why}`);
      return 0;
    }
    const abs = path.join(root, p.file);
    const text = fs.readFileSync(abs, 'utf8');
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = facts.map((f) => f.line);
    const open = /^(\s*)(```|~~~)\s*facts\s*$/m.exec(text);
    const next = open ? text.slice(0, open.index + open[0].length) + eol + lines.join(eol) + text.slice(open.index + open[0].length)
      : text.replace(/(\r?\n)*$/, '') + eol + eol + ['```facts', ...lines, '```'].join(eol) + eol;
    fs.writeFileSync(abs, next);
    say(`added ${lines.length} facts to ${p.file}`);
    return 0;
  }

  if (command === 'decisions') {
    const file = opts.transcript;
    if (!file) throw new UsageError('decisions needs --transcript <session .jsonl> (Claude Code keeps them under ~/.claude/projects/)');
    const props = proposals(humanMessages(path.resolve(file)));
    if (opts.json) { say(JSON.stringify(props, null, 2)); return 0; }
    if (!props.length) { say('no decision-like messages found'); return 0; }
    if (config.llm.route !== 'api') { say(proposalBrief(props, { tool, root: rootRel })); return 0; }
    const schema = { type: 'object', additionalProperties: false, required: ['pages'], properties: { pages: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'title', 'summary', 'quote', 'date', 'body'], properties: { id: { type: 'string' }, title: { type: 'string' }, summary: { type: 'string' }, quote: { type: 'string' }, date: { type: 'string' }, body: { type: 'string' } } } } } };
    const existing = pages.filter((p) => p.type === 'decision').map((p) => `${p.id}: ${p.summary}`).join('\n') || '(none)';
    const prompt = ['From what the human said below, draft design pages for the real decisions only (skip questions, chatter and task instructions).',
      'Each page: a kebab-case id, a title, a one-line summary of the decision, the human\'s exact words as quote (verbatim, never reworded), the date, and a short body (what was decided, what it rules out).',
      'Skip decisions already covered by these existing decision pages:', existing, '', 'What the human said:',
      ...props.flatMap((p) => p.quotes.map((q) => `- (${(p.time || '').slice(0, 10)}) "${q}"`))].join('\n');
    return askJson(config.llm, prompt, schema).then((r) => {
      const dir = path.join(projectRoot, '.specdoctor', 'proposed');
      fs.mkdirSync(dir, { recursive: true });
      for (const d of r.pages) {
        const text = ['---', `id: ${d.id}`, `title: ${d.title}`, 'status: live', `summary: ${d.summary}`, 'type: decision', '---',
          `> "${d.quote}" (the human, ${d.date})`, '', d.body, ''].join('\n');
        fs.writeFileSync(path.join(dir, `${d.id}.md`), text);
        say(`proposed ${slash(path.relative(projectRoot, path.join(dir, `${d.id}.md`)))}: ${d.summary}`);
      }
      if (r.pages.length) say(`Read them; move the ones that are right into ${rootRel}/ and run ${tool} index. Delete the rest.`);
      return 0;
    });
  }

  if (command === 'comment') {
    const [spec, ...words] = rest;
    if (!spec || !words.length) throw new UsageError('comment needs a target (<page-id> | area:NAME | file:PATH | project) and the text');
    let target;
    try { target = parseTarget(spec); } catch (e) { throw new UsageError(e.message); }
    if (target.kind === 'page' && !byId.has(target.id)) throw new UsageError(`no page with id "${target.id}" (to comment on an area use area:NAME)`);
    if (target.kind === 'area' && !model.areas.some((a) => a.name === target.id)) throw new UsageError(`no area "${target.id}" (areas: ${model.areas.map((a) => a.name).join(', ') || 'none'})`);
    const t = createThread(projectRoot, target, words.join(' '));
    if (opts.json) say(JSON.stringify(t, null, 2));
    else say(`comment ${t.id} on ${target.kind === 'project' ? 'project' : `${target.kind} ${target.id}`}: delivered to the next session that touches the project`);
    return 0;
  }

  if (command === 'comments') {
    const list = listThreads(projectRoot, opts.all ? null : ['open']);
    if (opts.json) { say(JSON.stringify(list, null, 2)); return 0; }
    if (!list.length) { say(opts.all ? 'no comments' : 'no open comments (--all shows answered and closed)'); return 0; }
    for (const t of list) {
      say(`${t.id}  ${t.status}  ${t.target.kind === 'project' ? 'project' : `${t.target.kind} ${t.target.id}`}  ${t.at.slice(0, 16).replace('T', ' ')}  ${oneLine(t.text, 200)}`);
      for (const a of t.answers) say(`    ${a.by}: ${oneLine(a.text, 200)}`);
    }
    return 0;
  }

  if (command === 'answer' || command === 'close') {
    const [id, ...words] = rest;
    if (!id || (command === 'answer' && !words.length)) throw new UsageError(command === 'answer' ? 'answer needs a comment id and the text' : 'close needs a comment id');
    try {
      const t = command === 'answer' ? answerThread(projectRoot, id, words.join(' ')) : closeThread(projectRoot, id);
      say(`comment ${t.id} ${t.status}`);
    } catch (e) { throw new UsageError(e.message); }
    return 0;
  }

  if (command === 'serve') {
    const port = opts.port === undefined ? 4317 : Number(opts.port);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new UsageError('--port must be a port number (0 to 65535)');
    return startServer({ root, projectRoot, port, tool, open: opts.open, io, signals: true }).then((s) => s.stopped);
  }

  if (command === 'map') {
    const data = mapData(model, byId, { tool });
    if (opts.json) { say(JSON.stringify(data, null, 2)); return 0; }
    const asked = opts.skin || config.map.skin || 'paper';
    const skin = SKINS[asked] ? asked : 'paper';
    if (skin !== asked) note(`warning: unknown skin "${asked}" (skins: ${Object.keys(SKINS).join(', ')}); using paper`);
    const out = path.resolve(opts.out || path.join(projectRoot, '.specdoctor', 'map.html'));
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const html = renderMap(data, { skin });
    fs.writeFileSync(out, html);
    say(`wrote ${slash(path.relative(process.cwd(), out)) || slash(out)} (${Math.round(html.length / 1024)} KB; ${data.areas.length} areas, ${data.pages.length} pages, ${data.files.length} files)`);
    return 0;
  }
  throw new UsageError(`unknown command "${command}"`);
}


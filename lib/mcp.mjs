// specdoctor as an MCP server: `node specdoc.mjs mcp`. JSON-RPC 2.0 over stdio, one JSON message per line, written by hand
// (no SDK, no dependencies). Read-only tools only. stdout carries nothing but JSON-RPC; everything else goes to stderr.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UsageError, loadConfig, loadPages, slash, toolCommand, isOutside, installKind, check, pageRecords, pageFacts } from '../specdoc.mjs';
import { projectModel, claimList, claimsOf } from './project.mjs';
import { overview, areaSummaries, importCounts, importsJson, importsText, areaCard, areaData } from './overview.mjs';
import { pageCard } from './hooks.mjs';

export const PROTOCOL_VERSION = '2025-06-18';
const OLDER_VERSIONS = ['2025-03-26', '2024-11-05'];
const TOOL_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'specdoc.mjs');

// The server reports the package's own version, so the two never drift (0.0.0 when package.json is not next to the tool).
export function readVersion(file = path.join(path.dirname(TOOL_FILE), 'package.json')) {
  try { const v = JSON.parse(fs.readFileSync(file, 'utf8')).version; return typeof v === 'string' && v ? v : '0.0.0'; } catch { return '0.0.0'; }
}
export const SERVER_VERSION = readVersion();

const str = (description) => ({ type: 'string', description });
const schema = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false });

// What the tools see: pages, config and model are read fresh on every call, so edits show at once.
function load(root, projectRoot) {
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error(`pages root not found: ${slash(root)}`);
  const config = loadConfig(root);
  const { pages, byId } = loadPages(root);
  return { config, pages, byId, model: projectModel(root, projectRoot, config, pages), tool: toolCommand(root, projectRoot) };
}

const TOOLS = [
  {
    name: 'overview',
    title: 'Project overview',
    description: 'One-screen overview of the project: what it is, how much of the plan is built, how much is proved, the areas that matter now, what is owed (code with no page, pages to re-read) and what is planned. Call this first in a session, before reading or changing code. With `area`, one area instead: its purpose, folders, pages, owed and planned work, what it uses and what uses it, recent changes.',
    inputSchema: schema({ area: str('Optional: one area to open (an area name, one of its folders, or a path inside it).') }),
    run: (a, { model, byId, tool }) => {
      if (a.area !== undefined && a.area !== '') {
        const cache = {};
        const text = areaCard(model, String(a.area), { byId, tool, cache });
        return { text, data: { ...areaData(model, String(a.area), { byId, cache }), text } };
      }
      const r = overview(model, byId, { tool });
      return { text: r.text, data: { text: r.text, progress: r.health.progress, trust: { confirmed: r.health.confirmed, changed: r.health.changed, wrong: r.health.wrong, owed: r.health.owed }, unclaimed: r.unclaimed.length } };
    },
  },
  {
    name: 'pages_for_file',
    title: 'Pages that describe a file',
    description: 'The design pages that claim a code file (id, status, summary, facts, where the page lives). Call this BEFORE reading or editing a code file, so you know what the design says it must do. Says so when no page claims the file; then write or extend a page.',
    inputSchema: schema({ path: str('File path, relative to the project root (e.g. lib/hooks.mjs).') }, ['path']),
    run: (a, { pages, tool }, { root, projectRoot }) => {
      if (typeof a.path !== 'string' || !a.path) throw new Error('path is required (a file path relative to the project root)');
      const abs = path.resolve(projectRoot, a.path);
      if (isOutside(projectRoot, abs)) throw new Error(`${a.path} is outside the project`);
      const rel = slash(path.relative(projectRoot, abs));
      const claims = claimsOf(rel, claimList(pages, projectRoot));
      const list = claims.map((c) => ({ id: c.page.id, status: c.page.status, title: c.page.title, summary: c.page.summary, page: slash(path.relative(projectRoot, path.join(root, c.page.file))), anchors: c.anchors }));
      const text = claims.length
        ? [`${rel} is described by:`, ...claims.map((c) => pageCard(c.page, root, projectRoot, c.whole ? [] : c.anchors))].join('\n')
        : `${rel}: no page claims it (write or extend a page and claim it: ${tool} claim <id> ${rel})`;
      return { text, data: { file: rel, pages: list } };
    },
  },
  {
    name: 'read_page',
    title: 'Read a design page',
    description: 'The full text of one design page (header and body) plus the result of each of its facts (ok or failing, with the actual value). Call this to read what the design says, or to see whether the code still agrees (a failing fact is a real disagreement).',
    inputSchema: schema({ id: str('Page id, e.g. "hooks" (see list_pages or search_pages).') }, ['id']),
    run: (a, { byId, model }, { projectRoot }) => {
      const p = byId.get(a.id);
      if (!p) throw new Error(`no page with id "${a.id}" (try list_pages or search_pages)`);
      const text = fs.readFileSync(p.abs, 'utf8');
      const facts = (pageFacts(p, projectRoot, false, model) || []).map(({ line, ok, actual }) => ({ line, ok, actual }));
      const lines = facts.length ? ['', '--- fact results ---', ...facts.map((f) => `${f.ok ? 'ok  ' : 'FAIL'} ${f.line}${f.ok ? '' : `  (actual: ${f.actual})`}`)] : [];
      return { text: [text.trimEnd(), ...lines].join('\n'), data: { id: p.id, title: p.title, status: p.status, type: p.type || '', file: p.file, links: p.links, code: p.code, text, facts } };
    },
  },
  {
    name: 'list_pages',
    title: 'List design pages',
    description: 'The design pages, one row each: id, title, status, type, area and summary. Optional filters. Call this to see what is planned, built or decided before starting work; use search_pages to find a topic.',
    inputSchema: schema({ status: str('Only pages with this status (planned, built, on-preview, live, dropped, superseded).'), type: str('Only pages of this type (e.g. decision).'), area: str('Only pages in this area.') }),
    run: (a, { pages, byId, model, config }, { projectRoot }) => {
      const rows = pageRecords(pages, byId, projectRoot, config, model)
        .map((r) => ({ id: r.id, title: r.title, status: r.status, type: r.type || '', area: byId.get(r.id).fields.area || '', summary: r.summary }))
        .filter((r) => (!a.status || r.status === a.status) && (!a.type || r.type === a.type) && (!a.area || r.area === a.area));
      return { text: rows.length ? rows.map((r) => `${r.id}  ${r.status}${r.type ? ` ${r.type}` : ''}  ${r.title}: ${r.summary}`).join('\n') : 'no pages match', data: { pages: rows } };
    },
  },
  {
    name: 'search_pages',
    title: 'Search design pages',
    description: 'Case-insensitive text search over page titles, summaries and bodies; the 20 best matches, each with a snippet. Call this when you do not know which page covers a topic.',
    inputSchema: schema({ query: str('Words to look for (all must appear, in any order).') }, ['query']),
    run: (a, { pages }) => {
      const words = String(a.query || '').toLowerCase().split(/\s+/).filter(Boolean);
      if (!words.length) throw new Error('query is required');
      const hits = [];
      for (const p of pages) {
        if (!p.id) continue;
        const title = p.title.toLowerCase(), summary = p.summary.toLowerCase(), body = p.body.toLowerCase();
        if (!words.every((w) => title.includes(w) || summary.includes(w) || body.includes(w))) continue;
        const score = words.reduce((n, w) => n + (title.includes(w) ? 10 : 0) + (summary.includes(w) ? 5 : 0) + Math.min(5, body.split(w).length - 1), 0);
        const at = body.indexOf(words.find((w) => body.includes(w)) || '\u0000');
        const snippet = at < 0 ? '' : p.body.slice(Math.max(0, at - 60), at + 100).replace(/\s+/g, ' ').trim();
        hits.push({ id: p.id, title: p.title, status: p.status, summary: p.summary, snippet, score });
      }
      hits.sort((x, y) => y.score - x.score || x.id.localeCompare(y.id));
      const top = hits.slice(0, 20).map(({ score, ...r }) => r);
      return { text: top.length ? top.map((r) => `${r.id}  ${r.status}  ${r.title}: ${r.summary}${r.snippet ? `\n    ...${r.snippet}...` : ''}`).join('\n') : `no page matches "${a.query}"`, data: { total: hits.length, pages: top } };
    },
  },
  {
    name: 'check',
    title: 'Check pages against the code',
    description: 'Runs the specdoctor check: broken pages, failing facts, stale claims, size and link problems. Returns errors and warnings as structured data with a text summary. Call this after changing code or pages to see where the design and the code disagree. It does not change any file.',
    inputSchema: schema({ planned: { type: 'boolean', description: 'Also report facts of planned pages (as info).' } }),
    run: (a, ctx, { root, projectRoot }) => {
      const r = check(root, projectRoot, { planned: !!a.planned });
      const label = { error: 'ERROR', warning: 'WARN', info: 'INFO' };
      const text = [...r.errors, ...r.warnings, ...(r.info || [])].map((f) => `${label[f.level]} ${f.file}: ${f.message}`);
      text.push(`${r.pageCount} pages, ${r.errors.length} errors, ${r.warnings.length} warnings${r.staleCount ? `, ${r.staleCount} changed since stamped` : ''}`);
      return { text: text.join('\n'), data: { ok: r.ok, pageCount: r.pageCount, staleCount: r.staleCount || 0, errors: r.errors, warnings: r.warnings, ...(a.planned ? { info: r.info } : {}) } };
    },
  },
  {
    name: 'areas',
    title: 'Project areas',
    description: 'The areas of the project (named groups of folders): how many files and pages each has, and which area uses which (from imports), plus the imports that could not be resolved and the files not parsed (so a clean boundary is not read as a complete one). Call this to find where something belongs or what a change could affect.',
    inputSchema: schema(),
    run: (a, { model }) => {
      const data = areaSummaries(model).map((s) => ({
        name: s.area.name, folders: s.area.folders, purpose: s.area.purpose || '', files: s.files.length, pages: s.pages.map((p) => p.id),
        uses: Object.fromEntries((s.uses || []).map((u) => [u, (model.uses.get(s.area.name)?.get(u) || []).length])), usedBy: s.usedBy,
        ...importsJson(model, s.area.name),
      }));
      const text = data.map((d) => `${d.name}  ${d.folders.join(', ')}  ${d.files} files, ${d.pages.length} pages${d.purpose ? `: ${d.purpose}` : ''}${Object.keys(d.uses).length ? `\n  uses ${Object.entries(d.uses).map(([k, n]) => `${k} (${n})`).join(', ')}` : ''}${d.usedBy.length ? `\n  used by ${d.usedBy.join(', ')}` : ''}${importsText(importCounts(model, d.name)) ? `\n  ${importsText(importCounts(model, d.name))}` : ''}`).join('\n');
      return { text: text || 'no areas', data: { areas: data } };
    },
  },
];

const toolList = () => TOOLS.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } }));

// One JSON-RPC message in, the response object out (null for a notification).
export function handle(msg, env) {
  const reply = (id, result) => ({ jsonrpc: '2.0', id, result });
  const fail = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.method !== 'string') return fail(msg && typeof msg === 'object' && !Array.isArray(msg) && msg.id !== undefined ? msg.id : null, -32600, 'Invalid Request');
  const isNote = msg.id === undefined || msg.id === null;
  const params = msg.params && typeof msg.params === 'object' ? msg.params : {};
  switch (msg.method) {
    case 'initialize': {
      if (isNote) return null;
      const want = params.protocolVersion;
      return reply(msg.id, {
        protocolVersion: [PROTOCOL_VERSION, ...OLDER_VERSIONS].includes(want) ? want : PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: 'specdoctor', title: 'specdoctor', version: SERVER_VERSION },
        instructions: 'specdoctor keeps design pages honest against the code. Start with overview; before reading or editing a code file call pages_for_file; read_page gives a full page and its fact results; check shows where pages and code disagree. All tools are read-only.',
      });
    }
    case 'ping': return isNote ? null : reply(msg.id, {});
    case 'tools/list': return isNote ? null : reply(msg.id, { tools: toolList() });
    case 'tools/call': {
      if (isNote) return null;
      const tool = TOOLS.find((t) => t.name === params.name);
      if (!tool) return fail(msg.id, -32602, `Unknown tool: ${params.name}`);
      try {
        const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
        for (const k of tool.inputSchema.required) if (args[k] === undefined) throw new Error(`missing required argument "${k}"`);
        const out = tool.run(args, load(env.root, env.projectRoot), env);
        return reply(msg.id, { content: [{ type: 'text', text: out.text }], ...(out.data ? { structuredContent: out.data } : {}), isError: false });
      } catch (e) {
        return reply(msg.id, { content: [{ type: 'text', text: e instanceof Error ? e.message : String(e) }], isError: true });
      }
    }
    default:
      if (msg.method.startsWith('notifications/') || isNote) return null; // notifications/initialized, cancelled, ...
      return fail(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}

// `specdoc mcp`: reads one JSON message per line from stdin until it closes. Resolves to the exit code.
export function runMcp({ root, projectRoot, io = process }) {
  const send = (obj) => io.stdout.write(JSON.stringify(obj) + '\n');
  const log = (s) => io.stderr.write(`specdoctor mcp: ${s}\n`);
  const env = { root, projectRoot };
  const line = (text) => {
    if (!text.trim()) return;
    let msg;
    try { msg = JSON.parse(text); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); return; }
    try { const r = handle(msg, env); if (r) send(r); } catch (e) {
      log(e.stack || e.message);
      send({ jsonrpc: '2.0', id: msg && msg.id !== undefined ? msg.id : null, error: { code: -32603, message: 'Internal error' } });
    }
  };
  return new Promise((resolve) => {
    let buf = '';
    io.stdin.setEncoding('utf8');
    io.stdin.on('data', (chunk) => { buf += chunk; let i; while ((i = buf.indexOf('\n')) >= 0) { line(buf.slice(0, i)); buf = buf.slice(i + 1); } });
    io.stdin.on('end', () => { line(buf); resolve(0); });
    log(`serving ${slash(root)} (protocol ${PROTOCOL_VERSION})`);
  });
}

// ---------- init --mcp ----------

// The server entry for this checkout: the tool path relative to the project when it lives in it, else absolute.
// The server entry. Default: this checkout's own copy (relative to the project when it lives in it, else absolute). With npx
// (or when this copy was installed under node_modules): `npx -y specdoctor mcp`, for projects that do not vendor the tool.
// A global install (`npm install -g specdoctor`) gives `specdoc mcp`, run from the PATH. On Windows a command that is an npm
// shim (npx, specdoc) is started through `cmd /c`, as Claude Code needs for local servers there.
export function mcpEntry(root, projectRoot, { npx = /[\\/]node_modules[\\/]/.test(TOOL_FILE), platform = process.platform } = {}) {
  const rootRel = slash(path.relative(projectRoot, root));
  const rootArgs = rootRel && rootRel !== 'docs/pages' ? ['--root', isOutside(projectRoot, root) ? slash(root) : rootRel] : [];
  const shim = (command, args) => (platform === 'win32' ? { command: 'cmd', args: ['/c', command, ...args] } : { command, args });
  if (npx && installKind(projectRoot, TOOL_FILE) === 'global') return shim('specdoc', ['mcp', ...rootArgs]);
  if (npx) return shim('npx', ['-y', 'specdoctor', 'mcp', ...rootArgs]);
  const tool = isOutside(projectRoot, TOOL_FILE) ? slash(TOOL_FILE) : slash(path.relative(projectRoot, TOOL_FILE));
  return { command: 'node', args: [tool, 'mcp', ...rootArgs] };
}

// .mcp.json text with our server merged in (other servers kept; the old text back unchanged when it is already there).
export function mergeMcpJson(oldText, entry) {
  const data = oldText && oldText.trim() ? JSON.parse(oldText) : {};
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('top level is not an object');
  if (data.mcpServers !== undefined && (typeof data.mcpServers !== 'object' || data.mcpServers === null || Array.isArray(data.mcpServers))) throw new Error('"mcpServers" is not an object');
  const same = JSON.stringify(data.mcpServers?.specdoctor) === JSON.stringify(entry);
  if (same) return oldText;
  data.mcpServers = { ...(data.mcpServers || {}), specdoctor: entry };
  return JSON.stringify(data, null, 2) + '\n';
}

export function mcpSnippets(entry) {
  return [
    'Cursor: put this in .cursor/mcp.json (project) or ~/.cursor/mcp.json:',
    JSON.stringify({ mcpServers: { specdoctor: entry } }, null, 2),
    'Codex: add this to ~/.codex/config.toml:',
    `[mcp_servers.specdoctor]\ncommand = ${JSON.stringify(entry.command)}\nargs = [${entry.args.map((x) => JSON.stringify(x)).join(', ')}]`,
  ];
}

// init --mcp: merges .mcp.json at the project root (Claude Code) and prints the Cursor and Codex snippets.
export function installMcp(root, projectRoot, opts = {}) {
  const file = path.join(projectRoot, '.mcp.json');
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const entry = mcpEntry(root, projectRoot, opts.npx === undefined ? undefined : { npx: opts.npx });
  let text;
  try { text = mergeMcpJson(old, entry); } catch (e) { throw new UsageError(`.mcp.json is not usable (${e.message})`); }
  const lines = [];
  if (text === old) lines.push('specdoctor MCP server already in .mcp.json');
  else { fs.writeFileSync(file, text); lines.push(`${old ? 'updated' : 'created'} .mcp.json: MCP server "specdoctor" (${entry.command} ${entry.args.join(' ')})`); }
  lines.push(...mcpSnippets(entry));
  return lines;
}

// Tests for lib/mcp.mjs: spawn `specdoc mcp` against a small temp project and talk JSON-RPC to it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { main } from './specdoc.mjs';
import { mergeMcpJson, mcpEntry } from './lib/mcp.mjs';

const TOOL = path.join(path.dirname(fileURLToPath(import.meta.url)), 'specdoc.mjs');

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoc-mcp-'));
  fs.mkdirSync(path.join(dir, '.git'));
  fs.mkdirSync(path.join(dir, 'docs', 'pages'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src', 'a.js'), 'export const LIMIT = 5;\n');
  fs.writeFileSync(path.join(dir, 'src', 'b.js'), 'export const B = 1;\n');
  fs.writeFileSync(path.join(dir, 'docs', 'pages', 'specdoc.json'), JSON.stringify({ coverage: { src: ['src'] } }));
  const page = (id, status, extra, body) => fs.writeFileSync(path.join(dir, 'docs', 'pages', `${id}.md`), `---\nid: ${id}\ntitle: Page ${id}\nstatus: ${status}\nsummary: Summary of ${id} about widgets.\n${extra}---\n${body}\n`);
  page('alpha', 'built', 'code: [src/a.js]\n', 'The limit is five.\n\n```facts\nsrc/a.js: LIMIT = 5\n```');
  page('beta', 'planned', 'type: decision\narea: core\n', 'A decision about gadgets.');
  return dir;
}

// Sends the lines, closes stdin, returns { out: raw stdout, msgs: parsed lines, err }.
function session(dir, lines) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [TOOL, 'mcp', '--project', dir, '--root', path.join(dir, 'docs', 'pages')], { cwd: dir });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', () => resolve({ out, err, msgs: out.split('\n').filter(Boolean).map((l) => JSON.parse(l)) }));
    p.stdin.end(lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n');
  });
}
const call = (id, name, args = {}) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });

test('initialize, tools/list and every tool against a small project', async () => {
  const dir = fixture();
  const r = await session(dir, [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'ping' },
    { jsonrpc: '2.0', id: 3, method: 'tools/list' },
    call(4, 'overview'), call(5, 'pages_for_file', { path: 'src/a.js' }), call(6, 'pages_for_file', { path: 'src/b.js' }),
    call(7, 'read_page', { id: 'alpha' }), call(8, 'list_pages', { status: 'planned' }), call(9, 'search_pages', { query: 'GADGETS' }),
    call(10, 'check'), call(11, 'areas'), call(12, 'read_page', { id: 'nope' }), call(13, 'pages_for_file', {}), call(14, 'no_such_tool'),
  ]);
  const by = Object.fromEntries(r.msgs.map((m) => [m.id, m]));
  assert.equal(r.msgs.length, 14, 'one reply per request, none for the notification');
  assert.equal(by[1].result.protocolVersion, '2025-06-18');
  assert.equal(by[1].result.serverInfo.name, 'specdoctor');
  assert.deepEqual(by[1].result.capabilities, { tools: {} });
  assert.deepEqual(by[2].result, {});
  assert.deepEqual(by[3].result.tools.map((t) => t.name), ['overview', 'pages_for_file', 'read_page', 'list_pages', 'search_pages', 'check', 'areas']);
  for (const t of by[3].result.tools) { assert.ok(t.description.length > 40); assert.equal(t.inputSchema.type, 'object'); }
  assert.ok(by[4].result.content[0].text.length > 20);
  assert.equal(by[5].result.structuredContent.pages[0].id, 'alpha');
  assert.match(by[5].result.content[0].text, /alpha/);
  assert.deepEqual(by[6].result.structuredContent.pages, []);
  assert.match(by[6].result.content[0].text, /no page claims it/);
  assert.equal(by[7].result.structuredContent.facts[0].ok, true);
  assert.match(by[7].result.content[0].text, /fact results/);
  assert.deepEqual(by[8].result.structuredContent.pages.map((p) => p.id), ['beta']);
  assert.equal(by[8].result.structuredContent.pages[0].area, 'core');
  assert.deepEqual(by[9].result.structuredContent.pages.map((p) => p.id), ['beta']);
  assert.equal(by[10].result.structuredContent.pageCount, 2);
  assert.ok(Array.isArray(by[10].result.structuredContent.errors) && Array.isArray(by[10].result.structuredContent.warnings));
  assert.ok(Array.isArray(by[11].result.structuredContent.areas));
  assert.equal(by[12].result.isError, true);
  assert.equal(by[13].result.isError, true);
  assert.equal(by[14].error.code, -32602);
});

test('a failing fact shows in read_page and check', async () => {
  const dir = fixture();
  fs.writeFileSync(path.join(dir, 'src', 'a.js'), 'export const LIMIT = 6;\n');
  const r = await session(dir, [call(1, 'read_page', { id: 'alpha' }), call(2, 'check')]);
  assert.equal(r.msgs[0].result.structuredContent.facts[0].ok, false);
  assert.match(r.msgs[0].result.content[0].text, /FAIL/);
  assert.equal(r.msgs[1].result.structuredContent.ok, false);
  assert.ok(r.msgs[1].result.structuredContent.errors.length >= 1);
});

test('malformed JSON, unknown methods and bad requests; stdout is only JSON-RPC', async () => {
  const dir = fixture();
  const r = await session(dir, ['{not json', '', { jsonrpc: '2.0', id: 1, method: 'no/such' }, { jsonrpc: '2.0', method: 'no/such/note' }, '[1,2]', '{"id":5}', { jsonrpc: '2.0', id: 2, method: 'ping' }]);
  assert.equal(r.msgs[0].error.code, -32700);
  assert.equal(r.msgs[0].id, null);
  assert.equal(r.msgs[1].error.code, -32601);
  assert.equal(r.msgs[1].id, 1);
  assert.equal(r.msgs[2].error.code, -32600);
  assert.equal(r.msgs[3].error.code, -32600);
  assert.deepEqual(r.msgs[4], { jsonrpc: '2.0', id: 2, result: {} });
  assert.equal(r.msgs.length, 5);
  for (const line of r.out.split('\n').filter(Boolean)) assert.equal(JSON.parse(line).jsonrpc, '2.0');
  assert.match(r.err, /serving/);
});

test('a missing pages root is a tool error, not a crash', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoc-mcp-empty-'));
  fs.mkdirSync(path.join(dir, '.git'));
  const r = await session(dir, [call(1, 'overview'), { jsonrpc: '2.0', id: 2, method: 'ping' }]);
  assert.equal(r.msgs[0].result.isError, true);
  assert.deepEqual(r.msgs[1].result, {});
});

test('init --mcp creates and merges .mcp.json, keeps other servers, is idempotent', () => {
  const dir = fixture();
  const root = path.join(dir, 'docs', 'pages');
  const run = () => {
    const io = { out: '', stdout: { write(s) { io.out += s; } }, stderr: { write() {} } };
    const code = main(['init', '--mcp', '--root', root, '--project', dir], io);
    return { code, out: io.out };
  };
  const file = path.join(dir, '.mcp.json');
  fs.writeFileSync(file, JSON.stringify({ mcpServers: { other: { command: 'x', args: [] } }, keep: 1 }));
  const a = run();
  assert.equal(a.code, 0);
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(Object.keys(j.mcpServers).sort(), ['other', 'specdoctor']);
  assert.equal(j.keep, 1);
  assert.equal(j.mcpServers.specdoctor.command, 'node');
  assert.ok(j.mcpServers.specdoctor.args.includes('mcp'));
  assert.match(a.out, /mcp_servers\.specdoctor/);
  assert.match(a.out, /\.cursor\/mcp\.json/);
  const before = fs.readFileSync(file, 'utf8');
  const b = run();
  assert.match(b.out, /already in \.mcp\.json/);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});

test('mergeMcpJson: new file, bad json, wrong shapes', () => {
  const entry = { command: 'node', args: ['specdoc.mjs', 'mcp'] };
  assert.deepEqual(JSON.parse(mergeMcpJson('', entry)), { mcpServers: { specdoctor: entry } });
  assert.throws(() => mergeMcpJson('{nope', entry));
  assert.throws(() => mergeMcpJson('[]', entry));
  assert.throws(() => mergeMcpJson('{"mcpServers": []}', entry));
  assert.deepEqual(mcpEntry(path.resolve('docs/pages'), path.resolve('.')).args.slice(-1), ['mcp']);
});

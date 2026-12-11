// Tests for packaging: package.json, server.json, the files list, the MCP server version, and running through a linked path.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SERVER_VERSION, readVersion, mcpEntry } from './lib/mcp.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

test('toolCommand: vendored runs by path; installed in the project, npx specdoc; from the npx cache, npx -y specdoctor', async () => {
  const { toolCommand } = await import('./specdoc.mjs');
  const proj = path.resolve(os.tmpdir(), 'tc-proj');
  const pages = path.join(proj, 'docs', 'pages');
  assert.equal(toolCommand(pages, proj, path.join(proj, 'tools', 'specdoc', 'specdoc.mjs')), 'node tools/specdoc/specdoc.mjs');
  assert.equal(toolCommand(pages, proj, path.join(proj, 'node_modules', 'specdoctor', 'specdoc.mjs')), 'npx specdoc');
  const cache = path.resolve(os.tmpdir(), 'npm-cache', '_npx', 'abc', 'node_modules', 'specdoctor', 'specdoc.mjs');
  assert.equal(toolCommand(pages, proj, cache), 'npx -y specdoctor');
  assert.equal(toolCommand(path.join(proj, 'design'), proj, cache), 'npx -y specdoctor --root design');
  // a checkout of specdoctor used on another project keeps running that checkout
  assert.equal(toolCommand(pages, proj, path.resolve(os.tmpdir(), 'elsewhere', 'specdoctor', 'specdoc.mjs')), 'node ../elsewhere/specdoctor/specdoc.mjs');
  // a global install (npm install -g): plain `specdoc` from the PATH
  const global = path.resolve(os.tmpdir(), 'AppData', 'Roaming', 'npm', 'node_modules', 'specdoctor', 'specdoc.mjs');
  assert.equal(toolCommand(pages, proj, global), 'specdoc');
  assert.equal(toolCommand(path.join(proj, 'design'), proj, global), 'specdoc --root design');
});

test('installKind: path, project, npx, global', async () => {
  const { installKind } = await import('./specdoc.mjs');
  const proj = path.resolve(os.tmpdir(), 'ik-proj');
  assert.equal(installKind(proj, path.join(proj, 'tools', 'specdoc', 'specdoc.mjs')), 'path');
  assert.equal(installKind(proj, path.join(proj, 'node_modules', 'specdoctor', 'specdoc.mjs')), 'project');
  assert.equal(installKind(proj, path.resolve(os.tmpdir(), 'cache', '_npx', 'a', 'node_modules', 'specdoctor', 'specdoc.mjs')), 'npx');
  assert.equal(installKind(proj, path.resolve(os.tmpdir(), 'npm', 'node_modules', 'specdoctor', 'specdoc.mjs')), 'global');
});
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(HERE, f), 'utf8'));
const pkg = readJson('package.json');
const server = readJson('server.json');

test('package.json, server.json and the MCP server agree on name and version', () => {
  assert.equal(pkg.name, 'specdoctor');
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(server.version, pkg.version);
  assert.equal(server.packages[0].version, pkg.version);
  assert.equal(server.packages[0].identifier, pkg.name);
  assert.equal(server.packages[0].registryType, 'npm');
  assert.equal(server.name, pkg.mcpName);
  assert.ok(server.description.length <= 100, 'the registry limits description to 100 characters');
  assert.equal(SERVER_VERSION, pkg.version);
});

test('readVersion falls back when package.json is missing or has no version', () => {
  assert.equal(readVersion(path.join(os.tmpdir(), 'no-such-dir', 'package.json')), '0.0.0');
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'specdoc-pkg-')), 'package.json');
  fs.writeFileSync(f, '{"name":"x"}');
  assert.equal(readVersion(f), '0.0.0');
  fs.writeFileSync(f, '{nope');
  assert.equal(readVersion(f), '0.0.0');
});

test('package.json has no dependencies and no install scripts', () => {
  for (const k of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) assert.equal(pkg[k], undefined, k);
  for (const s of ['preinstall', 'install', 'postinstall', 'prepare', 'prepublish']) assert.equal(pkg.scripts?.[s], undefined, s);
  assert.equal(pkg.bin.specdoc, 'specdoc.mjs');
  assert.equal(pkg.bin.specdoctor, 'specdoc.mjs');
  assert.ok(fs.readFileSync(path.join(HERE, 'specdoc.mjs'), 'utf8').startsWith('#!/usr/bin/env node\n'), 'LF shebang');
});

// Every file specdoc.mjs reaches: static imports, plus the assets lib/ reads next to itself.
function reachable() {
  const seen = new Set();
  const visit = (rel) => {
    if (seen.has(rel)) return;
    seen.add(rel);
    if (!/\.mjs$/.test(rel)) return;
    const text = fs.readFileSync(path.join(HERE, rel), 'utf8');
    const dir = path.posix.dirname(rel);
    for (const m of text.matchAll(/(?:from|import\s*\(?)\s*'(\.{1,2}\/[^']+)'/g)) visit(path.posix.normalize(path.posix.join(dir, m[1])));
    for (const m of text.matchAll(/path\.join\(HERE, '([^']+)'\)/g)) visit(path.posix.normalize(path.posix.join(dir, m[1])));
  };
  visit('specdoc.mjs');
  return [...seen];
}

test('the files list covers everything specdoc.mjs imports or reads', () => {
  const files = reachable();
  assert.ok(files.length > 15 && files.includes('lib/mcp.mjs') && files.includes('lib/map.css'), files.join(', '));
  const covered = (f) => pkg.files.some((e) => (e.endsWith('/') ? f.startsWith(e) : f === e));
  for (const f of files) {
    assert.ok(fs.existsSync(path.join(HERE, f)), `${f} exists`);
    assert.ok(covered(f), `${f} is not in package.json "files"`);
  }
  for (const e of pkg.files) assert.ok(fs.existsSync(path.join(HERE, e)), `files entry ${e} exists`);
});

test('init --mcp entry: local path by default, npx form on request', () => {
  const root = path.resolve(HERE, 'docs', 'pages');
  assert.deepEqual(mcpEntry(root, HERE, { npx: true, platform: 'linux' }), { command: 'npx', args: ['-y', 'specdoctor', 'mcp'] });
  // Windows: an npm shim starts through cmd /c (Claude Code's requirement for local servers there)
  assert.deepEqual(mcpEntry(root, HERE, { npx: true, platform: 'win32' }), { command: 'cmd', args: ['/c', 'npx', '-y', 'specdoctor', 'mcp'] });
  const local = mcpEntry(root, HERE, { npx: false });
  assert.equal(local.command, 'node');
  assert.deepEqual(local.args, ['specdoc.mjs', 'mcp']);
  assert.deepEqual(mcpEntry(path.join(HERE, 'x', 'pages'), HERE, { npx: true }).args.slice(-2), ['--root', 'x/pages']);
});

test('runs when started through a linked folder (what an npx bin link is), from another cwd', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoc-link-'));
  const link = path.join(dir, 'linked');
  try { fs.symlinkSync(HERE, link, 'junction'); } catch { return; } // no link rights: nothing to test here
  const r = spawnSync(process.execPath, [path.join(link, 'specdoc.mjs'), '--help'], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout + r.stderr, /specdoc/);
});

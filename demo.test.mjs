// The demo (examples/demo) ships broken on purpose. This copies it to a temp dir, checks that exactly the three documented
// problems show, applies the three fixes its README describes, and checks that nothing is left. The folder itself is not touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TOOL = path.join(HERE, 'specdoc.mjs');
const DEMO = path.join(HERE, 'examples', 'demo');

test('the demo has exactly three problems, and the README fixes clear them', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specdoctor-demo-'));
  fs.cpSync(DEMO, dir, { recursive: true });
  const run = (...args) => {
    const r = spawnSync(process.execPath, [TOOL, ...args, '--project', '.'], { cwd: dir, encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  };

  const before = run('check', '--json');
  const j = JSON.parse(before.out);
  assert.equal(before.code, 1);
  assert.equal(j.errors.length, 2);
  assert.equal(j.warnings.length, 1);
  const text = [...j.errors, ...j.warnings].map((f) => `${f.file} ${f.message}`).join('\n');
  assert.match(text, /limiter\.md fact fails: src\/limiter\.js: MAX_REQUESTS = 100 \(file says 60\)/);
  assert.match(text, /ui-and-store\.md fact fails: area ui never uses store .*src\/ui\/banner\.js:2 imports "\.\.\/store\.js"/);
  assert.match(text, /store\.md src\/store\.js changed since stamped/);

  // The README's three fixes.
  assert.equal(run('stamp', 'store').code, 0); // 1. read the page against the change (still true), re-stamp
  const limiter = path.join(dir, 'docs/pages/limiter.md');
  fs.writeFileSync(limiter, fs.readFileSync(limiter, 'utf8').replace('MAX_REQUESTS = 100', 'MAX_REQUESTS = 60')); // 2. the page was stale
  fs.writeFileSync(path.join(dir, 'src/ui/banner.js'), // 3. the UI takes the count from its caller instead of importing the store
    "// The \"you are being throttled\" banner shown by the web page.\n\nexport function bannerText(used) {\n  return used > 50 ? `Careful: ${used} requests used this minute.` : '';\n}\n");
  // the banner's stamp (ui-and-store claims src/ui) changed too: the README says to re-stamp after reading
  run('stamp', 'ui-and-store');

  const after = run('check');
  assert.equal(after.code, 0, after.out);
  assert.match(after.out, /4 pages, 0 errors, 0 warnings/);
});

test('the demo folder itself is still broken on purpose', () => {
  const r = spawnSync(process.execPath, [TOOL, 'check', '--project', '.'], { cwd: DEMO, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /2 errors, 1 warnings/);
});

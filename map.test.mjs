// The map's pure placement and trace functions (lib/map-place.js), run in a vm as the browser runs them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { renderMap } from './lib/map.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ctx = {};
vm.runInNewContext(fs.readFileSync(path.join(HERE, 'lib', 'map-place.js'), 'utf8') + '\nthis.MapPlace = MapPlace;', ctx);
const { stackLabels, placeLabels, traceSets, liftTrace, traceEdge, traceHop, stepTo } = ctx.MapPlace;

const overlaps = (tops, hs, gap) => {
  const r = tops.map((t, i) => [t, t + hs[i]]).sort((a, b) => a[0] - b[0]);
  return r.some((x, i) => i && x[0] < r[i - 1][1] + gap - 1e-9);
};

test('stackLabels: labels that fit stay where they want to be', () => {
  assert.deepEqual([...stackLabels([{ want: 10, h: 20 }, { want: 100, h: 20 }, { want: 50, h: 20 }], 0, 500, 4)], [10, 100, 50]);
});

test('stackLabels: a crowd is pushed apart the least, kept in order, never overlapping, inside the bounds', () => {
  const items = Array.from({ length: 25 }, (_, i) => ({ want: 200 + (i % 3), h: 18 + (i % 2) * 14 }));
  const tops = stackLabels(items, 40, 900, 4);
  assert.equal(overlaps(tops, items.map((x) => x.h), 4), false);
  assert.ok(Math.min(...tops) >= 40 && Math.max(...tops.map((t, i) => t + items[i].h)) <= 900);
  // two labels wanting the same spot split around it (least squares), not both pushed down
  const two = stackLabels([{ want: 100, h: 20 }, { want: 100, h: 20 }], 0, 500, 4);
  assert.deepEqual([...two].sort((a, b) => a - b), [88, 112]);
  // order by want is kept
  const t3 = stackLabels([{ want: 30, h: 20 }, { want: 10, h: 20 }, { want: 20, h: 20 }], 0, 500, 0);
  assert.ok(t3[1] < t3[2] && t3[2] < t3[0]);
});

test('stackLabels: pinned to the top bound when there is no room (overflow goes below)', () => {
  const tops = stackLabels([{ want: 0, h: 50 }, { want: 0, h: 50 }, { want: 0, h: 50 }], 10, 100, 0);
  assert.deepEqual([...tops], [10, 60, 110]);
});

test('placeLabels: every area on a 412 px screen gets a name, inside its box or in a gutter, none overlapping', () => {
  // 25 small boxes in a band across the middle: the fit view of a wide repo on a phone
  const boxes = Array.from({ length: 25 }, (_, i) => ({ id: 'a' + i, x: 110 + (i % 8) * 24, y: 300 + Math.floor(i / 8) * 30, w: 18, h: 10, fw: 150, gh: i % 4 ? 18 : 32, inside: true }));
  const pl = placeLabels(boxes, { w: 412, h: 800, top: 52, gl: 110, gr: 110, gap: 4, pad: 6 });
  const placed = boxes.map((b) => [b, pl[b.id]]);
  assert.ok(placed.every(([, q]) => q.mode === 'gutter'), 'too small for inside: all in the gutters');
  for (const side of ['left', 'right']) {
    const s = placed.filter(([, q]) => q.side === side);
    assert.equal(overlaps(s.map(([, q]) => q.y), s.map(([b]) => b.gh), 4), false, side + ' gutter overlaps');
    for (const [b, q] of s) {
      assert.ok(side === 'left' ? q.x + q.w <= 110 : q.x >= 302, 'stays in its gutter');
      assert.ok(q.ay >= b.y && q.ay <= b.y + b.h, 'the leader ends on the box');
      assert.equal(q.ax, side === 'left' ? b.x : b.x + b.w);
    }
  }
  // sorted by height: a box lower down never gets a name above a higher box's name on the same side
  const left = placed.filter(([, q]) => q.side === 'left').sort((a, b) => a[1].y - b[1].y).map(([b]) => b.y + b.h / 2);
  assert.deepEqual(left, [...left].sort((a, b) => a - b));
});

test('placeLabels: a box wide enough keeps its name inside; one off screen gets none; the floor key shares the left gutter', () => {
  const pl = placeLabels([
    { id: 'big', x: 120, y: 200, w: 300, h: 60, fw: 140, gh: 18, inside: true },
    { id: 'gone', x: -500, y: 200, w: 40, h: 20, fw: 140, gh: 18, inside: true },
    { id: 'flat', x: 140, y: 400, w: 300, h: 60, fw: 140, gh: 18, inside: false },
  ], { w: 800, h: 700, top: 52, gl: 120, gr: 120, fixed: [{ side: 'left', id: 'f0', want: 400, h: 18 }] });
  assert.equal(pl.big.mode, 'in');
  assert.equal(pl.gone.mode, 'off');
  assert.equal(pl.flat.mode, 'gutter');
  assert.equal(pl.f0.mode, 'gutter');
  assert.equal(pl.f0.side, 'left');
  if (pl.flat.side === 'left') assert.ok(Math.abs(pl.flat.y - pl.f0.y) >= 22, 'a name and a floor label do not overlap');
});

test('placeLabels: an overfull side hands names to the other side', () => {
  const boxes = Array.from({ length: 30 }, (_, i) => ({ id: 'b' + i, x: 120 + i, y: 300, w: 4, h: 4, fw: 99, gh: 30, inside: true }));
  const pl = placeLabels(boxes, { w: 412, h: 700, top: 52, gl: 110, gr: 110 });
  const n = (s) => boxes.filter((b) => pl[b.id].side === s).length;
  assert.ok(n('left') > 5 && n('right') > 5, `split ${n('left')}/${n('right')}`);
});

// a uses b uses c; d uses a; c uses a (a cycle a > b > c > a)
const USES = { a: ['b'], b: ['c'], c: ['a'], d: ['a'], e: [] };
const usedBy = (n) => Object.keys(USES).filter((k) => USES[k].includes(n));
const uses = (n) => USES[n] || [];

test('traceSets: what it uses and what uses it, 1 and 2 hops, the rest absent', () => {
  const t = traceSets('a', uses, usedBy, 2);
  assert.deepEqual({ ...t.out }, { a: 0, b: 1, c: 2 });
  assert.deepEqual({ ...t.in }, { a: 0, c: 1, d: 1, b: 2 });
  assert.equal(traceHop(t, 'a'), 0);
  assert.equal(traceHop(t, 'b'), 1);
  assert.equal(traceHop(t, 'c'), 1, 'c is 2 hops out but 1 hop in: the nearer counts');
  assert.equal(traceHop(t, 'e'), null);
});

test('traceEdge: a link reads out or in, with its hop, only on a shortest path from the start', () => {
  const t = traceSets('a', uses, usedBy, 2);
  assert.deepEqual({ ...traceEdge(t, 'a', 'b') }, { dir: 'out', hop: 1 });
  assert.deepEqual({ ...traceEdge(t, 'b', 'c') }, { dir: 'out', hop: 2 });
  assert.deepEqual({ ...traceEdge(t, 'd', 'a') }, { dir: 'in', hop: 1 });
  assert.deepEqual({ ...traceEdge(t, 'c', 'a') }, { dir: 'in', hop: 1 });
  assert.equal(traceEdge(t, 'e', 'd'), null);
});

test('liftTrace: a page trace becomes an area trace, each area at its nearest page', () => {
  const area = { p1: 'x', p2: 'y', p3: 'y', p4: 'z' };
  const t = { out: { p1: 0, p2: 2, p3: 1 }, in: { p1: 0, p4: 1 } };
  const a = liftTrace(t, (id) => [area[id]]);
  assert.deepEqual({ ...a.out }, { x: 0, y: 1 });
  assert.deepEqual({ ...a.in }, { x: 0, z: 1 });
});

test('stepTo: arrow keys go to a neighbour: up to what uses it, down to what it uses, sideways on the same row', () => {
  const pos = { a: { x: 100, y: 100, w: 50, h: 20 }, b: { x: 100, y: 200, w: 50, h: 20 }, c: { x: 300, y: 200, w: 50, h: 20 }, d: { x: 90, y: 0, w: 50, h: 20 }, e: { x: 400, y: 100, w: 50, h: 20 } };
  assert.equal(stepTo('a', 'down', pos, uses, usedBy), 'b');
  assert.equal(stepTo('a', 'up', pos, uses, usedBy), 'd', 'nearest in x of d and c');
  assert.equal(stepTo('a', 'right', pos, uses, usedBy), 'e');
  assert.equal(stepTo('a', 'left', pos, uses, usedBy), null);
  assert.equal(stepTo('b', 'left', pos, uses, usedBy), null);
  assert.equal(stepTo('c', 'left', pos, uses, usedBy), 'b');
});

test('map: the placement functions are inlined before the client, and the client uses them', () => {
  const html = renderMap({ project: { name: 'x', generated: new Date(0).toISOString() }, areas: [], pages: [], files: [], boundaries: [], week: { pages: [], files: [] }, plan: [], prune: {} });
  const a = html.indexOf('var MapPlace = '), b = html.indexOf("specdoctor map client");
  assert.ok(a > 0 && b > a, 'map-place.js comes first');
  const js = fs.readFileSync(path.join(HERE, 'lib', 'map.js'), 'utf8');
  for (const f of ['placeLabels', 'traceSets', 'traceEdge', 'stepTo']) assert.match(js, new RegExp('MapPlace\\.' + f + '\\('), f);
});

// specdoctor map: pure placement and trace functions, no DOM. Inlined into the map before lib/map.js; the tests run it in a vm.
var MapPlace = (function () {
  'use strict';

  // Stack labels in one column: items [{ want, h }] (want: the top it would like), kept in order of want, at least `gap`
  // apart, each moved the least (least squares, by pooling adjacent violators), then kept inside [lo, hi] when they fit.
  // Returns the tops in the order of the input.
  function stackLabels(items, lo, hi, gap) {
    var order = items.map(function (it, i) { return i; }).sort(function (a, b) { return items[a].want - items[b].want || a - b; });
    var off = [], o = 0;
    order.forEach(function (i, k) { off[k] = o; o += items[i].h + gap; });
    var total = o - gap, blocks = [];
    order.forEach(function (i, k) {
      blocks.push({ v: items[i].want - off[k], n: 1 });
      while (blocks.length > 1 && blocks[blocks.length - 2].v > blocks[blocks.length - 1].v) {
        var b2 = blocks.pop(), b1 = blocks.pop();
        blocks.push({ v: (b1.v * b1.n + b2.v * b2.n) / (b1.n + b2.n), n: b1.n + b2.n });
      }
    });
    var top = Math.max(lo, hi - total), out = new Array(items.length), k = 0;
    blocks.forEach(function (b) {
      var v = Math.min(Math.max(b.v, lo), top < lo ? lo : top);
      for (var j = 0; j < b.n; j++, k++) out[order[k]] = v + off[k];
    });
    return out;
  }

  // Where each area's name goes when zoomed out. boxes: [{ id, x, y, w, h, fw, gh, inside }] in screen pixels (fw: the name on
  // one line; gh: its height wrapped in the gutter; inside: may sit inside the box). v: { w, h, top, gl, gr, gap, pad, fixed }
  // (gl/gr: gutter widths; lx/rx: where the left and right gutters start, by default the screen edges, so on a wide screen they
  // can hug the drawing; fixed: extra rows already in a gutter, [{ side, want, h, id }], e.g. the floor key).
  // Returns { id: { mode: 'in' | 'gutter' | 'off', side, x, y, w, ax, ay } }; floor-key rows come back under their own ids.
  function placeLabels(boxes, v) {
    var res = {}, sides = { left: [], right: [] }, gap = v.gap == null ? 4 : v.gap, pad = v.pad == null ? 6 : v.pad;
    boxes.forEach(function (b) {
      if (b.x + b.w < 0 || b.x > v.w || b.y + b.h < v.top || b.y > v.h) { res[b.id] = { mode: 'off' }; return; }
      if (b.inside && b.w >= b.fw + 12 && b.h >= 22) { res[b.id] = { mode: 'in', x: b.x + 6, y: b.y + 3, w: b.w - 12 }; return; }
      var side = b.x + b.w / 2 < v.w / 2 ? 'left' : 'right';
      sides[side].push(b);
    });
    // a side that cannot hold its names hands the ones nearest the middle to the other side, while that side has room
    var room = v.h - v.top - pad;
    function fixedH(side) { return (v.fixed || []).filter(function (f) { return f.side === side; }).reduce(function (s, f) { return s + f.h + gap; }, 0); }
    function load(side) { return sides[side].reduce(function (s, b) { return s + b.gh + gap; }, 0) + fixedH(side); }
    var guard = boxes.length;
    while (guard-- > 0) {
      var from = load('left') > room && load('right') + 30 < load('left') ? 'left' : load('right') > room && load('left') + 30 < load('right') ? 'right' : null;
      if (!from || !(v[from === 'left' ? 'gr' : 'gl'] > 0)) break;
      var to = from === 'left' ? 'right' : 'left';
      sides[from].sort(function (a, b) { return (a.x + a.w / 2) - (b.x + b.w / 2); });
      var moved = from === 'left' ? sides[from].pop() : sides[from].shift();
      sides[to].push(moved);
    }
    ['left', 'right'].forEach(function (side) {
      var gw = side === 'left' ? v.gl : v.gr, gx = side === 'left' ? (v.lx == null ? 0 : v.lx) : (v.rx == null ? v.w - gw : v.rx);
      var items = sides[side].map(function (b) {
        var cy = Math.min(Math.max(b.y + b.h / 2, v.top), v.h);
        return { id: b.id, b: b, want: cy - b.gh / 2, h: b.gh };
      }).concat((v.fixed || []).filter(function (f) { return f.side === side; }).map(function (f) { return { id: f.id, fixed: true, want: f.want, h: f.h }; }));
      var tops = stackLabels(items, v.top + 2, v.h - pad, gap);
      items.forEach(function (it, i) {
        var y = tops[i], mid = y + it.h / 2, x = gx + pad;
        if (it.fixed) { res[it.id] = { mode: 'gutter', side: side, x: x, y: y, w: gw - 2 * pad }; return; }
        var b = it.b;
        var ax = side === 'left' ? Math.max(b.x, gx + gw) : Math.min(b.x + b.w, gx);
        var ay = Math.min(Math.max(mid, b.y + Math.min(3, b.h / 2)), b.y + b.h - Math.min(3, b.h / 2));
        res[it.id] = { mode: 'gutter', side: side, x: x, y: y, w: gw - 2 * pad, ax: ax, ay: ay };
      });
    });
    return res;
  }

  // Breadth-first reach from `start` along `next(id) -> [ids]`, up to `depth` hops: { id: hops } (start itself at 0).
  function reach(start, next, depth) {
    var d = {}, q = [start];
    d[start] = 0;
    while (q.length) {
      var n = q.shift();
      if (d[n] >= depth) continue;
      (next(n) || []).forEach(function (m) { if (d[m] == null) { d[m] = d[n] + 1; q.push(m); } });
    }
    return d;
  }
  // The trace of one thing: what it uses (out) and what uses it (in), each { id: hops } up to `depth`, the thing at 0.
  function traceSets(start, usesOf, usedByOf, depth) {
    return { out: reach(start, usesOf, depth || 2), in: reach(start, usedByOf, depth || 2) };
  }
  // Lift a trace from pages to areas (an area takes its nearest page); the start's own area is at 0.
  function liftTrace(t, areasOf) {
    function lift(d) { var o = {}; Object.keys(d).forEach(function (id) { (areasOf(id) || []).forEach(function (a) { if (o[a] == null || d[id] < o[a]) o[a] = d[id]; }); }); return o; }
    return { out: lift(t.out), in: lift(t.in) };
  }
  // How a link a -> b reads in a trace: { dir: 'out' | 'in', hop } when it lies on a shortest path out of or into the start.
  function traceEdge(t, a, b) {
    if (t.out[a] != null && t.out[b] === t.out[a] + 1) return { dir: 'out', hop: t.out[b] };
    if (t.in[b] != null && t.in[a] === t.in[b] + 1) return { dir: 'in', hop: t.in[a] };
    return null;
  }
  // How near a thing is to the start: 0 itself, 1 or 2 hops (either way), or null (unrelated).
  function traceHop(t, id) {
    var o = t.out[id], i = t.in[id];
    return o == null ? (i == null ? null : i) : i == null ? o : Math.min(o, i);
  }

  // Arrow keys: from `cur`, the neighbour in direction key ('up': something that uses it, 'down': something it uses,
  // 'left'/'right': the next box on the same row). pos: { id: { x, y, w, h } }. Nearest in x wins up and down.
  function stepTo(cur, key, pos, usesOf, usedByOf) {
    var c = pos[cur];
    if (!c) return null;
    var cx = c.x + c.w / 2, best = null, bd = Infinity;
    var pool = key === 'up' ? usedByOf(cur) : key === 'down' ? usesOf(cur) : Object.keys(pos).filter(function (id) { var p = pos[id]; return id !== cur && Math.abs(p.y - c.y) < 1; });
    (pool || []).forEach(function (id) {
      var p = pos[id]; if (!p || id === cur) return;
      var px = p.x + p.w / 2, d;
      if (key === 'left') d = px < cx ? cx - px : Infinity;
      else if (key === 'right') d = px > cx ? px - cx : Infinity;
      else d = Math.abs(px - cx) + Math.abs(p.y - c.y) * .01;
      if (d < bd) { bd = d; best = id; }
    });
    return best;
  }

  return { stackLabels: stackLabels, placeLabels: placeLabels, reach: reach, traceSets: traceSets, liftTrace: liftTrace, traceEdge: traceEdge, traceHop: traceHop, stepTo: stepTo };
})();

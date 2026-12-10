// specdoctor map client: plain JS, no network. Reads the JSON in #data and draws four lenses on one map.
(function () {
  'use strict';
  var D = JSON.parse(document.getElementById('data').textContent);
  var app = document.getElementById('app');
  var root = document.documentElement;
  var STATUS = ['live', 'on-preview', 'built', 'planned', 'dropped', 'superseded'];
  var LENSES = [['explore', 'Explore'], ['investigate', 'Investigate'], ['plan', 'Plan'], ['prune', 'Prune']];
  var pageById = {}; D.pages.forEach(function (p) { pageById[p.id] = p; });
  var fileByPath = {}; D.files.forEach(function (f) { fileByPath[f.path] = f; });
  var areaByName = {}; D.areas.forEach(function (a) { areaByName[a.name] = a; });
  var state = { query: '', menu: false, statusFilter: null };

  // ---------- preferences (skin, effects), kept in localStorage when allowed ----------
  function pref(k, v) { try { if (v === undefined) return localStorage.getItem('specdoctor.' + k); localStorage.setItem('specdoctor.' + k, v); } catch (e) { return null; } }
  root.setAttribute('data-skin', pref('skin') || D.skin || 'paper');
  root.setAttribute('data-effects', pref('effects') || 'on');

  // ---------- helpers ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function href(kind, id) { return '#/' + kind + '/' + encodeURIComponent(id); }
  function st(s) { return '<span class="st ' + esc(s) + '">' + esc(s) + '</span>'; }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function ago(t) {
    if (!t) return '';
    var d = Math.floor((Date.parse(D.project.generated) / 1000 - t) / 86400);
    return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 14 ? d + ' days ago' : Math.round(d / 7) + ' weeks ago';
  }
  function pageLink(id, cls) {
    var p = pageById[id];
    if (!p) return '<span class="chip">' + esc(id) + '</span>';
    return '<a class="chip ' + (cls || '') + (p.status === 'planned' ? ' faint' : '') + '" href="' + href('page', id) + '">' + st(p.status).replace('>' + p.status + '<', '><') + ' ' + esc(p.title) + '</a>';
  }
  function fileLink(f) { return '<a class="chip mono" href="' + href('file', f) + '">' + esc(f.replace(/\/$/, '')) + '</a>'; }
  function areaLink(n) { return areaByName[n] ? '<a class="chip" href="' + href('area', n) + '">▦ ' + esc(n) + '</a>' : '<span class="chip">' + esc(n) + '</span>'; }
  function pageRow(p, extra) {
    return '<a class="row' + (p.status === 'planned' ? ' faint' : '') + '" href="' + href('page', p.id) + '"><span>' + st(p.status) + '</span><span class="grow"><b>' + esc(p.title) + '</b>' +
      (p.recheck ? ' <span class="recheck">being re-checked</span>' : '') + '<span class="sub">' + esc(p.summary) + (extra ? ' · ' + extra : '') + '</span></span></a>';
  }
  function fileRow(f, extra) {
    var x = fileByPath[f] || { path: f, pages: [] };
    return '<a class="row" href="' + href('file', f) + '"><span class="grow mono">' + esc(f) + '<span class="sub">' + (x.pages.length ? plural(x.pages.length, 'page') : 'no page') +
      (x.lines ? ' · ' + x.lines + ' lines' : '') + '</span></span><span class="num">' + (extra || '') + '</span></a>';
  }
  function rows(list) { return list.length ? '<div class="rows">' + list.join('') + '</div>' : '<p class="empty">Nothing here.</p>'; }
  function fold(title, list, open) { return '<details class="fold"' + (open ? ' open' : '') + '><summary>' + title + '</summary>' + rows(list) + '</details>'; }
  function byStatus(a, b) { return STATUS.indexOf(a.status) - STATUS.indexOf(b.status) || a.title.localeCompare(b.title); }
  function toast(msg) {
    var t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 1800);
  }
  function copy(text) {
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast('Brief copied'); } catch (e) { toast('Could not copy'); }
      ta.remove();
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { toast('Brief copied'); }, fallback);
    else fallback();
  }

  // ---------- tiny markdown: headings, lists, quotes, code, tables, emphasis, links, [[page]] ----------
  function inline(s) {
    var codes = [];
    s = s.replace(/`([^`]+)`/g, function (m, c) { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
    s = esc(s)
      .replace(/\[\[([^\[\]\s]+)\]\]/g, function (m, id) { var p = pageById[id]; return '<a href="' + href('page', id) + '">' + esc(p ? p.title : id) + '</a>'; })
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, t, u) { return /^(https?:|#|\.{0,2}\/|[\w-]+\.md)/.test(u) ? '<a href="' + (/^https?:/.test(u) ? u : '#') + '" rel="noopener">' + t + '</a>' : t; })
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>').replace(/(^|[\s(])_([^_\s][^_]*)_(?=[\s.,;:)]|$)/g, '$1<i>$2</i>');
    return s.replace(/\u0000(\d+)\u0000/g, function (m, i) { return '<code>' + esc(codes[+i]) + '</code>'; });
  }
  function md(text) {
    var lines = String(text || '').replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/), out = [], i = 0;
    while (i < lines.length) {
      var l = lines[i];
      var fence = /^\s*(```|~~~)\s*(\w*)/.exec(l);
      if (fence) {
        var buf = []; i++;
        while (i < lines.length && !/^\s*(```|~~~)/.test(lines[i])) buf.push(lines[i++]);
        i++;
        if (fence[2] === 'facts') continue; // facts are shown with their results
        out.push('<pre><code>' + esc(buf.join('\n')) + '</code></pre>'); continue;
      }
      var h = /^(#{1,6})\s+(.*)$/.exec(l);
      if (h) { out.push('<h' + Math.min(6, h[1].length + 1) + '>' + inline(h[2]) + '</h' + Math.min(6, h[1].length + 1) + '>'); i++; continue; }
      if (/^\s*>/.test(l)) { var q = []; while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, '')); out.push('<blockquote>' + md(q.join('\n')) + '</blockquote>'); continue; }
      if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
        var cells = function (r) { return r.trim().replace(/^\||\|$/g, '').split('|').map(function (c) { return c.trim(); }); };
        var head = cells(l); i += 2; var body = [];
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) body.push(cells(lines[i++]));
        out.push('<table><thead><tr>' + head.map(function (c) { return '<th>' + inline(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          body.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + inline(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>'); continue;
      }
      if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) {
        var ordered = /^\s*\d/.test(l), items = [];
        while (i < lines.length && (/^\s*([-*+]|\d+[.)])\s+/.test(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && items.length))) {
          if (/^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) items.push(lines[i].replace(/^\s*([-*+]|\d+[.)])\s+/, '')); else items[items.length - 1] += ' ' + lines[i].trim();
          i++;
        }
        out.push('<' + (ordered ? 'ol' : 'ul') + '>' + items.map(function (t) { return '<li>' + inline(t) + '</li>'; }).join('') + '</' + (ordered ? 'ol' : 'ul') + '>'); continue;
      }
      if (!l.trim()) { i++; continue; }
      var para = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|\s*(```|~~~)|\s*>|\s*([-*+]|\d+[.)])\s+)/.test(lines[i])) para.push(lines[i++]);
      if (para.length) out.push('<p>' + inline(para.join(' ')) + '</p>'); else i++;
    }
    return out.join('\n');
  }

  // ---------- briefs ----------
  function pageBrief(p, depth) {
    var out = ['# Brief: ' + p.title, '', 'Project: ' + D.project.name + (D.project.about ? '. ' + D.project.about : ''), '',
      '## ' + p.title + ' (' + p.status + ')', '', p.summary, '', p.body.replace(/<!--[\s\S]*?-->/g, '').trim()];
    var near = [].concat(p.links, p.refs, p.about, p.decisions).filter(function (v, i, a) { return a.indexOf(v) === i && pageById[v] && v !== p.id; });
    if (near.length && depth !== 0) { out.push('', '## Related pages'); near.forEach(function (id) { var q = pageById[id]; out.push('- ' + q.title + ' (' + q.status + '): ' + q.summary); }); }
    var plan = D.plan.filter(function (x) { return x.id === p.id; })[0];
    if (plan && plan.needs.length) out.push('', 'Needs first: ' + plan.needs.map(function (id) { return pageById[id].title + ' (' + pageById[id].status + ')'; }).join(', '));
    if (p.code.length) out.push('', 'Files: ' + p.code.join(', '));
    out.push('', 'Full text of these pages: `' + D.project.tool + ' pack ' + p.id + '`');
    return out.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
  }
  function areaBrief(a) {
    var ps = a.pages.map(function (id) { return pageById[id]; }).filter(Boolean).sort(byStatus);
    var out = ['# Brief: the ' + a.name + ' area', '', 'Project: ' + D.project.name + (D.project.about ? '. ' + D.project.about : ''), '',
      (a.purpose || 'Purpose not written yet.'), '', 'Folders: ' + a.folders.map(function (f) { return f ? f + '/' : '(root files)'; }).join(', ') + ' (' + a.files + ' files).'];
    if (Object.keys(a.uses).length) out.push('Uses: ' + Object.keys(a.uses).join(', ') + '.');
    if (a.usedBy.length) out.push('Used by: ' + a.usedBy.join(', ') + '.');
    out.push('', '## Pages');
    ps.forEach(function (p) { out.push('- ' + p.title + ' (' + p.status + '): ' + p.summary); });
    out.push('', 'Full text: `' + D.project.tool + ' pack ' + ps.map(function (p) { return p.id; }).join(' ') + '`');
    return out.join('\n') + '\n';
  }

  // ---------- the survey: the areas drawn as terrain ----------
  // Each area is a hill: height from its file count, spread from its size. Areas sit north of the areas they use,
  // so "uses" runs downhill to the south. Roads are imports between areas; a red road breaks a boundary the pages set.
  // Contours come from marching squares over the height field; the tint is painted on a canvas per skin.
  var TER = null;
  var SYM = { live: '●', 'on-preview': '◐', built: '■', planned: '○', dropped: '✕', superseded: '↷' };
  function hash2(x, y) { var s = Math.sin(x * 127.1 + y * 311.7 + 17.3) * 43758.5453; return s - Math.floor(s); }
  function vnoise(x, y) {
    var ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    var u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    var a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function seedOf(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h % 1000) / 1000; }
  function gridRef(x, y) { return 'ABCDEFGHJK'.charAt(Math.min(9, Math.floor(x / 100))) + (1 + Math.floor(y / 100)); }

  function terrainModel() {
    if (TER) return TER;
    var names = D.areas.map(function (a) { return a.name; });
    if (!names.length) return null;
    var level = {};
    function depth(n, stack) {
      if (level[n] != null) return level[n];
      if (stack[n]) return 0;
      stack[n] = true;
      var uses = Object.keys(areaByName[n].uses).filter(function (u) { return areaByName[u]; });
      var d = uses.length ? 1 + Math.max.apply(null, uses.map(function (u) { return depth(u, stack); })) : 0;
      stack[n] = false;
      return (level[n] = d);
    }
    names.forEach(function (n) { depth(n, {}); });
    var max = Math.max.apply(null, names.map(function (n) { return level[n]; }));
    var bands = []; for (var r = 0; r <= max; r++) bands.push([]);
    // within a band, the busiest areas sit in the middle
    names.slice().sort(function (a, b) { return areaByName[b].files - areaByName[a].files; }).forEach(function (n) { bands[max - level[n]].push(n); });
    var lines = [];
    bands.forEach(function (b) {
      for (var i = 0; i < b.length; i += 4) {
        var part = b.slice(i, i + 4), mid = [];
        part.forEach(function (n, k) { if (k % 2) mid.push(n); else mid.unshift(n); });
        lines.push(mid);
      }
    });
    var W = 800, ROW = lines.length > 3 ? 150 : 180, H = Math.max(440, lines.length * ROW + 40);
    var maxFiles = Math.max.apply(null, D.areas.map(function (a) { return a.files || 1; }));
    var peaks = [];
    lines.forEach(function (line, y) {
      line.forEach(function (n, x) {
        var a = areaByName[n], s = seedOf(n), f = Math.max(1, a.files);
        peaks.push({
          name: n,
          x: Math.round(W * (x + .5) / line.length + (s - .5) * 60 + (line.length < 3 ? (y % 2 ? 1 : -1) * W * (line.length < 2 ? .2 : .08) : 0)),
          y: Math.round(20 + ROW * (y + .55) + (seedOf(n + '~') - .5) * 40 + (H - 40 - lines.length * ROW) / 2),
          h: .32 + .68 * Math.log(1 + f) / Math.log(1 + maxFiles),
          s: 34 + 66 * Math.sqrt(f / maxFiles),
        });
      });
    });
    var g = 4, nx = Math.floor(W / g) + 1, ny = Math.floor(H / g) + 1, z = new Float32Array(nx * ny), zmax = 0;
    for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
      var X = i * g, Y = j * g, v = 0;
      for (var k = 0; k < peaks.length; k++) {
        var p = peaks[k], dx = X - p.x, dy = Y - p.y;
        // a little noise in the distance makes hills, not cones
        var wob = 1 + .22 * (vnoise(X / 55 + k * 7, Y / 55) - .5);
        v += p.h * Math.exp(-(dx * dx + dy * dy) * wob / (2 * p.s * p.s));
      }
      v += .05 * vnoise(X / 90, Y / 90) + .025 * vnoise(X / 31, Y / 31);
      z[j * nx + i] = v; if (v > zmax) zmax = v;
    }
    var step = zmax / 12, levels = [];
    for (var L = step; L < zmax; L += step) levels.push(L);
    var paths = levels.map(function (t, li) { return contour(z, nx, ny, g, t).map(function (d) { return { d: d, li: li }; }); });
    peaks.forEach(function (p) { p.z = z[Math.round(p.y / g) * nx + Math.round(p.x / g)]; });
    TER = { W: W, H: H, g: g, nx: nx, ny: ny, z: z, zmax: zmax, step: step, peaks: peaks, paths: [].concat.apply([], paths) };
    return TER;
  }

  // marching squares, with segments stitched into polylines (so each line can be drawn in as one stroke)
  function contour(z, nx, ny, g, t) {
    var segs = [], ends = {};
    function key(type, i, j) { return type + i + ',' + j; }
    function pt(type, i, j) {
      var a, b, f;
      if (type === 'h') { a = z[j * nx + i]; b = z[j * nx + i + 1]; f = (t - a) / (b - a); return [(i + f) * g, j * g]; }
      a = z[j * nx + i]; b = z[(j + 1) * nx + i]; f = (t - a) / (b - a); return [i * g, (j + f) * g];
    }
    for (var j = 0; j < ny - 1; j++) for (var i = 0; i < nx - 1; i++) {
      var c = (z[j * nx + i] > t ? 8 : 0) | (z[j * nx + i + 1] > t ? 4 : 0) | (z[(j + 1) * nx + i + 1] > t ? 2 : 0) | (z[(j + 1) * nx + i] > t ? 1 : 0);
      if (c === 0 || c === 15) continue;
      var T = key('h', i, j), B = key('h', i, j + 1), Lf = key('v', i, j), R = key('v', i + 1, j), pairs;
      switch (c) {
        case 1: case 14: pairs = [[Lf, B]]; break;
        case 2: case 13: pairs = [[B, R]]; break;
        case 3: case 12: pairs = [[Lf, R]]; break;
        case 4: case 11: pairs = [[T, R]]; break;
        case 5: pairs = [[Lf, T], [B, R]]; break;
        case 6: case 9: pairs = [[T, B]]; break;
        case 7: case 8: pairs = [[Lf, T]]; break;
        case 10: pairs = [[T, R], [Lf, B]]; break;
      }
      pairs.forEach(function (pr) { var s = { a: pr[0], b: pr[1], used: false }; segs.push(s); (ends[pr[0]] = ends[pr[0]] || []).push(s); (ends[pr[1]] = ends[pr[1]] || []).push(s); });
    }
    function coord(k) { var m = /^([hv])(\d+),(\d+)$/.exec(k); return pt(m[1], +m[2], +m[3]); }
    function next(k, from) { var l = ends[k] || []; for (var q = 0; q < l.length; q++) if (!l[q].used && l[q] !== from) return l[q]; return null; }
    var out = [];
    segs.forEach(function (s0) {
      if (s0.used) return;
      s0.used = true;
      var chain = [s0.a, s0.b], s, k;
      k = s0.b; while ((s = next(k))) { s.used = true; k = s.a === k ? s.b : s.a; chain.push(k); }
      k = s0.a; while ((s = next(k))) { s.used = true; k = s.a === k ? s.b : s.a; chain.unshift(k); }
      if (chain.length < 4) return;
      out.push('M' + chain.map(function (c) { var p = coord(c); return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('L'));
    });
    return out;
  }

  function terrain() {
    var T = terrainModel();
    if (!T) return '';
    var byName = {}; T.peaks.forEach(function (p) { byName[p.name] = p; });
    var breaks = {};
    D.boundaries.forEach(function (b) { (b.edges || []).forEach(function (e) { breaks[e[0] + '>' + e[1]] = true; }); });
    var grat = [];
    for (var x = 100; x < T.W; x += 100) grat.push('<line x1="' + x + '" y1="0" x2="' + x + '" y2="' + T.H + '"/><text x="' + (x - 50) + '" y="12" text-anchor="middle">' + 'ABCDEFGHJK'.charAt(x / 100 - 1) + '</text>');
    grat.push('<text x="' + (T.W - 50) + '" y="12" text-anchor="middle">' + 'ABCDEFGHJK'.charAt(T.W / 100 - 1) + '</text>');
    for (var y = 100; y < T.H + 99; y += 100) { if (y < T.H) grat.push('<line x1="0" y1="' + y + '" x2="' + T.W + '" y2="' + y + '"/>'); grat.push('<text x="6" y="' + (y - 46) + '">' + (y / 100) + '</text>'); }
    var nLevels = Math.round(T.zmax / T.step);
    var cs = T.paths.map(function (p) { return '<path class="c' + ((p.li + 1) % 4 === 0 ? ' idx' : '') + '" pathLength="1" style="--i:' + p.li + '" d="' + p.d + '"/>'; });
    var roads = [];
    D.areas.forEach(function (a) {
      Object.keys(a.uses).forEach(function (u) {
        var s = byName[a.name], t = byName[u];
        if (!s || !t) return;
        var dx = t.x - s.x, dy = t.y - s.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
        var x1 = s.x + dx / len * 16, y1 = s.y + dy / len * 16, x2 = t.x - dx / len * 22, y2 = t.y - dy / len * 22;
        var bend = (seedOf(a.name + u) - .5) * .5 * len, mx = (x1 + x2) / 2 - dy / len * bend, my = (y1 + y2) / 2 + dx / len * bend;
        var br = breaks[a.name + '>' + u];
        roads.push('<path class="road' + (br ? ' break' : '') + '" d="M' + x1.toFixed(1) + ' ' + y1.toFixed(1) + 'Q' + mx.toFixed(1) + ' ' + my.toFixed(1) + ' ' + x2.toFixed(1) + ' ' + y2.toFixed(1) +
          '" marker-end="url(#' + (br ? 'arb' : 'ar') + ')"><title>' + esc(a.name + ' uses ' + u + ' (' + plural(a.uses[u], 'import') + ')' + (br ? ': breaks a boundary' : '')) + '</title></path>');
      });
    });
    var marks = [], labels = [];
    T.peaks.forEach(function (p) {
      var a = areaByName[p.name];
      var ps = a.pages.map(function (id) { return pageById[id]; }).filter(function (q) { return q && q.type !== 'area'; }).slice(0, 24);
      ps.forEach(function (q, k) {
        var ang = k * 2.39996 + seedOf(p.name) * 6.28, r = Math.max(50, p.s * .6) + 7 * Math.sqrt(k);
        var mx = Math.max(8, Math.min(T.W - 8, p.x + Math.cos(ang) * r)), my = Math.max(16, Math.min(T.H - 6, p.y + 14 + Math.sin(ang) * r * .8));
        marks.push('<a href="' + href('page', q.id) + '"><text class="mk ' + esc(q.status) + '" x="' + mx.toFixed(1) + '" y="' + my.toFixed(1) + '" text-anchor="middle">' + SYM[q.status] +
          '<title>' + esc(q.title + ' (' + q.status + ')') + '</title></text></a>');
      });
      var lx = Math.max(60, Math.min(T.W - 60, p.x)), nm = p.name.length > 20 ? p.name.slice(0, 19) + '…' : p.name;
      labels.push('<a class="peak" href="' + href('area', p.name) + '"><path class="tri" d="M' + p.x + ' ' + (p.y - 8) + 'l7 12h-14z"/>' +
        '<text class="nm" x="' + lx + '" y="' + (p.y - 15) + '" text-anchor="middle">' + esc(nm) + '</text>' +
        '<text class="ct" x="' + lx + '" y="' + (p.y + 19) + '" text-anchor="middle">' + plural(a.files, 'file') + ' · ' + plural(a.pages.length, 'page') + '</text>' +
        '<title>' + esc(p.name + (a.purpose ? ': ' + a.purpose : '')) + '</title></a>');
    });
    var anyBreak = Object.keys(breaks).length, anyRoad = roads.length;
    return '<figure class="terrain" data-terrain style="--ar:' + T.W + ' / ' + T.H + '"><canvas width="' + T.nx + '" height="' + T.ny + '" aria-hidden="true"></canvas>' +
      '<svg viewBox="0 0 ' + T.W + ' ' + T.H + '" role="img" aria-label="The areas as a map: ' + esc(T.peaks.map(function (p) { return p.name; }).join(', ')) + '">' +
      '<defs><marker id="ar" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z"/></marker>' +
      '<marker id="arb" class="brk" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z"/></marker></defs>' +
      '<g class="grat">' + grat.join('') + '</g><g>' + cs.join('') + '</g><g>' + roads.join('') + '</g><g>' + marks.join('') + '</g><g>' + labels.join('') + '</g>' +
      '<g class="cross"><line class="cx" x1="0" x2="0" y1="0" y2="' + T.H + '"/><line class="cy" x1="0" x2="' + T.W + '" y1="0" y2="0"/></g></svg>' +
      '<div class="north">N</div><div class="readout" aria-hidden="true"><b>Survey</b><br>' + plural(T.peaks.length, 'area') + ' · ' + plural(D.pages.length, 'page') + '<br>contour interval: 1/' + nLevels + ' of the highest</div></figure>' +
      '<div class="mapkey"><span><i class="k-t"></i> an area: its height is its size</span>' + (anyRoad ? '<span><i class="k-road"></i> uses (imports), downhill</span>' : '') +
      (anyBreak ? '<span><i class="k-break"></i> breaks a boundary</span>' : '') + '<span><i class="k-c"></i> contours</span><span>' +
      ['built', 'planned', 'live'].map(function (s) { return st(s); }).join(' ') + ' pages</span></div>';
  }

  var COLORS = {};
  function cssColor(fig, name) {
    var v = getComputedStyle(fig).getPropertyValue(name).trim();
    if (COLORS[v]) return COLORS[v];
    var c = document.createElement('canvas').getContext('2d'); c.fillStyle = '#000'; c.fillStyle = v; c.fillRect(0, 0, 1, 1);
    var d = c.getImageData(0, 0, 1, 1).data;
    return (COLORS[v] = [d[0], d[1], d[2]]);
  }
  function paintTerrain() {
    var fig = app.querySelector('[data-terrain]'), T = TER;
    if (!fig || !T) return;
    var cv = fig.querySelector('canvas'), S = 3, cw = (T.nx - 1) * S + 1, ch = (T.ny - 1) * S + 1;
    if (cv.width !== cw) { cv.width = cw; cv.height = ch; }
    var ctx = cv.getContext('2d'), img = ctx.createImageData(cw, ch);
    var tints = [0, 1, 2, 3, 4, 5].map(function (i) { return cssColor(fig, '--t' + i); });
    var dark = (tints[0][0] + tints[0][1] + tints[0][2]) < 300;
    function zat(x, y) {
      var i = Math.min(T.nx - 2, Math.floor(x)), j = Math.min(T.ny - 2, Math.floor(y)), fx = x - i, fy = y - j, n = T.nx;
      return (T.z[j * n + i] * (1 - fx) + T.z[j * n + i + 1] * fx) * (1 - fy) + (T.z[(j + 1) * n + i] * (1 - fx) + T.z[(j + 1) * n + i + 1] * fx) * fy;
    }
    for (var py = 0; py < ch; py++) for (var px = 0; px < cw; px++) {
      var x = px / S, y = py / S, v = zat(x, y);
      var band = Math.min(5, Math.floor(Math.floor(v / T.step) / 2));
      var zx = zat(Math.min(T.nx - 1, x + .5), y) - zat(Math.max(0, x - .5), y), zy = zat(x, Math.min(T.ny - 1, y + .5)) - zat(x, Math.max(0, y - .5));
      // light from the north-west, like an old relief map
      var shade = Math.max(-1, Math.min(1, (zx + zy) * -16)), f = 1 + shade * (dark ? .2 : .12), c = tints[band], o = (py * cw + px) * 4;
      img.data[o] = Math.min(255, c[0] * f); img.data[o + 1] = Math.min(255, c[1] * f); img.data[o + 2] = Math.min(255, c[2] * f); img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  function readout(e) {
    var fig = e.target.closest && e.target.closest('[data-terrain]'), T = TER;
    if (!fig || !T) return;
    var svg = fig.querySelector('svg'), r = svg.getBoundingClientRect();
    var x = (e.clientX - r.left) / r.width * T.W, y = (e.clientY - r.top) / r.height * T.H;
    if (x < 0 || y < 0 || x > T.W || y > T.H) return;
    svg.querySelector('.cx').setAttribute('x1', x); svg.querySelector('.cx').setAttribute('x2', x);
    svg.querySelector('.cy').setAttribute('y1', y); svg.querySelector('.cy').setAttribute('y2', y);
    var near = null, best = 1e9;
    T.peaks.forEach(function (p) { var d = Math.hypot(x - p.x, y - p.y) / p.s; if (d < best) { best = d; near = p; } });
    var zi = T.z[Math.round(y / T.g) * T.nx + Math.round(x / T.g)] || 0, a = areaByName[near.name];
    fig.querySelector('.readout').innerHTML = '<b>' + (best < 1.4 ? esc(near.name) : 'open country') + '</b><br>grid ' + gridRef(x, y) + ' · elev ' + Math.round(zi / T.zmax * 1000) + ' m<br>' +
      (best < 1.4 ? plural(a.files, 'file') + ' · ' + plural(a.pages.length, 'page') + (Object.keys(a.uses).length ? ' · uses ' + esc(Object.keys(a.uses).join(', ')) : '') : 'nearest: ' + esc(near.name));
  }

  // ---------- plates ----------
  var REG = '<i class="reg tl"></i><i class="reg tr"></i><i class="reg bl"></i><i class="reg br"></i>';
  function section(title, n, html, lede) {
    return '<section class="sheet">' + REG + '<header class="marg"><span class="no"></span><h2 class="sec">' + esc(title) + (n != null ? '<span class="n">' + n + '</span>' : '') + '</h2></header>' +
      (lede ? '<p class="lede">' + lede + '</p>' : '') + html + '</section>';
  }
  function sheet(html, cls) { return '<section class="sheet' + (cls ? ' ' + cls : '') + '">' + REG + html + '</section>'; }
  function intro(title, lede) { return '<div class="intro"><h2>' + esc(title) + '</h2><p>' + lede + '</p></div>'; }

  // ---------- views ----------
  function statusDots(byS) {
    return '<div class="dots">' + STATUS.filter(function (s) { return byS[s]; }).map(function (s) { return st(s).replace('>' + s + '<', '>' + byS[s] + ' ' + s + '<'); }).join('') + '</div>';
  }
  function areaCard(a) {
    var T = terrainModel(), p = T && T.peaks.filter(function (q) { return q.name === a.name; })[0];
    return '<a class="card" href="' + href('area', a.name) + '">' + (p ? '<span class="elev">▲ ' + gridRef(p.x, p.y) + '</span>' : '') + '<h3>' + esc(a.title || a.name) + '</h3><div class="meta">' +
      a.folders.map(function (f) { return f ? f + '/' : 'root files'; }).join(', ') + ' · ' + plural(a.files, 'file') + (a.lines ? ' · ' + a.lines.toLocaleString() + ' lines' : '') + '</div>' +
      '<p>' + (a.purpose ? esc(a.purpose) : '<span class="empty">No purpose written yet.</span>') + '</p>' +
      (a.pages.length ? '<div class="spark" aria-hidden="true">' + STATUS.filter(function (s) { return a.byStatus[s]; }).map(function (s) { return '<i class="' + s + '" style="--w:' + a.byStatus[s] + '"></i>'; }).join('') + '</div>' + statusDots(a.byStatus)
        : '<div class="dots"><span class="recheck">no pages yet</span></div>') + '</a>';
  }

  function explore() {
    var h = '';
    var tr = terrain();
    if (tr) h += section('The survey', null, tr, 'Each area is a hill: the bigger the area, the higher the hill. Areas sit north of what they use, so imports run downhill. Tap a hill for its area, a mark for its page.');
    var wk = D.week;
    if (wk.pages.length || wk.files.length) {
      var items = wk.pages.map(function (id) { return pageRow(pageById[id], 'page changed'); }).concat(wk.files.slice(0, 12).map(function (f) { return fileRow(f, ago(fileByPath[f].last)); }));
      h += section('This week', null, fold(plural(wk.pages.length, 'page') + ' and ' + plural(wk.files.length, 'file') + ' changed in the last 7 days', items, false));
    }
    h += section('Areas', D.areas.length, '<div class="grid three">' + D.areas.map(areaCard).join('') + '</div>',
      D.areas.some(function (a) { return a.purpose; }) ? null : 'Areas come from the folders. Name them and write their purposes in specdoc.json "areas".');
    var loose = D.pages.filter(function (p) { return !p.areas.length && p.type !== 'area'; }).sort(byStatus);
    if (loose.length) h += section('Across the project', loose.length, rows(loose.map(function (p) { return pageRow(p); })), 'Pages that claim no code: decisions, ideas, rules.');
    return h;
  }

  function areaView(name) {
    var a = areaByName[name];
    if (!a) return notFound();
    var ps = a.pages.map(function (id) { return pageById[id]; }).filter(Boolean).sort(byStatus);
    var files = D.files.filter(function (f) { return f.area === name; });
    var groups = {};
    files.forEach(function (f) { var d = f.path.indexOf('/') >= 0 ? f.path.slice(0, f.path.lastIndexOf('/')) : '.'; (groups[d] = groups[d] || []).push(f); });
    var uses = Object.keys(a.uses);
    var h = '<div class="crumbs"><a href="#/explore">Explore</a> › area</div>' + sheet('<div class="reader"><div class="kicker" style="color:var(--soft)">area</div><h1>' + esc(a.title || a.name) + '</h1><p class="summary">' + (a.purpose ? esc(a.purpose) : 'No purpose written yet.') + '</p>' +
      '<div class="chips">' + a.folders.map(function (f) { return '<span class="chip mono">' + esc(f ? f + '/' : '(root files)') + '</span>'; }).join('') + '<span class="chip">' + plural(a.files, 'file') + '</span>' + (a.lines ? '<span class="chip">' + a.lines.toLocaleString() + ' lines</span>' : '') + '</div>' +
      (a.pages.length ? statusDots(a.byStatus) : '') +
      (uses.length || a.usedBy.length ? '<div class="two" style="margin-top:16px"><div>' + (uses.length ? '<div class="meta">Uses</div><div class="chips">' + uses.map(function (u) { return areaLink(u) + '<span class="meta">' + plural(a.uses[u], 'import') + '</span>'; }).join(' ') + '</div>' : '') + '</div><div>' +
        (a.usedBy.length ? '<div class="meta">Used by</div><div class="chips">' + a.usedBy.map(areaLink).join('') + '</div>' : '') + '</div></div>' : '') +
      '<p style="margin-top:16px"><button class="btn ghost" data-brief-area="' + esc(name) + '">Copy area brief</button></p></div>');
    h += section('Pages', ps.length, rows(ps.map(function (p) { return pageRow(p); })));
    h += section('Files', files.length, Object.keys(groups).sort().map(function (d) {
      return fold('<span class="mono">' + esc(d) + '/</span> <span class="meta">' + groups[d].length + '</span>', groups[d].map(function (f) { return fileRow(f.path, f.unused ? 'nothing imports it' : ''); }), Object.keys(groups).length < 4);
    }).join(''));
    return h;
  }

  function factsBlock(p) {
    if (!p.facts.length) return '';
    var ok = p.facts.filter(function (f) { return f.ok === true; }).length;
    return section('Facts', ok + '/' + p.facts.length, '<ul class="facts">' + p.facts.map(function (f) {
      return '<li class="' + (f.ok === true ? 'ok' : f.ok === false ? 'bad' : 'na') + '"><span class="mark" aria-label="' + (f.ok === true ? 'holds' : f.ok === false ? 'fails' : 'not checked') + '"></span><span>' + esc(f.line) + '</span></li>';
    }).join('') + '</ul>', p.status === 'planned' ? 'Not checked yet: the page is planned.' : 'Each line is checked against the code on every run.');
  }

  function pageView(id) {
    var p = pageById[id];
    if (!p) return notFound();
    var h = '<div class="crumbs"><a href="#/investigate">Investigate</a> › ' + (p.areas.length ? p.areas.map(function (a) { return '<a href="' + href('area', a) + '">' + esc(a) + '</a>'; }).join(', ') + ' › ' : '') + esc(p.id) + '</div>';
    var inner = '<article class="reader"><div class="chips" style="margin-top:0">' + st(p.status) + (p.type ? '<span class="chip">' + esc(p.type) + '</span>' : '') + (p.recheck ? '<span class="recheck">being re-checked</span>' : '') +
      (p.supersededBy ? '<a class="chip" href="' + href('page', p.supersededBy) + '">replaced by ' + esc((pageById[p.supersededBy] || {}).title || p.supersededBy) + '</a>' : '') + '</div>' +
      '<h1>' + esc(p.title) + '</h1><p class="summary">' + esc(p.summary) + '</p>' +
      '<div class="two"><div class="body">' + (md(p.body) || '<p class="empty">No body.</p>') + '</div><aside>';
    var decisions = p.decisions.map(function (d) { return pageById[d]; }).filter(Boolean);
    if (decisions.length) {
      inner += section('The decisions behind it', decisions.length, decisions.map(function (d) {
        var q = /^\s*>\s*(.+)$/m.exec(d.body);
        return '<blockquote class="quote">' + (q ? inline(q[1].replace(/^["“]|["”]$/g, '')) : esc(d.summary)) + '<a class="who" href="' + href('page', d.id) + '">' + esc(d.title) + '</a></blockquote>';
      }).join('<div style="height:10px"></div>'));
    }
    inner += factsBlock(p);
    if (p.code.length) inner += section('Files', p.code.length, rows(p.code.map(function (c) {
      var parts = c.split('#'), f = parts[0].replace(/\/$/, '');
      return fileRow(f, parts[1] ? '#' + esc(parts[1]) : (fileByPath[f] ? '' : 'folder'));
    })));
    if (p.uses.length) inner += section('Uses', p.uses.length, '<div class="chips">' + p.uses.map(function (x) { return pageLink(x); }).join('') + '</div>', 'Pages whose code this page\'s code imports.');
    if (p.usedBy.length) inner += section('Used by', p.usedBy.length, '<div class="chips">' + p.usedBy.map(function (x) { return pageLink(x); }).join('') + '</div>');
    var linked = [].concat(p.links, p.refs, p.replaces, p.about).filter(function (v, i, a) { return a.indexOf(v) === i && v !== p.id && p.decisions.indexOf(v) < 0; });
    if (linked.length) inner += section('Links', linked.length, '<div class="chips">' + linked.map(function (x) { return pageLink(x); }).join('') + '</div>');
    var back = D.pages.filter(function (q) { return q.id !== p.id && [].concat(q.links, q.refs, q.about, q.replaces).indexOf(p.id) >= 0; });
    if (back.length) inner += section('Linked from', back.length, '<div class="chips">' + back.map(function (q) { return pageLink(q.id); }).join('') + '</div>');
    inner += '<p style="margin-top:22px"><button class="btn" data-brief-page="' + esc(p.id) + '">Copy brief</button></p><p class="meta mono">' + esc(p.file) + (p.changed ? ' · edited ' + ago(p.changed) : '') + '</p></aside></div></article>';
    return h + sheet(inner);
  }

  function fileView(path) {
    var f = fileByPath[path];
    if (!f) {
      var under = D.files.filter(function (x) { return x.path.indexOf(path + '/') === 0; });
      if (!under.length) return notFound();
      return '<div class="crumbs"><a href="#/explore">Explore</a> › folder</div>' + intro(path + '/', plural(under.length, 'file')) + section('Files', under.length, rows(under.map(function (x) { return fileRow(x.path); })));
    }
    var h = '<div class="crumbs"><a href="#/explore">Explore</a> › ' + (f.area ? '<a href="' + href('area', f.area) + '">' + esc(f.area) + '</a> › ' : '') + 'file</div>' +
      sheet('<div class="reader"><div class="kicker" style="color:var(--soft)">file</div><h1 class="mono" style="font-size:clamp(1.1rem,4vw,1.5rem)">' + esc(f.path) + '</h1><div class="chips">' + (f.lines ? '<span class="chip">' + f.lines + ' lines</span>' : '') +
      (f.churn ? '<span class="chip">' + plural(f.churn, 'change') + ' in 90 days</span>' : '') + (f.last ? '<span class="chip">last changed ' + ago(f.last) + '</span>' : '') + '</div></div>');
    h += section('Described by', f.pages.length, f.pages.length ? rows(f.pages.map(function (id) { return pageRow(pageById[id]); })) : '<p class="notice">No page describes this file yet.</p>');
    if (f.imports.length) h += section('Uses', f.imports.length, rows(f.imports.map(function (x) { return fileRow(x.replace(/\/$/, '')); })));
    h += section('Used by', f.importedBy.length, f.importedBy.length ? rows(f.importedBy.map(function (x) { return fileRow(x); })) : '<p class="notice">Nothing in the project imports this file' + (f.unused ? '.' : ' (it looks like an entry point).') + '</p>');
    return h;
  }

  function investigate() {
    var f = state.statusFilter;
    var ps = D.pages.filter(function (p) { return p.type !== 'area' && (!f || p.status === f); }).sort(byStatus);
    var counts = {}; D.pages.forEach(function (p) { if (p.type !== 'area') counts[p.status] = (counts[p.status] || 0) + 1; });
    var h = intro('Investigate', 'Pick a feature to see its facts, its files, what it uses, what uses it, and the decisions behind it. Or search for a file above.');
    var inner = '<div class="filters">' + '<button data-filter="" aria-pressed="' + (!f) + '">all</button>' + STATUS.filter(function (s) { return counts[s]; }).map(function (s) {
      return '<button data-filter="' + s + '" aria-pressed="' + (f === s) + '">' + st(s).replace('>' + s + '<', '>' + s + ' ' + counts[s] + '<') + '</button>';
    }).join('') + '</div>';
    var byArea = {};
    ps.forEach(function (p) { var k = p.areas[0] || '(across the project)'; (byArea[k] = byArea[k] || []).push(p); });
    inner += Object.keys(byArea).sort().map(function (k) { return fold(esc(k) + ' <span class="meta">' + byArea[k].length + '</span>', byArea[k].map(function (p) { return pageRow(p); }), true); }).join('');
    if (!ps.length) inner += '<p class="empty">No pages yet. Run survey to draft them.</p>';
    return h + section('Features by area', ps.length, inner);
  }

  function planView() {
    var h = intro('Plan', 'What is planned, what each needs first and what it would touch. Copy a brief to hand one to an agent or a person.');
    var idle = D.plan.filter(function (x) { return x.idleDays != null && x.idleDays >= 21; });
    var inner = D.plan.length ? '<div class="grid">' + D.plan.map(function (x) {
      var p = pageById[x.id];
      return '<div class="card"><div class="chips" style="margin-top:0">' + st('planned') + (x.idleDays != null && x.idleDays >= 21 ? '<span class="chip">untouched ' + Math.round(x.idleDays / 7) + ' weeks</span>' : '') + '</div>' +
        '<h3 style="margin-top:8px"><a href="' + href('page', p.id) + '">' + esc(p.title) + '</a></h3><p>' + esc(p.summary) + '</p>' +
        (x.needs.length ? '<div class="meta" style="margin-top:12px">Needs first</div><div class="chips">' + x.needs.map(function (id) { return pageLink(id); }).join('') + '</div>' : '') +
        (x.touches.length ? '<div class="meta" style="margin-top:12px">Would touch</div><div class="chips">' + x.touches.map(fileLink).join('') + '</div>' : '') +
        '<p style="margin-top:14px"><button class="btn ghost" data-brief-page="' + esc(p.id) + '">Copy brief</button></p></div>';
    }).join('') + '</div>' + (idle.length ? '<p class="meta" style="margin-top:12px">' + plural(idle.length, 'plan') + ' untouched for three weeks or more.</p>' : '')
      : '<p class="notice">Nothing is planned. A planned page is written before its code: status planned.</p>';
    h += section('Planned', D.plan.length, inner);
    h += section('Brief an area', D.areas.length, '<div class="chips">' + D.areas.map(function (a) { return '<button class="chip" data-brief-area="' + esc(a.name) + '">▦ ' + esc(a.name) + '</button>'; }).join('') + '</div>');
    return h;
  }

  function pruneView() {
    var P = D.prune, h = intro('Prune', 'Candidates to delete, merge or improve. Each list is a lead, not a verdict: check before cutting.');
    var unusedByArea = {};
    P.unused.forEach(function (f) { var a = (fileByPath[f] || {}).area || '?'; (unusedByArea[a] = unusedByArea[a] || []).push(f); });
    h += section('Nothing imports these', P.unused.length, P.unused.length ? Object.keys(unusedByArea).sort().map(function (a) {
      return fold(esc(a) + ' <span class="meta">' + unusedByArea[a].length + '</span>', unusedByArea[a].map(function (f) { return fileRow(f); }), false);
    }).join('') : '<p class="empty">Every code file is imported by another, or is an entry point.</p>', 'Code files no other file imports and that do not look like entry points (scripts, pages, tests, configs). List real entry points in specdoc.json "entries".');
    h += section('Dropped, but the code remains', P.droppedLeft.length, rows(P.droppedLeft.map(function (d) { var p = pageById[d.page]; return pageRow(p, d.files.length + ' claimed files still here'); })),
      'Retired pages whose claimed files still exist.');
    h += section('Big areas with few pages', P.thin.length, rows(P.thin.map(function (t) {
      return '<a class="row" href="' + href('area', t.area) + '"><span class="grow"><b>' + esc(t.area) + '</b><span class="sub">' + plural(t.files, 'file') + ', ' + plural(t.pages, 'page') + '</span></span></a>';
    })), 'Much code, little written down: where a newcomer (or an agent) gets lost.');
    h += section('Changes constantly', P.hot.length, rows(P.hot.map(function (x) { return fileRow(x.file, plural(x.churn, 'change')); })), 'Most commits in the last 90 days (git).');
    h += section('Everything depends on these', P.core.length, rows(P.core.map(function (x) { return fileRow(x.file, plural(x.importers, 'importer')); })), 'Change with care.');
    return h;
  }

  function searchResults(q) {
    var t = q.toLowerCase(), out = [];
    D.areas.forEach(function (a) { if ((a.name + ' ' + a.purpose).toLowerCase().indexOf(t) >= 0) out.push('<a class="row" href="' + href('area', a.name) + '"><span>▲</span><span class="grow"><b>' + esc(a.name) + '</b><span class="sub">area · ' + esc(a.purpose || plural(a.files, 'file')) + '</span></span></a>'); });
    var ps = D.pages.filter(function (p) { return (p.id + ' ' + p.title + ' ' + p.summary).toLowerCase().indexOf(t) >= 0; });
    var deep = D.pages.filter(function (p) { return ps.indexOf(p) < 0 && p.body.toLowerCase().indexOf(t) >= 0; });
    ps.concat(deep).slice(0, 25).forEach(function (p) { out.push(pageRow(p)); });
    D.files.filter(function (f) { return f.path.toLowerCase().indexOf(t) >= 0; }).slice(0, 25).forEach(function (f) { out.push(fileRow(f.path)); });
    return section('Search: ' + q, out.length + (out.length >= 50 ? '+' : ''), rows(out));
  }

  function notFound() { return sheet('<p class="notice">Not on this map. <a href="#/explore">Back to Explore</a></p>'); }

  // ---------- shell ----------
  function rose() {
    var pts = [];
    for (var k = 0; k < 8; k++) {
      var main = k % 2 === 0, len = main ? 44 : 27, w = main ? 7 : 5, rot = k * 45;
      pts.push('<g transform="rotate(' + rot + ')"><path d="M0 ' + -len + 'L' + w + ' ' + -w + 'L0 0Z" fill="currentColor"' + (k === 0 ? ' class="n"' : '') + '/><path d="M0 ' + -len + 'L' + -w + ' ' + -w + 'L0 0Z" fill="currentColor" opacity=".45"' + (k === 0 ? ' class="n"' : '') + '/></g>');
    }
    return '<svg class="rose" viewBox="-56 -60 112 116" aria-hidden="true"><circle r="47" fill="none" stroke="currentColor" stroke-width=".8"/><circle r="40" fill="none" stroke="currentColor" stroke-width=".5" stroke-dasharray="1 2.6"/>' +
      pts.join('') + '<circle r="3" fill="currentColor"/><text y="-50" text-anchor="middle" font-size="10" fill="currentColor" font-family="var(--sc)">N</text></svg>';
  }
  function lensOf(route) { return { area: 'explore', file: 'explore', page: 'investigate' }[route[0]] || route[0] || 'explore'; }
  function header(lens) {
    var H = D.health, s = H.byStatus;
    var pct = H.progress.of ? Math.round(100 * H.progress.done / H.progress.of) : 0;
    var cur = root.getAttribute('data-skin');
    var swatch = { paper: '#f1e9d5;border-color:#6b4f2e', night: '#0b1626', terminal: '#041007;box-shadow:inset 0 0 0 2px #39ff7a', amber: '#120a02;box-shadow:inset 0 0 0 2px #ffb23e', blueprint: '#14477d' };
    var skins = Object.keys(D.skins).map(function (k) { return '<label><input type="radio" name="skin" value="' + k + '"' + (cur === k ? ' checked' : '') + '><span class="sw" style="background:' + (swatch[k] || '#888') + '"></span>' + esc(D.skins[k]) + '</label>'; }).join('');
    return '<header class="top"><div class="cartouche"><div class="kicker">a survey of the project</div><h1>' + esc(D.project.name) + '</h1><div class="ornament"><span>SPECDOCTOR · ' + esc(D.project.generated.slice(0, 10)) + '</span></div>' +
      (D.project.about ? '<p class="about">' + esc(D.project.about) + '</p>' : '') + '</div>' + rose() +
      (H.progress.of ? '<div class="scale" style="--pct:' + pct + '"><div class="ticks" role="img" aria-label="' + H.progress.done + ' of ' + H.progress.of + ' pages built or live"><span class="fill"></span></div>' +
        '<div class="labels"><span>0</span><span>' + H.progress.done + ' of ' + H.progress.of + ' built or live</span><span>' + H.progress.of + '</span></div><div class="counts">' +
        STATUS.filter(function (k) { return s[k]; }).map(function (k) { return st(k).replace('>' + k + '<', '>' + s[k] + ' ' + k + '<'); }).join('') + '</div></div>' : '') + '</header>' +
      '<nav class="lenses" aria-label="Lenses"><div class="lensrow"><div class="tabs" role="tablist">' + LENSES.map(function (l) {
        return '<button role="tab" data-lens="' + l[0] + '" aria-current="' + (lens === l[0] ? 'page' : 'false') + '">' + l[1] + (lens === l[0] ? '<i class="ind"></i>' : '') + '</button>';
      }).join('') + '</div><button class="iconbtn" popovertarget="look" aria-label="Look and effects">Aa</button>' +
      '<div id="look" popover><h4>Skin</h4>' + skins + '<h4 style="margin-top:12px">Effects</h4><label><input type="checkbox" data-effects' + (root.getAttribute('data-effects') === 'on' ? ' checked' : '') +
      '> Motion, CRT glow and drawing-in (off when your system asks for less motion)</label></div>' +
      '</div><div class="search"><input type="search" placeholder="Search pages, areas, files" aria-label="Search" value="' + esc(state.query) + '"><kbd>/</kbd></div></nav>';
  }
  function render() {
    var route = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
    var view = route[0] || 'explore', arg = route.slice(1).join('/');
    var lens = lensOf(route);
    var body = state.query.trim().length > 1 ? searchResults(state.query.trim())
      : view === 'area' ? areaView(arg) : view === 'page' ? pageView(arg) : view === 'file' ? fileView(arg)
        : view === 'investigate' ? investigate() : view === 'plan' ? planView() : view === 'prune' ? pruneView() : explore();
    var hadFocus = document.activeElement && document.activeElement.type === 'search';
    var caret = hadFocus ? document.activeElement.selectionStart : null;
    app.innerHTML = '<div class="wrap">' + header(lens) + '<main>' + body + '</main><footer class="foot">Surveyed by specdoctor from ' + esc(D.project.pagesRoot) + ' and the code' +
      (D.project.commit ? ' at ' + esc(D.project.commit) : '') + ', ' + esc(D.project.generated.slice(0, 10)) + '. Imports read by ' + esc(D.project.parser) + '. Regenerate: <span class="mono">' + esc(D.project.tool) + ' map</span></footer></div>';
    if (hadFocus) { var inp = app.querySelector('input[type=search]'); inp.focus(); if (caret != null) inp.setSelectionRange(caret, caret); }
    document.title = D.project.name + ': ' + (view === 'page' && pageById[arg] ? pageById[arg].title : view === 'area' ? arg : lens);
    paintTerrain();
  }
  function motion() { return root.getAttribute('data-effects') === 'on' && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function go() {
    var done = function () { render(); window.scrollTo(0, 0); };
    if (document.startViewTransition && motion()) document.startViewTransition(done); else done();
  }

  app.addEventListener('click', function (e) {
    var t = e.target.closest('[data-lens],[data-brief-page],[data-brief-area],[data-filter],a[href^="#/"]');
    if (!t) return;
    if (t.hasAttribute('data-lens')) { state.query = ''; location.hash = '#/' + t.getAttribute('data-lens'); }
    else if (t.hasAttribute('data-brief-page')) copy(pageBrief(pageById[t.getAttribute('data-brief-page')]));
    else if (t.hasAttribute('data-brief-area')) copy(areaBrief(areaByName[t.getAttribute('data-brief-area')]));
    else if (t.hasAttribute('data-filter')) { state.statusFilter = t.getAttribute('data-filter') || null; render(); }
    else if (t.tagName.toLowerCase() === 'a' && state.query) { state.query = ''; }
  });
  app.addEventListener('change', function (e) {
    if (e.target.name === 'skin') { root.setAttribute('data-skin', e.target.value); pref('skin', e.target.value); paintTerrain(); }
    if (e.target.hasAttribute('data-effects')) { var v = e.target.checked ? 'on' : 'off'; root.setAttribute('data-effects', v); pref('effects', v); }
  });
  app.addEventListener('input', function (e) { if (e.target.type === 'search') { state.query = e.target.value; render(); } });
  app.addEventListener('pointermove', readout);
  document.addEventListener('keydown', function (e) {
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); var i = app.querySelector('input[type=search]'); if (i) i.focus(); }
    if (e.key === 'Escape' && state.query) { state.query = ''; render(); }
  });
  window.addEventListener('hashchange', go);
  render();
})();

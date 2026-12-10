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
  var state = { query: '', menu: false, statusFilter: null, sel: null, blasting: false, flyToSel: false, comments: [], trail: [], linkFrom: null };
  var LIVE = D.live || null;

  // ---------- preferences (skin, effects), kept in localStorage when allowed ----------
  function pref(k, v) { try { if (v === undefined) return localStorage.getItem('specdoctor.' + k); localStorage.setItem('specdoctor.' + k, v); } catch (e) { return null; } }
  root.setAttribute('data-skin', pref('skin') || D.skin || 'paper');
  root.setAttribute('data-effects', pref('effects') || 'on');

  // ---------- helpers ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function href(kind, id) { return '#/' + kind + '/' + encodeURIComponent(id); }
  function st(s) { return '<span class="st ' + esc(s) + '">' + esc(s) + '</span>'; }
  // an area's folder entry: `dir/`, or a file as it is (an area may name single files)
  function folderName(f, root) { return !f ? root : fileByPath[f] ? f : f + '/'; }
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
  function section(title, n, html, lede) {
    return '<h2 class="sec">' + esc(title) + (n != null ? ' <span class="n">' + n + '</span>' : '') + '</h2>' + (lede ? '<p class="lede">' + lede + '</p>' : '') + html;
  }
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
      (a.purpose || 'Purpose not written yet.'), '', 'Folders: ' + a.folders.map(function (f) { return folderName(f, '(root files)'); }).join(', ') + ' (' + a.files + ' files).'];
    if (Object.keys(a.uses).length) out.push('Uses: ' + Object.keys(a.uses).join(', ') + '.');
    if (a.usedBy.length) out.push('Used by: ' + a.usedBy.join(', ') + '.');
    out.push('', '## Pages');
    ps.forEach(function (p) { out.push('- ' + p.title + ' (' + p.status + '): ' + p.summary); });
    out.push('', 'Full text: `' + D.project.tool + ' pack ' + ps.map(function (p) { return p.id; }).join(' ') + '`');
    return out.join('\n') + '\n';
  }

  // ---------- blast radius: what depends on a file, a page or an area (importers, transitively) ----------
  function filesOf(p) {
    var out = [];
    p.code.forEach(function (c) {
      var f = c.split('#')[0].replace(/\/$/, '');
      if (fileByPath[f]) out.push(f);
      else D.files.forEach(function (x) { if (f === '' || x.path.indexOf(f + '/') === 0) out.push(x.path); });
    });
    return out.filter(function (v, i, a) { return a.indexOf(v) === i; });
  }
  function startOf(sel) {
    if (sel.kind === 'page') return filesOf(pageById[sel.id]);
    if (sel.kind === 'area') return D.files.filter(function (f) { return f.area === sel.id; }).map(function (f) { return f.path; });
    return fileByPath[sel.id] ? [sel.id] : [];
  }
  function blast(sel) {
    var start = startOf(sel), seen = {}, direct = {}, queue = [];
    start.forEach(function (f) { seen[f] = 0; queue.push(f); });
    while (queue.length) {
      var f = queue.shift(), x = fileByPath[f];
      (x ? x.importedBy : []).forEach(function (i) {
        if (seen[i] != null) return;
        seen[i] = seen[f] + 1; if (seen[i] === 1) direct[i] = true; queue.push(i);
      });
    }
    var files = Object.keys(seen).filter(function (f) { return seen[f] > 0; });
    var pages = {}, areas = {};
    files.forEach(function (f) {
      var x = fileByPath[f];
      if (!x) return; // an importer outside the map's files (a test, say)
      if (x.area) areas[x.area] = true;
      x.pages.forEach(function (id) { if (!(sel.kind === 'page' && id === sel.id)) pages[id] = pages[id] || (direct[f] ? 1 : 2); });
    });
    start.forEach(function (f) { if (fileByPath[f] && fileByPath[f].area) delete areas[fileByPath[f].area]; });
    if (sel.kind === 'area') delete areas[sel.id];
    return { start: start, files: files, direct: Object.keys(direct), pages: pages, areas: Object.keys(areas) };
  }
  function blastText(b) {
    if (!b.start.length) return 'It claims no code, so changing it breaks nothing in the code.';
    if (!b.files.length) return 'Nothing imports its code: a change stays inside ' + plural(b.start.length, 'file') + '.';
    var np = Object.keys(b.pages).length;
    return 'A change can reach ' + plural(b.files.length, 'file') + ' (' + b.direct.length + ' import it directly), ' + plural(np, 'page') + (b.areas.length ? ' and ' + plural(b.areas.length, 'other area') : '') + '.';
  }
  function blastSection(sel) {
    var b = blast(sel), ids = Object.keys(b.pages).sort(function (x, y) { return b.pages[x] - b.pages[y] || byStatus(pageById[x], pageById[y]); });
    return section('If this changes', ids.length || null, '<p class="lede">' + esc(blastText(b)) + '</p>' + (ids.length ? '<div class="chips">' + ids.map(function (id) { return pageLink(id, b.pages[id] === 1 ? 'direct' : ''); }).join('') + '</div>' : '') +
      '<p><button class="btn ghost" data-showmap="' + esc(sel.kind + ':' + sel.id) + '">Show on the map</button></p>');
  }

  // ---------- the zoomable map: areas in layers, their pages inside, each page's files and facts deeper in ----------
  // ---------- layered graph layout (Sugiyama): cycles broken, redundant links hidden, crossings minimised,
  // long links routed through the gaps, link ends spread along each box ----------
  var CW = 240, CH = 230, GAP = 16, PAD = 24, HEAD = 64;
  var Z = null;
  function layout() {
    var placed = {}, groups = D.areas.map(function (a) {
      var ps = a.pages.map(function (id) { return pageById[id]; }).filter(function (p) { return p && p.type !== 'area' && !placed[p.id] && (placed[p.id] = true); }).sort(byStatus);
      return { name: a.name, area: a, pages: ps };
    });
    var loose = D.pages.filter(function (p) { return !placed[p.id] && p.type !== 'area'; }).sort(byStatus);
    if (loose.length) groups.push({ name: '', area: null, pages: loose });
    groups.forEach(function (g) {
      var n = g.pages.length, cols = n ? Math.max(1, Math.ceil(Math.sqrt(n * 1.4))) : 0, rws = n ? Math.ceil(n / cols) : 0;
      g.cols = cols;
      if (n) { g.w = Math.max(300, cols * CW + (cols - 1) * GAP + 2 * PAD); g.h = HEAD + rws * CH + (rws - 1) * GAP + PAD; }
      else { g.w = Math.max(200, 40 + 13 * (g.area.title || g.name).length); g.h = 72; g.compact = true; }
    });
    var byName = {}; groups.forEach(function (g) { if (g.area) byName[g.name] = g; });
    var names = Object.keys(byName).sort();
    var breaks = {};
    D.boundaries.forEach(function (b) { (b.edges || []).forEach(function (e) { breaks[e[0] + '>' + e[1]] = true; }); });
    var all = []; // every "uses" link, as drawn: a uses b
    names.forEach(function (a) { Object.keys(byName[a].area.uses).sort().forEach(function (b) { if (byName[b] && b !== a) all.push({ a: a, b: b, n: byName[a].area.uses[b], br: !!breaks[a + '>' + b] }); }); });
    // 1. break cycles: a link that closes a cycle is laid out upward (reversed), still drawn a -> b
    var state = {}, out = {};
    names.forEach(function (n) { out[n] = []; });
    all.forEach(function (e) { out[e.a].push(e); });
    function dfs(n) {
      state[n] = 1;
      out[n].forEach(function (e) { if (state[e.b] === 1) e.up = true; else if (!state[e.b]) dfs(e.b); });
      state[n] = 2;
    }
    names.forEach(function (n) { if (!state[n]) dfs(n); });
    all.forEach(function (e) { e.u = e.up ? e.b : e.a; e.v = e.up ? e.a : e.b; });
    // 2. transitive reduction: hide u -> v when v is reached from u another way (a boundary break always shows)
    var kids = {}; names.forEach(function (n) { kids[n] = []; });
    all.forEach(function (e) { if (kids[e.u].indexOf(e.v) < 0) kids[e.u].push(e.v); });
    var reach = {};
    function R(n) { if (reach[n]) return reach[n]; var s = {}; reach[n] = s; kids[n].forEach(function (c) { s[c] = true; var r = R(c); for (var k in r) s[k] = true; }); return s; }
    names.forEach(R);
    all.forEach(function (e) { e.shown = e.br || !kids[e.u].some(function (c) { return c !== e.v && R(c)[e.v]; }); });
    var shown = all.filter(function (e) { return e.shown; });
    // 3. layers: longest path over the shown links; areas with no links go to a row of their own at the bottom
    var linked = {}; shown.forEach(function (e) { linked[e.u] = linked[e.v] = true; });
    var lv = {};
    function level(n) { if (lv[n] != null) return lv[n]; lv[n] = 0; var m = 0; shown.forEach(function (e) { if (e.u === n) m = Math.max(m, level(e.v) + 1); }); return (lv[n] = m); }
    var graphNodes = names.filter(function (n) { return linked[n]; });
    graphNodes.forEach(level);
    var top = Math.max.apply(null, [0].concat(graphNodes.map(function (n) { return lv[n]; })));
    var ranks = []; for (var r = 0; r <= top; r++) ranks.push([]);
    graphNodes.forEach(function (n) { var g = byName[n]; g.rank = top - lv[n]; g.real = true; ranks[g.rank].push(g); });
    // 4. long links become chains through dummy points, one per layer crossed
    var segs = []; // [upper item, lower item] between rank r and r+1
    shown.forEach(function (e) {
      var u = byName[e.u], v = byName[e.v], chain = [u];
      for (var k = u.rank + 1; k < v.rank; k++) { var d = { dummy: true, w: 14, rank: k, edge: e }; ranks[k].push(d); chain.push(d); }
      chain.push(v); e.chain = chain;
      for (var i = 0; i + 1 < chain.length; i++) segs.push([chain[i], chain[i + 1]]);
    });
    // 5. order within layers: barycentre sweeps, keeping the order with the fewest crossings
    ranks.forEach(function (rk) { rk.sort(function (x, y) { return (x.dummy ? 1 : 0) - (y.dummy ? 1 : 0) || (y.h || 0) - (x.h || 0); }); rk.forEach(function (it, i) { it.pos = i; }); });
    var up = {}, down = {};
    function nbrs(it, dir) { return segs.filter(function (s) { return s[dir ? 0 : 1] === it; }).map(function (s) { return s[dir ? 1 : 0]; }); }
    ranks.forEach(function (rk) { rk.forEach(function (it) { it.ups = nbrs(it, false); it.downs = nbrs(it, true); }); });
    function crossings() {
      var c = 0;
      for (var r = 0; r + 1 < ranks.length; r++) {
        var ss = segs.filter(function (s) { return s[0].rank === r; });
        for (var i = 0; i < ss.length; i++) for (var j = i + 1; j < ss.length; j++) if ((ss[i][0].pos - ss[j][0].pos) * (ss[i][1].pos - ss[j][1].pos) < 0) c++;
      }
      return c;
    }
    function sweep(rk, ref) {
      rk.forEach(function (it) { var ns = it[ref]; it.bc = ns.length ? ns.reduce(function (s, n) { return s + n.pos; }, 0) / ns.length : it.pos; });
      rk.sort(function (x, y) { return x.bc - y.bc || x.pos - y.pos; });
      rk.forEach(function (it, i) { it.pos = i; });
    }
    var best = crossings(), keep = ranks.map(function (rk) { return rk.slice(); });
    for (var it = 0; it < 24 && best > 0; it++) {
      if (it % 2 === 0) for (var r1 = 1; r1 < ranks.length; r1++) sweep(ranks[r1], 'ups');
      else for (var r2 = ranks.length - 2; r2 >= 0; r2--) sweep(ranks[r2], 'downs');
      var c = crossings();
      if (c < best) { best = c; keep = ranks.map(function (rk) { return rk.slice(); }); }
    }
    ranks = keep; ranks.forEach(function (rk) { rk.forEach(function (it, i) { it.pos = i; }); });
    // 6. x: each item wants the mean of its neighbours' centres; order and spacing kept by isotonic regression (PAVA)
    function space(a, b) { return (a.w + b.w) / 2 + (a.dummy && b.dummy ? 18 : a.dummy || b.dummy ? 40 : 90); }
    ranks.forEach(function (rk) { var x = 0; rk.forEach(function (it, i) { if (i) x += space(rk[i - 1], it); it.cx = x; }); });
    function place(rk, want) {
      if (!rk.length) return;
      var off = [0]; for (var i = 1; i < rk.length; i++) off.push(off[i - 1] + space(rk[i - 1], rk[i]));
      var blocks = [];
      rk.forEach(function (it, i) {
        var w = it.dummy ? 2 : 1;
        blocks.push({ v: want(it) - off[i], w: w, n: 1 });
        while (blocks.length > 1 && blocks[blocks.length - 2].v > blocks[blocks.length - 1].v) {
          var b2 = blocks.pop(), b1 = blocks.pop();
          blocks.push({ v: (b1.v * b1.w + b2.v * b2.w) / (b1.w + b2.w), w: b1.w + b2.w, n: b1.n + b2.n });
        }
      });
      var k = 0; blocks.forEach(function (b) { for (var j = 0; j < b.n; j++, k++) rk[k].cx = b.v + off[k]; });
    }
    function mean(ns, it) { return ns.length ? ns.reduce(function (s, n) { return s + n.cx; }, 0) / ns.length : it.cx; }
    for (var pass = 0; pass < 10; pass++) {
      var ref = pass < 8 ? (pass % 2 ? 'downs' : 'ups') : null;
      var order = pass % 2 ? ranks.slice().reverse() : ranks;
      order.forEach(function (rk) { place(rk, function (it) { return ref ? (it[ref].length ? mean(it[ref], it) : it.cx) : mean(it.ups.concat(it.downs), it); }); });
    }
    var minX = Infinity, maxX = -Infinity;
    ranks.forEach(function (rk) { rk.forEach(function (it) { minX = Math.min(minX, it.cx - it.w / 2); maxX = Math.max(maxX, it.cx + it.w / 2); }); });
    if (!isFinite(minX)) { minX = 0; maxX = 0; }
    // 7. y: layer bands; the gap below a layer grows with the links crossing it
    var y = 0, bandTop = [], bandH = [];
    ranks.forEach(function (rk, r) {
      bandTop[r] = y;
      bandH[r] = Math.max.apply(null, [0].concat(rk.filter(function (it) { return !it.dummy; }).map(function (it) { return it.h; })));
      var n = segs.filter(function (s) { return s[0].rank === r; }).length;
      y += bandH[r] + 70 + Math.min(120, 7 * n);
    });
    ranks.forEach(function (rk, r) { rk.forEach(function (it) { it.cx -= minX; if (!it.dummy) { it.x = it.cx - it.w / 2; it.y = bandTop[r]; } }); });
    var W = Math.max(0, maxX - minX), H = ranks.length ? y - 70 : 0;
    // 8. the rest (areas with no links, then pages in no area) in wrapped rows below
    var rest = names.filter(function (n) { return !linked[n]; }).map(function (n) { return byName[n]; }).sort(function (a, b) { return b.h - a.h || a.name.localeCompare(b.name); });
    if (loose.length) rest.push(groups[groups.length - 1]);
    if (rest.length) {
      var wrap = Math.max(W, Math.sqrt(rest.reduce(function (s, g) { return s + (g.w + 60) * (g.h + 60); }, 0) * 2));
      var row = [], rows = [], rw = 0;
      rest.forEach(function (g) { if (row.length && rw + g.w > wrap) { rows.push(row); row = []; rw = 0; } row.push(g); rw += g.w + 60; });
      rows.push(row);
      var yy = H ? H + 160 : 0;
      rows.forEach(function (rr) {
        var wsum = rr.reduce(function (s, g) { return s + g.w; }, 0) + (rr.length - 1) * 60, x = Math.max(0, (Math.max(W, wrap) - wsum) / 2);
        rr.forEach(function (g) { g.x = x; g.y = yy; x += g.w + 60; });
        yy += Math.max.apply(null, rr.map(function (g) { return g.h; })) + 80;
        W = Math.max(W, wsum);
      });
      H = yy - 80;
    }
    // 9. ports: the ends of a box's links spread along its bottom (out) and top (in), in the order they leave
    var boxes = {}, cards = {};
    groups.forEach(function (g) {
      boxes[g.name] = g;
      g.pages.forEach(function (p, k) { cards[p.id] = { x: g.x + PAD + (k % g.cols) * (CW + GAP), y: g.y + HEAD + Math.floor(k / g.cols) * (CH + GAP), area: g.name }; });
    });
    graphNodes.forEach(function (n) {
      var g = byName[n];
      var outs = shown.filter(function (e) { return e.chain[0] === g; }).sort(function (a, b) { return a.chain[1].cx - b.chain[1].cx; });
      var ins = shown.filter(function (e) { return e.chain[e.chain.length - 1] === g; }).sort(function (a, b) { return a.chain[a.chain.length - 2].cx - b.chain[b.chain.length - 2].cx; });
      var spread = function (list, key) { list.forEach(function (e, i) { e[key] = g.x + g.w * (list.length === 1 ? .5 : .15 + .7 * i / (list.length - 1)); }); };
      spread(outs, 'px0'); spread(ins, 'px1');
    });
    var FLOOR = 150, zOf = function (rank) { return (ranks.length - 1 - rank) * FLOOR; };
    groups.forEach(function (g) { g.z = g.real ? zOf(g.rank) : 0; });
    shown.forEach(function (e) {
      var u = e.chain[0], v = e.chain[e.chain.length - 1];
      var P = [[e.px0, u.y + u.h, u.z], [e.px0, bandTop[u.rank] + bandH[u.rank], u.z]];
      e.chain.slice(1, -1).forEach(function (d) { P.push([d.cx, bandTop[d.rank], zOf(d.rank)], [d.cx, bandTop[d.rank] + bandH[d.rank], zOf(d.rank)]); });
      P.push([e.px1, v.y, v.z]);
      e.pts = P;
    });
    // room to the right of each box (for a name written beside a small box)
    groups.forEach(function (g) {
      g.room = 1e9;
      groups.forEach(function (o) { if (o !== g && o.x >= g.x + g.w - 1 && o.y < g.y + Math.max(g.h, 40) && o.y + o.h > g.y) g.room = Math.min(g.room, o.x - g.x - g.w); });
    });
    return { boxes: boxes, cards: cards, W: W, H: H, groups: groups, links: all, Zmax: zOf(0) };
  }
  function zoomMap() {
    if (!D.pages.length && !D.areas.length) return '';
    var L = layout();
    var html = L.groups.map(function (g) {
      var a = g.area;
      return '<div class="zbox' + (g.name ? '' : ' loose') + (g.compact ? ' compact' : '') + '" data-area="' + esc(g.name) + '" style="left:' + g.x + 'px;top:' + g.y + 'px;width:' + g.w + 'px;height:' + g.h + 'px">' +
        '<div class="zhead"><b>' + esc(a ? a.title || a.name : 'Across the project') + '</b><span>' + (a ? esc(a.purpose || plural(a.files, 'file')) : 'pages that claim no code') + '</span></div>' +
        (g.pages.length ? '' : '<p class="zempty">no pages yet · ' + plural(a.files, 'file') + '</p>') + '</div>';
    }).join('') + Object.keys(L.cards).map(function (id) {
      var p = pageById[id], c = L.cards[id], files = filesOf(p);
      return '<div class="zc ' + esc(p.status) + (p.recheck ? ' owed' : '') + '" data-page="' + esc(id) + '" style="left:' + c.x + 'px;top:' + c.y + 'px">' +
        '<div class="zt">' + st(p.status).replace('>' + p.status + '<', '><') + ' ' + esc(p.title) + '</div>' +
        '<div class="zd"><p>' + esc(p.summary) + '</p>' +
        (files.length ? '<ul class="zf">' + files.slice(0, 5).map(function (f) { return '<li data-file="' + esc(f) + '">' + esc(f.slice(f.lastIndexOf('/') + 1)) + '</li>'; }).join('') + (files.length > 5 ? '<li class="more">+' + (files.length - 5) + ' more</li>' : '') + '</ul>' : '') +
        (p.facts.length ? '<ul class="zx">' + p.facts.slice(0, 4).map(function (f) { return '<li class="' + (f.ok === true ? 'ok' : f.ok === false ? 'bad' : 'na') + '">' + esc(f.line) + '</li>'; }).join('') + '</ul>' : '') + '</div></div>';
    }).join('');
    Z = { L: L };
    return '<div class="zoom" tabindex="0" aria-label="Project map: pinch or scroll to zoom, drag to move, tap to select">' +
      '<svg class="zleads" aria-hidden="true"></svg><div class="zworld" style="width:' + L.W + 'px;height:' + L.H + 'px">' + html + '</div><svg class="zedges" aria-hidden="true"></svg><div class="zlabels"></div>' +
      '<div class="ztools"><div class="zfind"><input type="text" data-find placeholder="Find on the map" aria-label="Find on the map" autocomplete="off"><div class="zhits"></div></div>' +
      '<button class="iconbtn" data-z="in" aria-label="Zoom in">+</button><button class="iconbtn" data-z="out" aria-label="Zoom out">−</button><button class="iconbtn" data-z="fit" aria-label="Fit">⤢</button><button class="iconbtn" data-z="d3" aria-pressed="false" aria-label="3D floors">3D</button>' +
      (document.fullscreenEnabled ? '<button class="iconbtn" data-z="full" aria-label="Full screen">⛶</button>' : '') + '</div><div class="zpanel" hidden></div></div>' +
      '<p class="zstatus" aria-live="polite"></p>' + zbar() + (LIVE ? '<h2 class="sec">Where the agent is</h2><div class="ztrail rows"></div>' : '') +
      '<p class="legend">Pinch or scroll to zoom: areas, then their pages, then each page\'s files and facts. Drag to move (in 3D, drag turns; shift-drag moves). Tap (or point at) an area or a page: what it uses lights in the accent colour, what uses it in teal, two steps away fainter; Esc clears, arrow keys step to a neighbour. Grey arrows: uses. Red: closes a cycle. Dashed red: breaks a boundary.</p>';
  }

  // ---------- under the map: this change, and the time slider ----------
  var H = D.history && D.history.samples && D.history.samples.length > 1 ? D.history.samples : null;
  var C = D.changes && D.changes.files && D.changes.files.length ? D.changes : null;
  function shortDate(iso) { var d = new Date(iso); return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }); }
  function zbar() {
    if (!H && !C) return '';
    return '<div class="zbar">' + (C ? '<button class="btn ghost" data-z2="chg" aria-pressed="false">This change: ' + plural(C.files.length, 'file') + ', ' + plural(uniq(C.pages.concat(C.pageFiles)).length, 'page') + '</button>' : '') +
      (H ? '<div class="zhist"><button class="iconbtn" data-z2="play" aria-label="Play the history">▶</button><input type="range" min="0" max="' + (H.length - 1) + '" value="' + (H.length - 1) + '" data-hist aria-label="When"><span class="zwhen">now</span></div>' : '') + '</div>';
  }
  function uniq(a) { return a.filter(function (v, i) { return a.indexOf(v) === i; }); }
  function changeSection() {
    if (!C) return '';
    var ids = uniq(C.pages.concat(C.pageFiles)).filter(function (id) { return pageById[id]; }).sort(function (a, b) { return byStatus(pageById[a], pageById[b]); });
    var label = { A: 'added', M: 'changed', D: 'deleted', R: 'renamed' };
    var files = C.files.slice(0, 60).map(function (f) { return '<a class="row" href="' + href('file', f.path) + '"><span class="chip">' + (label[f.status] || f.status) + '</span><span class="grow mono">' + esc(f.path) + (f.uncommitted ? '<span class="sub">not committed yet</span>' : '') + '</span></a>'; });
    return section('This change', null, '<p class="lede">Since ' + esc(C.base) + (C.baseSha ? ' (' + esc(C.baseSha) + ')' : '') + ': what was touched, and the pages that describe it. Re-read those pages against the change.</p>' +
      (ids.length ? '<div class="chips">' + ids.map(function (id) { return pageLink(id); }).join('') + '</div>' : '') +
      fold(plural(C.files.length, 'file') + ' changed', files, false) + '<p><button class="btn ghost" data-showchg>Show on the map</button></p>');
  }

  var cam = null, fitCam = null, mapEsc = null;
  function parseFocus(h) {
    var m = /^#focus=(.+)$/.exec(h || ''); if (!m) return null;
    var v; try { v = decodeURIComponent(m[1]); } catch (e) { return null; }
    var k = /^(area|page|file):(.+)$/.exec(v);
    if (k) return { kind: k[1], id: k[2] };
    return areaByName[v] ? { kind: 'area', id: v } : pageById[v] ? { kind: 'page', id: v } : fileByPath[v] ? { kind: 'file', id: v } : null;
  }
  function initZoom() {
    var vp = app.querySelector('.zoom');
    if (!vp || !Z) return;
    var world = vp.querySelector('.zworld'), edges = vp.querySelector('.zedges'), leads = vp.querySelector('.zleads'), labels = vp.querySelector('.zlabels'), panel = vp.querySelector('.zpanel');
    var L = Z.L, raf = 0, lod = -1;
    // area names: inside a box wide enough, otherwise in a gutter at the side with a leader line (MapPlace.placeLabels)
    function wrapName(t) { return esc(t).replace(/([-_/.])/g, '$1<wbr>'); }
    var labelEls = Object.keys(L.boxes).map(function (n, i) {
      var el = document.createElement('button'); el.className = 'zlabel'; el.setAttribute('data-area', n);
      var a = areaByName[n]; el.innerHTML = a ? '<b>' + wrapName(a.title || a.name) + '</b> <span>' + plural(L.boxes[n].pages.length, 'page') + ' · ' + plural(a.files, 'file') + '</span>' : '<b>Across the project</b> <span>' + plural(L.boxes[n].pages.length, 'page') + '</span>';
      labels.appendChild(el); return { id: 'a' + i, name: n, el: el, b: L.boxes[n], fw: el.scrollWidth + 4, nw: el.querySelector('b').getBoundingClientRect().width + 14, gh: 18 };
    });
    // 3D floor key: one label per dependency layer, the top layer first
    var floors = [];
    L.groups.forEach(function (g) { if (g.real) (floors[g.rank] = floors[g.rank] || []).push(g); });
    var floorEls = floors.map(function (gs, r) {
      var el = document.createElement('div'); el.className = 'zfloor'; el.hidden = true;
      el.innerHTML = '<b>Floor ' + (r + 1) + '</b> <span>' + (r === 0 ? 'top · ' : r === floors.length - 1 ? 'base · ' : '') + plural(gs.length, 'area') + '</span>';
      labels.appendChild(el); return { id: 'f' + r, el: el, gs: gs, gh: 18 };
    });
    var GUT_MIN = 96, GUT_MAX = 210, measuredAt = -1;
    var nameMax = Math.max.apply(null, [60].concat(labelEls.map(function (o) { return o.nw; })));
    function gutterW() { return Math.round(Math.min(Math.max(GUT_MIN, vp.clientWidth * .3), GUT_MAX, nameMax + 14)); }
    function measureGutter(gw) {
      if (gw === measuredAt) return;
      measuredAt = gw;
      var all = labelEls.concat(floorEls);
      all.forEach(function (o) { o.el.classList.add('gut'); o.el.style.width = (gw - 12) + 'px'; o.el.style.maxWidth = ''; o.wasHidden = o.el.hidden; o.el.hidden = false; });
      all.forEach(function (o) { o.gh = o.el.offsetHeight || 18; });
      all.forEach(function (o) { o.el.hidden = o.wasHidden; });
    }
    function needGutter(s) { return s < .42 && labelEls.some(function (o) { return o.b.w * s < o.fw + 12 || o.b.h * s < 22; }); }
    function fit() {
      var w = vp.clientWidth, h = vp.clientHeight - 56, s = Math.min(w / L.W, h / L.H) * .94;
      if (needGutter(s)) s = Math.min((w - 2 * gutterW()) / L.W, h / L.H) * .94;
      return { s: s, x: (w - L.W * s) / 2, y: 56 + (h - L.H * s) / 2 };
    }
    // the map's height follows the diagram's shape (a deep chain gets a tall map), within the screen, and is tall enough
    // for the gutter names when they are needed
    if (!document.fullscreenElement) {
      var tall = Math.max(380, Math.min(innerHeight * .85, vp.clientWidth * L.H / Math.max(1, L.W) + 40));
      if (needGutter(Math.min(vp.clientWidth / L.W, (tall - 56) / L.H) * .94)) {
        measureGutter(gutterW());
        var need = labelEls.reduce(function (n, o) { return n + o.gh + 4; }, 0) / 2 * 1.15 + 72;
        tall = Math.max(tall, Math.min(innerHeight * .92, need));
      }
      vp.style.height = Math.round(tall) + 'px';
    }
    fitCam = fit();
    if (!cam) cam = fitCam;
    var links = L.links;
    // 3D: each dependency layer is a floor (the top layer highest); the world is tilted and turned, and the links and
    // names, drawn flat on top, are projected with the same matrix and perspective so they stay on their boxes
    var d3 = null, PERSP = 2200;
    function m3() {
      return new DOMMatrix().translate(cam.x, cam.y).scale(cam.s, cam.s, cam.s).translate(L.W / 2, L.H / 2).rotate(d3.ax, 0, 0).rotate(0, 0, d3.az).translate(-L.W / 2, -L.H / 2);
    }
    function proj(m, x, y, z) {
      var q = m.transformPoint(new DOMPoint(x, y, z || 0)), ox = vp.clientWidth / 2, oy = vp.clientHeight / 2, k = PERSP / Math.max(1, PERSP - q.z);
      return [ox + (q.x - ox) * k, oy + (q.y - oy) * k];
    }
    function setFloors(on) {
      world.querySelectorAll('.zbox').forEach(function (el) { var g = L.boxes[el.getAttribute('data-area')]; el.style.transform = on && g && g.z ? 'translateZ(' + g.z + 'px)' : ''; });
      world.querySelectorAll('.zc').forEach(function (el) { var c = L.cards[el.getAttribute('data-page')], g = c && L.boxes[c.area]; el.style.transform = on ? 'translateZ(' + ((g && g.z) || 0) + 'px) translateZ(2px)' : ''; });
    }
    function fit3() {
      // scale and centre the projected bounding box of the whole tilted world
      for (var i = 0; i < 3; i++) {
        var m = m3(), xs = [], ys = [];
        [0, L.W].forEach(function (x) { [0, L.H].forEach(function (y) { [0, L.Zmax].forEach(function (z) { var q = proj(m, x, y, z); xs.push(q[0]); ys.push(q[1]); }); }); });
        var bw = Math.max.apply(null, xs) - Math.min.apply(null, xs), bh = Math.max.apply(null, ys) - Math.min.apply(null, ys);
        var f = Math.min((vp.clientWidth - 2 * gutterW()) / bw, (vp.clientHeight - 56) / bh) * .92;
        var cx = (Math.max.apply(null, xs) + Math.min.apply(null, xs)) / 2, cy = (Math.max.apply(null, ys) + Math.min.apply(null, ys)) / 2;
        cam = { s: cam.s * f, x: cam.x + (vp.clientWidth / 2 - cx), y: cam.y + (28 + vp.clientHeight / 2 - cy) };
      }
    }
    function draw() {
      raf = 0;
      var M = d3 ? m3() : null;
      world.style.transform = d3 ? 'translate(' + cam.x + 'px,' + cam.y + 'px) scale3d(' + cam.s + ',' + cam.s + ',' + cam.s + ') translate(' + L.W / 2 + 'px,' + L.H / 2 + 'px) rotateX(' + d3.ax + 'deg) rotateZ(' + d3.az + 'deg) translate(' + (-L.W / 2) + 'px,' + (-L.H / 2) + 'px)'
        : 'translate(' + cam.x + 'px,' + cam.y + 'px) scale(' + cam.s + ')';
      var l = cam.s < .42 ? 0 : cam.s < 1 ? 1 : 2;
      if (l !== lod) { lod = l; vp.setAttribute('data-lod', l); }
      function P(x, y, z) { return M ? proj(M, x, y, z) : [cam.x + x * cam.s, cam.y + y * cam.s]; }
      var mk = function (id) { return '<marker id="' + id + '" viewBox="0 0 10 10" refX="8" refY="5" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z"/></marker>'; };
      var edgeHtml = '<defs>' + mk('zarr') + mk('zarr-out') + mk('zarr-in') + '</defs>' + links.map(function (e) {
        var te = trace && MapPlace.traceEdge(trace.areas, e.a, e.b), on = !!te && (e.shown || te.hop === 1), d;
        if (e.shown) {
          var Q = e.pts.map(function (q) { return P(q[0], q[1], q[2]); });
          d = 'M' + Q[0] + ' L' + Q[1];
          for (var i = 2; i < Q.length; i++) {
            if (i % 2) d += ' L' + Q[i];
            else { var my = (Q[i - 1][1] + Q[i][1]) / 2; d += ' C' + Q[i - 1][0] + ',' + my + ' ' + Q[i][0] + ',' + my + ' ' + Q[i]; }
          }
        } else {
          if (!on) return '';
          var s0 = L.boxes[e.a], t0 = L.boxes[e.b], dn = t0.y > s0.y;
          var A = P(s0.x + s0.w / 2, dn ? s0.y + s0.h : s0.y, s0.z), B = P(t0.x + t0.w / 2, dn ? t0.y : t0.y + t0.h, t0.z), m = (A[1] + B[1]) / 2;
          d = 'M' + A + ' C' + A[0] + ',' + m + ' ' + B[0] + ',' + m + ' ' + B;
        }
        var cls = (e.br ? 'break' : '') + (e.up ? ' cycle' : '') + (on ? ' on ' + te.dir + (te.hop > 1 ? ' far' : '') : '') + (e.shown ? '' : ' implied');
        return '<path class="' + cls + '" style="stroke-width:' + (1 + Math.min(3, Math.log2(1 + e.n) * .55)).toFixed(2) + 'px" d="' + d + '" ' + (e.shown && e.up ? 'marker-start' : 'marker-end') + '="url(#zarr' + (on ? '-' + te.dir : '') + ')"><title>' + esc(e.a + ' uses ' + e.b + ' (' + plural(e.n, 'import') + ')' + (e.br ? ': breaks a boundary' : '') + (e.up ? ': closes a cycle (' + e.b + ' also depends on ' + e.a + ')' : '') + (e.shown ? '' : ', through other areas too')) + '</title></path>';
      }).join('');
      // names: zoomed out, each inside its box when it fits, else in the gutter on its side; in 3D the floor key shares the left gutter
      var gw = gutterW(), vw = vp.clientWidth, vh = vp.clientHeight, lead = '', dots = '';
      measureGutter(gw);
      function rectOf(g) {
        if (!M) return { x: cam.x + g.x * cam.s, y: cam.y + g.y * cam.s, w: g.w * cam.s, h: g.h * cam.s };
        var xs = [], ys = [];
        [[g.x, g.y], [g.x + g.w, g.y], [g.x, g.y + g.h], [g.x + g.w, g.y + g.h]].forEach(function (c) { var q = P(c[0], c[1], g.z); xs.push(q[0]); ys.push(q[1]); });
        var x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys);
        return { x: x0, y: y0, w: Math.max.apply(null, xs) - x0, h: Math.max.apply(null, ys) - y0 };
      }
      var fixed = [], fTarget = {};
      floorEls.forEach(function (f) {
        f.el.hidden = !M;
        if (!M) return;
        var best = null;
        f.gs.forEach(function (g) { [[g.x, g.y], [g.x, g.y + g.h], [g.x + g.w, g.y], [g.x + g.w, g.y + g.h]].forEach(function (c) { var q = P(c[0], c[1], g.z); if (!best || q[0] < best[0]) best = q; }); });
        fTarget[f.id] = best;
        fixed.push({ side: 'left', id: f.id, want: best[1] - f.gh / 2, h: f.gh });
      });
      var boxes = l > 0 ? [] : labelEls.map(function (o) { var r = rectOf(o.b); return { id: o.id, x: r.x, y: r.y, w: r.w, h: r.h, fw: o.fw, gh: o.gh, inside: !M }; });
      // on a wide screen the gutters sit next to the drawing rather than at the screen edges
      var dx0 = Infinity, dx1 = -Infinity;
      labelEls.forEach(function (o) { var r = rectOf(o.b); dx0 = Math.min(dx0, r.x); dx1 = Math.max(dx1, r.x + r.w); });
      var lx = Math.max(0, Math.min(vw / 2 - gw, dx0 - gw - 24)), rx = Math.min(vw - gw, Math.max(vw / 2, dx1 + 24));
      var pl = MapPlace.placeLabels(boxes, { w: vw, h: vh, top: 52, gl: gw, gr: gw, lx: lx, rx: rx, gap: 4, pad: 6, fixed: fixed });
      function leader(q, ax, ay, dash) {
        var y = Math.round(q.y + (q.gh || 18) / 2), x = q.side === 'left' ? q.x + q.w + 2 : q.x - 2, x2 = q.side === 'left' ? x + 5 : x - 5;
        lead += '<path' + (dash ? ' class="guide"' : '') + ' d="M' + x + ',' + y + ' L' + x2 + ',' + y + ' L' + Math.round(ax) + ',' + Math.round(ay) + '"/>';
      }
      labelEls.forEach(function (o) {
        var q = l > 0 ? null : pl[o.id];
        o.el.hidden = !q || q.mode === 'off';
        if (o.el.hidden) return;
        var gut = q.mode === 'gutter';
        o.el.classList.toggle('gut', gut); o.el.classList.toggle('gl', gut && q.side === 'left');
        o.el.style.width = gut ? q.w + 'px' : ''; o.el.style.maxWidth = gut ? '' : q.w + 'px';
        o.el.style.transform = 'translate(' + Math.round(q.x) + 'px,' + Math.round(q.y) + 'px)';
        if (gut) { q.gh = o.gh; leader(q, q.ax, q.ay); dots += '<circle class="anchor" cx="' + Math.round(q.ax) + '" cy="' + Math.round(q.ay) + '" r="2.5"/>'; }
      });
      floorEls.forEach(function (f) {
        if (!M) return;
        var q = pl[f.id]; q.gh = f.gh;
        f.el.style.width = q.w + 'px'; f.el.style.transform = 'translate(' + Math.round(q.x) + 'px,' + Math.round(q.y) + 'px)';
        leader(q, fTarget[f.id][0], fTarget[f.id][1], true);
      });
      leads.innerHTML = lead;
      edges.innerHTML = edgeHtml + dots;
    }
    function redraw() { if (!raf) raf = requestAnimationFrame(draw); }
    // the trace: what the selected (or pointed-at) thing uses and what uses it, 1 and 2 hops (MapPlace.traceSets)
    var trace = null, hoverSel = null, hoverT = 0;
    function usesA(n) { return areaByName[n] ? Object.keys(areaByName[n].uses).filter(function (m) { return L.boxes[m]; }) : []; }
    function usedByA(n) { return areaByName[n] ? areaByName[n].usedBy.filter(function (m) { return L.boxes[m]; }) : []; }
    function usesP(id) { return pageById[id] ? pageById[id].uses.filter(function (q) { return L.cards[q]; }) : []; }
    function usedByP(id) { return pageById[id] ? pageById[id].usedBy.filter(function (q) { return L.cards[q]; }) : []; }
    function traceFor(sel) {
      if (!sel) return null;
      if (sel.kind === 'area') return L.boxes[sel.id] ? { areas: MapPlace.traceSets(sel.id, usesA, usedByA, 2), pages: null } : null;
      if (sel.kind === 'page') {
        if (!L.cards[sel.id]) return null;
        var pt = MapPlace.traceSets(sel.id, usesP, usedByP, 2);
        return { areas: MapPlace.liftTrace(pt, function (id) { return L.cards[id] ? [L.cards[id].area] : []; }), pages: pt };
      }
      var f = fileByPath[sel.id];
      if (!f) return null;
      var ft = MapPlace.traceSets(sel.id, function (x) { return (fileByPath[x] || {}).imports || []; }, function (x) { return (fileByPath[x] || {}).importedBy || []; }, 2);
      return { areas: MapPlace.liftTrace(ft, function (x) { var a = (fileByPath[x] || {}).area; return a != null && L.boxes[a] ? [a] : []; }), pages: null };
    }
    var TR = ['tr-self', 'tr-1', 'tr-2', 'tr-dim', 'tr-out', 'tr-in'];
    function mark(el, t, id) {
      TR.forEach(function (c) { el.classList.remove(c); });
      if (!t) return;
      var h = MapPlace.traceHop(t, id);
      if (h === 0) el.classList.add('tr-self');
      else if (h === 1) { el.classList.add('tr-1'); if (t.out[id] === 1) el.classList.add('tr-out'); if (t.in[id] === 1) el.classList.add('tr-in'); }
      else if (h === 2) el.classList.add('tr-2');
      else el.classList.add('tr-dim');
    }
    function applyTrace() {
      trace = traceFor(hoverSel || state.sel);
      vp.classList.toggle('focus', !!trace); vp.classList.toggle('tracing', !!trace);
      var ta = trace && trace.areas, tp = trace && trace.pages;
      world.querySelectorAll('.zbox').forEach(function (el) { mark(el, ta, el.getAttribute('data-area')); });
      labelEls.forEach(function (o) { mark(o.el, ta, o.name); });
      world.querySelectorAll('.zc').forEach(function (el) { var id = el.getAttribute('data-page'); if (tp) mark(el, tp, id); else mark(el, ta, (L.cards[id] || {}).area); });
      redraw();
    }
    function hover(t) {
      var el = t && t.closest ? t.closest('.zworld .zc[data-page], .zworld .zbox[data-area], .zlabel[data-area]') : null;
      var sel = !el ? null : el.classList.contains('zc') ? { kind: 'page', id: el.getAttribute('data-page') } : { kind: 'area', id: el.getAttribute('data-area') };
      if (sel && sel.kind === 'area' && !areaByName[sel.id]) sel = null;
      var same = (sel && hoverSel && sel.kind === hoverSel.kind && sel.id === hoverSel.id) || (!sel && !hoverSel);
      if (same) return;
      clearTimeout(hoverT);
      hoverT = setTimeout(function () { hoverSel = sel; if (!state.sel) applyTrace(); }, motion ? 90 : 0);
    }
    // the line under the map that says what is selected (read out by screen readers)
    function names(list, title) { return list.length ? ' (' + list.slice(0, 4).map(title).join(', ') + (list.length > 4 ? ' and ' + (list.length - 4) + ' more' : '') + ')' : ''; }
    function say(extra) {
      var out = app.querySelector('.zstatus'); if (!out) return;
      var s = state.sel, t;
      if (!s) t = 'Nothing selected. Tap an area or a page to trace what it uses and what uses it.';
      else if (s.kind === 'area' && areaByName[s.id]) {
        var aT = function (n) { return (areaByName[n] || {}).title || n; }, u = usesA(s.id), b = usedByA(s.id);
        t = (areaByName[s.id].title || s.id) + ' (area): uses ' + plural(u.length, 'area') + names(u, aT) + '; used by ' + plural(b.length, 'area') + names(b, aT) + '.';
      } else if (s.kind === 'page' && pageById[s.id]) {
        var pT = function (id) { return pageById[id].title; }, pu = usesP(s.id), pb = usedByP(s.id);
        t = pageById[s.id].title + ' (page, ' + pageById[s.id].status + '): uses ' + plural(pu.length, 'page') + names(pu, pT) + '; used by ' + plural(pb.length, 'page') + names(pb, pT) + '.';
      } else t = s.id + ' (file).';
      if (s && state.blasting) t += ' What breaks? is on.';
      if (s) t += ' Esc clears; arrow keys step to a neighbour.';
      out.textContent = (extra ? extra + ' ' : '') + t;
    }
    // deep links: the selection lives in the address as #focus=<area or page> (replaceState: no history entries)
    function writeFocus(sel) {
      var h = location.hash;
      if (h && !/^#(\/explore)?$|^#focus=/.test(h)) return;
      var v = !sel ? '' : sel.kind === 'file' || (sel.kind === 'area' ? pageById[sel.id] : areaByName[sel.id]) ? sel.kind + ':' + sel.id : sel.id;
      try { history.replaceState(null, '', location.pathname + location.search + (sel ? '#focus=' + encodeURIComponent(v) : '#/explore')); } catch (e) { /* file: urls in some browsers */ }
    }
    // Esc unwinds one mode at a time: the needs picker, then What breaks?, then the selection
    mapEsc = function () {
      if (state.linkFrom) { state.linkFrom = null; vp.classList.remove('linking'); select(null); return true; }
      if (state.sel && state.blasting) { select(state.sel, false); return true; }
      if (state.sel) { select(null); return true; }
      return false;
    };
    function relChips(sel) {
      var kind = sel.kind, u, b;
      if (kind === 'area' && areaByName[sel.id]) { u = usesA(sel.id); b = usedByA(sel.id); }
      else if (kind === 'page' && pageById[sel.id]) { u = usesP(sel.id); b = usedByP(sel.id); }
      else return '';
      function chip(id, dir) {
        var t = kind === 'area' ? (areaByName[id].title || id) : pageById[id].title;
        return '<button class="chip rel ' + dir + '" data-fly="' + esc(kind + ':' + id) + '">' + (dir === 'out' ? '▸ ' : '◂ ') + esc(t) + '</button>';
      }
      // a long list shows its first eight and a "+n more" that opens the rest
      function row(title, list, dir) {
        if (!list.length) return '';
        var more = list.length > 9 ? list.length - 8 : 0;
        return '<div class="zrel' + (more ? ' capped' : '') + '"><span class="meta">' + title + ' ' + list.length + '</span>' + list.map(function (x, i) { return chip(x, dir).replace('<button class="chip', '<button class="chip' + (more && i >= 8 ? ' extra' : '')); }).join('') +
          (more ? '<button class="chip more" data-more>+' + more + ' more</button>' : '') + '</div>';
      }
      return row('Uses', u, 'out') + row('Used by', b, 'in');
    }
    function clampS(s) { return Math.max(fitCam.s * .5, Math.min(4, s)); }
    function zoomAt(f, px, py) { var s = clampS(cam.s * f); f = s / cam.s; cam = { s: s, x: px - (px - cam.x) * f, y: py - (py - cam.y) * f }; redraw(); }
    var motion = !matchMedia('(prefers-reduced-motion: reduce)').matches, anim = 0;
    function fly(to) {
      cancelAnimationFrame(anim);
      if (!motion) { cam = to; redraw(); return; }
      var from = cam, t0 = performance.now();
      (function step(t) {
        var k = Math.min(1, (t - t0) / 380), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        cam = { s: from.s + (to.s - from.s) * e, x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e };
        draw(); if (k < 1) anim = requestAnimationFrame(step);
      })(t0);
    }
    function flyTo(x, y, w, h, maxS) {
      var vw = vp.clientWidth, vh = vp.clientHeight - (panel.hidden ? 0 : panel.offsetHeight), s = clampS(Math.min(maxS || 4, Math.min(vw / w, vh / h) * .85));
      fly({ s: s, x: vw / 2 - (x + w / 2) * s, y: vh / 2 - (y + h / 2) * s });
    }
    // zoomed out, a tap frames the thing and its neighbours above the panel and stays zoomed out, so the trace reads whole
    function frameTrace() {
      if (!trace || d3) return;
      var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      Object.keys(L.boxes).forEach(function (n) {
        var h = MapPlace.traceHop(trace.areas, n), b = L.boxes[n];
        if (h == null || h > 1) return;
        x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
      });
      if (!isFinite(x0)) return;
      // the room the panel leaves: beside it on a wide screen, above it on a phone
      var W0 = vp.clientWidth, side = !panel.hidden && W0 - panel.offsetWidth >= 360;
      var left = side ? panel.offsetLeft + panel.offsetWidth : 0, top = 56;
      var vw = W0 - left - 2 * gutterW(), vh = vp.clientHeight - top - (panel.hidden || side ? 8 : panel.offsetHeight + 16);
      var want = Math.min(vw / (x1 - x0), vh / (y1 - y0)) * .9, sc = Math.max(fitCam.s, Math.min(.41, want));
      var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      if (want < fitCam.s) { var me = L.boxes[state.sel && state.sel.kind === 'area' ? state.sel.id : (L.cards[(state.sel || {}).id] || {}).area]; if (me) {
        // the neighbours do not all fit: keep the selected box itself in view, as near the middle of them as it can be
        var keep = function (c, lo, len, span) { var a = lo + len + 20 / sc - span / 2 / sc, b = lo - 20 / sc + span / 2 / sc; return a > b ? lo + len / 2 : Math.min(Math.max(c, a), b); };
        cx = keep(cx, me.x, me.w, W0 - left - 2 * gutterW()); cy = keep(cy, me.y, me.h, vh);
      } }
      fly({ s: sc, x: left + (W0 - left) / 2 - cx * sc, y: top + vh / 2 - cy * sc });
    }
    function target(sel) {
      if (sel.kind === 'area') { var b = L.boxes[sel.id]; return [b.x, b.y, b.w, b.h, 1.2]; }
      var id = sel.kind === 'page' ? sel.id : (fileByPath[sel.id] || { pages: [] }).pages.filter(function (p) { return L.cards[p]; })[0];
      if (id && L.cards[id]) { var c = L.cards[id]; return [c.x, c.y, CW, CH, 2]; }
      var f = fileByPath[sel.id], bx = f && L.boxes[f.area];
      return bx ? [bx.x, bx.y, bx.w, bx.h, 1.2] : null;
    }

    // selection and the panel
    function select(sel, blasting, go) {
      state.sel = sel; state.blasting = !!blasting;
      vp.querySelectorAll('.sel,.hit,.hit2').forEach(function (e) { e.classList.remove('sel', 'hit', 'hit2'); });
      vp.classList.toggle('blasting', !!(sel && blasting));
      hoverSel = null; applyTrace(); say(); writeFocus(sel);
      if (!sel) { panel.hidden = true; return; }
      var b = blast(sel);
      var el = sel.kind === 'page' ? world.querySelector('.zc[data-page="' + CSS.escape(sel.id) + '"]') : sel.kind === 'area' ? world.querySelector('.zbox[data-area="' + CSS.escape(sel.id) + '"]') : null;
      if (el) el.classList.add('sel');
      if (sel.kind === 'file') world.querySelectorAll('.zc').forEach(function (c) { if (fileByPath[sel.id] && fileByPath[sel.id].pages.indexOf(c.getAttribute('data-page')) >= 0) c.classList.add('sel'); });
      if (blasting) {
        Object.keys(b.pages).forEach(function (id) { var c = world.querySelector('.zc[data-page="' + CSS.escape(id) + '"]'); if (c) c.classList.add(b.pages[id] === 1 ? 'hit' : 'hit2'); });
        b.areas.forEach(function (n) { var x = world.querySelector('.zbox[data-area="' + CSS.escape(n) + '"]'); if (x) x.classList.add('hit'); });
      }
      var p = sel.kind === 'page' && pageById[sel.id], a = sel.kind === 'area' && areaByName[sel.id];
      panel.innerHTML = '<button class="zx-close" data-z="close" aria-label="Close">×</button>' +
        (p ? '<div class="chips" style="margin:0">' + st(p.status) + '</div><b>' + esc(p.title) + '</b><p>' + esc(p.summary) + '</p>'
          : a ? '<b>▦ ' + esc(a.title || a.name) + '</b><p>' + esc(a.purpose || plural(a.files, 'file')) + '</p>'
            : '<b class="mono">' + esc(sel.id) + '</b>') +
        relChips(sel) + '<p class="blast">' + esc(blastText(b)) + '</p><div class="chips">' +
        '<button class="btn' + (blasting ? '' : ' ghost') + '" data-z="blast" aria-pressed="' + !!blasting + '">What breaks?</button>' +
        '<a class="btn ghost" href="' + href(sel.kind, sel.id) + '">Open</a>' +
        (p ? '<button class="btn ghost" data-brief-page="' + esc(p.id) + '">Copy brief</button>' : a ? '<button class="btn ghost" data-brief-area="' + esc(a.name) + '">Copy brief</button>' : '') + '</div>' +
        '<div class="zthread"></div><div class="zsay"><textarea rows="2" data-say placeholder="' + (LIVE ? 'Comment or ask Claude about this' : 'A note for Claude about this') + '"></textarea><div class="chips">' +
        (LIVE ? '<button class="btn" data-z="send">Send to Claude</button><button class="btn ghost" data-z="ask">Ask now</button>' : '<button class="btn" data-z="copyc">Copy for Claude</button>') + '</div></div>';
      panel.hidden = false;
      fillThread();
      if (go === 'trace') frameTrace();
      else if (go) { var t = target(sel); if (t) flyTo(t[0], t[1], t[2], t[3], t[4]); }
    }

    // comments on the selected thing (live: from the inbox, refreshed by the server)
    function targetKey(t) { return t.kind + ':' + t.id; }
    fillThread = function () {
      var box = panel.querySelector('.zthread');
      if (!box || !state.sel) return;
      var mine = state.comments.filter(function (c) { return targetKey(c.target) === targetKey(state.sel); });
      box.innerHTML = mine.map(function (c) {
        return '<div class="zmsg you"><b>You</b> ' + esc(c.text) + '<span class="meta"> · ' + esc(c.status) + '</span></div>' + (c.answers || []).map(function (a) { return '<div class="zmsg claude"><b>Claude</b> ' + esc(a.text) + '</div>'; }).join('');
      }).join('');
    };
    function sayText() { var t = panel.querySelector('[data-say]'); return t ? t.value.trim() : ''; }
    function api(path, body) {
      return fetch(LIVE.api + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {})
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || r.status); return j; }); });
    }
    // plan by touch: long-press in an area to add a planned page; long-press a page, then tap the page it needs first
    function planForm(area) {
      state.sel = null; select(null);
      panel.innerHTML = '<button class="zx-close" data-z="close" aria-label="Close">×</button><b>New planned page' + (area ? ' in ' + esc(area) : '') + '</b>' +
        '<input data-ptitle placeholder="Title" aria-label="Title"><textarea rows="2" data-psum placeholder="One line: what it is for" aria-label="Summary"></textarea>' +
        '<div class="chips"><button class="btn" data-z="plan" data-parea="' + esc(area || '') + '">' + (LIVE ? 'Add the page' : 'Copy for Claude') + '</button></div>';
      panel.hidden = false; panel.querySelector('[data-ptitle]').focus();
    }
    function needsStart(id) {
      state.linkFrom = id; vp.classList.add('linking');
      panel.innerHTML = '<button class="zx-close" data-z="close" aria-label="Close">×</button><b>' + esc(pageById[id].title) + '</b><p>Now tap the page it needs first.</p>';
      panel.hidden = false;
    }
    function needsEnd(to) {
      var from = state.linkFrom; state.linkFrom = null; vp.classList.remove('linking');
      if (!to || to === from) { select(null); return; }
      if (LIVE) api('/needs', { from: from, to: to }).then(function (r) { toast(r.added ? pageById[from].title + ' now needs ' + pageById[to].title : 'Already linked'); }, function (e) { toast('Could not link: ' + e.message); });
      else copy('In the pages, ' + from + ' needs ' + to + ' first: add ' + to + ' to the links: line of ' + from + ', then `' + D.project.tool + ' stamp ' + from + '`, `' + D.project.tool + ' index` and `' + D.project.tool + ' check`.\n');
      select({ kind: 'page', id: from });
    }
    var press = 0, longFired = false;

    // gestures: one pointer pans, two pinch; a tap selects; a double tap zooms in (or back to fit)
    var pts = {}, moved = 0, downAt = null, lastTap = { t: 0, x: 0, y: 0 }, pinch = null;
    function rel(e) { var r = vp.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    vp.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.ztools,.zpanel')) return;
      vp.setPointerCapture(e.pointerId);
      pts[e.pointerId] = rel(e);
      if (Object.keys(pts).length === 1) {
        moved = 0; downAt = { el: e.target, p: rel(e) }; longFired = false; clearTimeout(press);
        press = setTimeout(function () {
          if (moved >= 8 || !downAt || Object.keys(pts).length !== 1) return;
          var t = downAt.el, c = t.closest('.zc'), ar = t.closest('.zbox');
          if (c) { longFired = true; needsStart(c.getAttribute('data-page')); }
          else if (ar) { longFired = true; planForm(ar.getAttribute('data-area')); }
          if (longFired && navigator.vibrate) navigator.vibrate(15);
        }, 550);
      }
      pinch = null; cancelAnimationFrame(anim);
    });
    vp.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId]) { if (e.pointerType === 'mouse' && !e.buttons) hover(e.target); return; }
      var p = rel(e), prev = pts[e.pointerId], ids = Object.keys(pts);
      pts[e.pointerId] = p;
      if (ids.length === 1) {
        if (d3 && !e.shiftKey) { d3.az += (p[0] - prev[0]) * .3; d3.ax = Math.max(0, Math.min(75, d3.ax - (p[1] - prev[1]) * .25)); }
        else cam = { s: cam.s, x: cam.x + p[0] - prev[0], y: cam.y + p[1] - prev[1] };
        moved += Math.abs(p[0] - prev[0]) + Math.abs(p[1] - prev[1]); redraw();
      }
      else if (ids.length === 2) {
        var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (pinch) { cam = { s: cam.s, x: cam.x + m[0] - pinch.m[0], y: cam.y + m[1] - pinch.m[1] }; zoomAt(d / pinch.d, m[0], m[1]); }
        pinch = { d: d, m: m }; moved = 99;
      }
    });
    function up(e) {
      if (!pts[e.pointerId]) return;
      delete pts[e.pointerId];
      clearTimeout(press);
      if (Object.keys(pts).length || !downAt) { pinch = null; return; }
      if (longFired) { downAt = null; return; }
      if (moved < 8 && state.linkFrom) { var lc = downAt.el.closest('.zc'); needsEnd(lc && lc.getAttribute('data-page')); downAt = null; return; }
      if (moved < 8) {
        var now = Date.now(), p = downAt.p;
        if (now - lastTap.t < 320 && Math.abs(p[0] - lastTap.x) + Math.abs(p[1] - lastTap.y) < 30) { lastTap.t = 0; if (cam.s > fitCam.s * 2.5) fly(fitCam); else zoomAt(2.5, p[0], p[1]); return; }
        lastTap = { t: now, x: p[0], y: p[1] };
        var t = downAt.el, f = t.closest('[data-file]'), c = t.closest('[data-page]'), ar = t.closest('[data-area]');
        if (f && lod === 2) select({ kind: 'file', id: f.getAttribute('data-file') }, state.blasting);
        else if (c && lod > 0) select({ kind: 'page', id: c.getAttribute('data-page') }, state.blasting, lod === 1 && cam.s < .8);
        else if (ar && ar.getAttribute('data-area')) select({ kind: 'area', id: ar.getAttribute('data-area') }, state.blasting, lod === 0 ? 'trace' : !!t.closest('.zlabel'));
        else if (c) select({ kind: 'page', id: c.getAttribute('data-page') }, state.blasting, lod === 0 ? 'trace' : true);
        else select(null);
      }
      downAt = null;
    }
    vp.addEventListener('pointerup', up);
    vp.addEventListener('pointerleave', function () { hover(null); });
    vp.addEventListener('pointercancel', up);
    vp.addEventListener('wheel', function (e) {
      if (e.target.closest('.zpanel,.zhits')) return;
      e.preventDefault();
      var p = rel(e), k = e.deltaMode === 1 ? 16 : 1;
      zoomAt(Math.exp(-e.deltaY * k * (e.ctrlKey ? .01 : .0016)), p[0], p[1]);
    }, { passive: false });
    vp.addEventListener('keydown', function (e) {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      var dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key], s0 = state.sel;
      if (dir && s0 && (s0.kind === 'area' ? L.boxes[s0.id] : s0.kind === 'page' && L.cards[s0.id])) {
        e.preventDefault();
        var A = s0.kind === 'area', pos = {};
        if (A) Object.keys(L.boxes).forEach(function (n) { if (areaByName[n]) pos[n] = L.boxes[n]; });
        else Object.keys(L.cards).forEach(function (id) { var c = L.cards[id]; pos[id] = { x: c.x, y: c.y, w: CW, h: CH }; });
        var nx = MapPlace.stepTo(s0.id, dir, pos, A ? usesA : usesP, A ? usedByA : usedByP);
        if (nx) select({ kind: s0.kind, id: nx }, state.blasting, true);
        else say('Nothing ' + { up: 'uses it', down: 'that it uses', left: 'to the left', right: 'to the right' }[dir] + '.');
        return;
      }
      var c = [vp.clientWidth / 2, vp.clientHeight / 2], step = 60;
      var k = { '+': function () { zoomAt(1.4, c[0], c[1]); }, '=': function () { zoomAt(1.4, c[0], c[1]); }, '-': function () { zoomAt(1 / 1.4, c[0], c[1]); }, '0': function () { fly(fitCam); },
        ArrowLeft: function () { cam.x += step; redraw(); }, ArrowRight: function () { cam.x -= step; redraw(); }, ArrowUp: function () { cam.y += step; redraw(); }, ArrowDown: function () { cam.y -= step; redraw(); } }[e.key];
      if (k) { e.preventDefault(); k(); }
    });
    vp.addEventListener('click', function (e) {
      var mo = e.target.closest('[data-more]');
      if (mo) { mo.parentNode.classList.remove('capped'); mo.remove(); return; }
      var fl = e.target.closest('[data-fly]');
      if (fl) { var fv = fl.getAttribute('data-fly'), fi = fv.indexOf(':'); select({ kind: fv.slice(0, fi), id: fv.slice(fi + 1) }, state.blasting, true); return; }
      var b = e.target.closest('[data-z]');
      if (!b) return;
      var z = b.getAttribute('data-z'), c = [vp.clientWidth / 2, vp.clientHeight / 2];
      if (z === 'in') zoomAt(1.6, c[0], c[1]);
      else if (z === 'out') zoomAt(1 / 1.6, c[0], c[1]);
      else if (z === 'fit') { if (d3) { fit3(); redraw(); } else fly(fitCam); }
      else if (z === 'd3') {
        b.setAttribute('aria-pressed', String(!d3));
        if (d3) { d3 = null; vp.classList.remove('d3'); setFloors(false); cam = fitCam; redraw(); return; }
        d3 = { ax: 0, az: 0 }; vp.classList.add('d3'); setFloors(true);
        var to = { ax: 52, az: -28 }, t0 = performance.now();
        (function turn(t) {
          var k = motion ? Math.min(1, (t - t0) / 600) : 1, e = 1 - Math.pow(1 - k, 3);
          d3.ax = to.ax * e; d3.az = to.az * e; cam = fitCam; fit3(); draw();
          if (k < 1) requestAnimationFrame(turn);
        })(t0);
      }
      else if (z === 'full') { if (document.fullscreenElement) document.exitFullscreen(); else vp.requestFullscreen(); }
      else if (z === 'close') { if (state.linkFrom) { state.linkFrom = null; vp.classList.remove('linking'); } select(null); }
      else if (z === 'send' || z === 'ask') {
        var txt = sayText(); if (!txt) return;
        var tgt = { kind: state.sel.kind, id: state.sel.id };
        if (z === 'send') api('/comments', { target: tgt, text: txt }).then(function () { toast('Sent: Claude gets it at its next step'); panel.querySelector('[data-say]').value = ''; }, function (e) { toast('Could not send: ' + e.message); });
        else { b.disabled = true; b.textContent = 'Asking…'; api('/ask', { target: tgt, question: txt }).then(function (r) {
          b.disabled = false; b.textContent = 'Ask now';
          if (r.answer) panel.querySelector('.zthread').insertAdjacentHTML('beforeend', '<div class="zmsg you"><b>You</b> ' + esc(txt) + '</div><div class="zmsg claude"><b>Claude</b> ' + md(r.answer) + '</div>');
          else toast('No model set up for answers here: sent as a comment for the next session');
          panel.querySelector('[data-say]').value = '';
        }, function (e) { b.disabled = false; b.textContent = 'Ask now'; toast('Could not ask: ' + e.message); }); }
      }
      else if (z === 'copyc') { var tx = sayText(); if (tx) copy('Comment from the map on ' + state.sel.kind + ' ' + state.sel.id + ' (' + D.project.name + '): ' + tx + '\n\n' + (state.sel.kind === 'page' ? pageBrief(pageById[state.sel.id]) : state.sel.kind === 'area' ? areaBrief(areaByName[state.sel.id]) : '')); }
      else if (z === 'plan') {
        var ti = panel.querySelector('[data-ptitle]').value.trim(), su = panel.querySelector('[data-psum]').value.trim(), ar0 = b.getAttribute('data-parea');
        if (!ti) return;
        if (LIVE) api('/plan', { area: ar0 || undefined, title: ti, summary: su }).then(function (r) { toast('Planned: ' + r.id); state.sel = { kind: 'page', id: r.id }; state.flyToSel = true; }, function (e) { toast('Could not add: ' + e.message); });
        else copy('Add a planned page to ' + D.project.name + (ar0 ? ' in the ' + ar0 + ' area' : '') + ': "' + ti + '"' + (su ? ': ' + su : '') + '. Write it as a page with status planned, then index and check.\n');
        if (document.activeElement) document.activeElement.blur();
        select(null);
      }
      else if (z === 'blast') select(state.sel, !state.blasting);
      else if (z === 'hit') { var s = JSON.parse(b.getAttribute('data-sel')); find.value = ''; hits.innerHTML = ''; select(s, state.blasting, true); }
    });

    // find on the map
    var find = vp.querySelector('[data-find]'), hits = vp.querySelector('.zhits');
    find.addEventListener('input', function () {
      var t = find.value.trim().toLowerCase(), out = [];
      if (t.length > 1) {
        D.areas.forEach(function (a) { if (a.name.toLowerCase().indexOf(t) >= 0) out.push([{ kind: 'area', id: a.name }, '▦ ' + a.name]); });
        D.pages.forEach(function (p) { if (L.cards[p.id] && (p.id + ' ' + p.title).toLowerCase().indexOf(t) >= 0) out.push([{ kind: 'page', id: p.id }, p.title]); });
        D.files.forEach(function (f) { if (f.path.toLowerCase().indexOf(t) >= 0) out.push([{ kind: 'file', id: f.path }, f.path]); });
      }
      hits.innerHTML = out.slice(0, 8).map(function (o) { return '<button data-z="hit" data-sel="' + esc(JSON.stringify(o[0])) + '"' + (o[0].kind === 'file' ? ' class="mono"' : '') + '>' + esc(o[1]) + '</button>'; }).join('');
    });
    find.addEventListener('keydown', function (e) { if (e.key === 'Enter') { var b = hits.querySelector('button'); if (b) b.click(); } if (e.key === 'Escape') { find.value = ''; hits.innerHTML = ''; } });

    // this change: light up the pages and areas it touched
    var bar = app.querySelector('.zbar');
    function showChanges(on) {
      vp.classList.toggle('changes', on);
      var b = bar && bar.querySelector('[data-z2=chg]'); if (b) b.setAttribute('aria-pressed', String(on));
      world.querySelectorAll('.chg').forEach(function (e) { e.classList.remove('chg'); });
      if (!on) return;
      uniq(C.pages.concat(C.pageFiles)).forEach(function (id) { var c = world.querySelector('.zc[data-page="' + CSS.escape(id) + '"]'); if (c) c.classList.add('chg'); });
      C.files.forEach(function (f) { var x = fileByPath[f.path], a = x && x.area && world.querySelector('.zbox[data-area="' + CSS.escape(x.area) + '"]'); if (a) a.classList.add('chg'); });
    }
    // the time slider: each page as it was then (absent if it did not exist), areas with no files then faded
    var STS = STATUS.concat(['absent']);
    function atTime(i) {
      var smp = H[i], now = i === H.length - 1;
      world.querySelectorAll('.zc').forEach(function (el) {
        var id = el.getAttribute('data-page'), stv = now ? pageById[id].status : smp.pages[id] || 'absent';
        STS.forEach(function (c) { el.classList.remove(c); }); el.classList.add(stv);
      });
      world.querySelectorAll('.zbox').forEach(function (el) { var n = el.getAttribute('data-area'); el.classList.toggle('absent', !now && !!n && smp.areaFiles[n] === 0); });
      var counts = {}; Object.keys(smp.pages).forEach(function (id) { counts[smp.pages[id]] = (counts[smp.pages[id]] || 0) + 1; });
      bar.querySelector('.zwhen').textContent = (now ? 'now' : shortDate(smp.date)) + ' · ' + plural(smp.pagesCount, 'page') + (smp.pagesCount ? ': ' + STATUS.filter(function (k) { return counts[k]; }).map(function (k) { return counts[k] + ' ' + k; }).join(', ') : '');
      vp.classList.toggle('past', !now);
    }
    var playing = 0;
    if (bar) {
      bar.addEventListener('click', function (e) {
        var b = e.target.closest('[data-z2]'); if (!b) return;
        if (b.getAttribute('data-z2') === 'chg') showChanges(!vp.classList.contains('changes'));
        else if (b.getAttribute('data-z2') === 'play') {
          var r = bar.querySelector('[data-hist]');
          if (playing) { clearInterval(playing); playing = 0; b.textContent = '▶'; return; }
          var i = +r.value >= H.length - 1 ? 0 : +r.value; b.textContent = '❚❚';
          r.value = i; atTime(i);
          playing = setInterval(function () { i++; r.value = i; atTime(i); if (i >= H.length - 1) { clearInterval(playing); playing = 0; b.textContent = '▶'; } }, 700);
        }
      });
      var rng = bar.querySelector('[data-hist]');
      if (rng) { rng.addEventListener('input', function () { atTime(+rng.value); }); atTime(+rng.value); }
    }
    if (state.showChanges) { showChanges(true); state.showChanges = false; }
    markLive();

    new ResizeObserver(function () { var f = fit(), wasFit = cam === fitCam; fitCam = f; if (wasFit) cam = f; redraw(); }).observe(vp);
    draw();
    if (state.sel) select(state.sel, state.blasting, state.flyToSel); else say();
    state.flyToSel = false;
  }

  // ---------- views ----------
  function statusDots(byS) {
    return '<div class="dots">' + STATUS.filter(function (s) { return byS[s]; }).map(function (s) { return st(s).replace('>' + s + '<', '>' + byS[s] + ' ' + s + '<'); }).join(' ') + '</div>';
  }
  function areaCard(a) {
    return '<a class="card" href="' + href('area', a.name) + '"><h3>' + esc(a.title || a.name) + '</h3><div class="meta">' + a.folders.map(function (f) { return folderName(f, 'root files'); }).join(', ') + ' · ' + plural(a.files, 'file') + '</div>' +
      '<p>' + (a.purpose ? esc(a.purpose) : '<span class="empty">No purpose written yet.</span>') + '</p>' + (a.pages.length ? statusDots(a.byStatus) : '<div class="dots"><span class="recheck" style="--x:0">no pages yet</span></div>') + '</a>';
  }

  function explore() {
    var h = '';
    var wk = D.week;
    if (wk.pages.length || wk.files.length) {
      var items = wk.pages.map(function (id) { return pageRow(pageById[id], 'page changed'); }).concat(wk.files.slice(0, 12).map(function (f) { return fileRow(f, ago(fileByPath[f].last)); }));
      h += section('This week', null, fold(plural(wk.pages.length, 'page') + ' and ' + plural(wk.files.length, 'file') + ' changed in the last 7 days', items, false));
    }
    h += changeSection();
    var zm = zoomMap();
    if (zm) h += section('Map', null, zm);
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
    var h = '<div class="crumbs"><a href="#/explore">Explore</a> › area</div><div class="reader boot"><h1>' + esc(a.title || a.name) + '</h1><p class="summary">' + (a.purpose ? esc(a.purpose) : 'No purpose written yet.') + '</p>' +
      '<div class="chips">' + a.folders.map(function (f) { return '<span class="chip mono">' + esc(folderName(f, '(root files)')) + '</span>'; }).join('') + '<span class="chip">' + plural(a.files, 'file') + '</span>' + (a.lines ? '<span class="chip">' + a.lines.toLocaleString() + ' lines</span>' : '') + '</div>' +
      '<p><button class="btn ghost" data-brief-area="' + esc(name) + '">Copy area brief</button></p></div>';
    var uses = Object.keys(a.uses);
    if (uses.length || a.usedBy.length) h += section('Connections', null, '<div class="card">' + (uses.length ? '<div class="meta">Uses</div><div class="chips">' + uses.map(function (u) { return areaLink(u) + '<span class="meta">' + plural(a.uses[u], 'import') + '</span>'; }).join(' ') + '</div>' : '') +
      (a.usedBy.length ? '<div class="meta" style="margin-top:10px">Used by</div><div class="chips">' + a.usedBy.map(areaLink).join('') + '</div>' : '') + '</div>');
    h += section('Pages', ps.length, rows(ps.map(function (p) { return pageRow(p); })));
    h += blastSection({ kind: 'area', id: name });
    h += section('Files', files.length, Object.keys(groups).sort().map(function (d) {
      return fold('<span class="mono">' + esc(d) + '/</span> <span class="meta">' + groups[d].length + '</span>', groups[d].map(function (f) { return fileRow(f.path, f.unused ? 'nothing imports it' : ''); }), Object.keys(groups).length < 4);
    }).join(''));
    return h;
  }

  function factsBlock(p) {
    if (!p.facts.length) return '';
    return section('Facts', p.facts.length, '<div class="rows"><ul class="facts">' + p.facts.map(function (f) {
      return '<li class="' + (f.ok === true ? 'ok' : f.ok === false ? 'bad' : 'na') + '"><span class="mark"></span><span>' + esc(f.line) + '</span></li>';
    }).join('') + '</ul></div>', p.status === 'planned' ? 'Not checked yet: the page is planned.' : 'Each line is checked against the code on every run.');
  }

  function pageView(id) {
    var p = pageById[id];
    if (!p) return notFound();
    var h = '<div class="crumbs"><a href="#/investigate">Investigate</a> › ' + (p.areas.length ? p.areas.map(function (a) { return '<a href="' + href('area', a) + '">' + esc(a) + '</a>'; }).join(', ') + ' › ' : '') + esc(p.id) + '</div>';
    h += '<article class="reader boot"><div class="chips">' + st(p.status) + (p.type ? '<span class="chip">' + esc(p.type) + '</span>' : '') + (p.recheck ? '<span class="recheck">being re-checked</span>' : '') +
      (p.supersededBy ? '<a class="chip" href="' + href('page', p.supersededBy) + '">replaced by ' + esc((pageById[p.supersededBy] || {}).title || p.supersededBy) + '</a>' : '') + '</div>' +
      '<h1>' + esc(p.title) + '</h1><p class="summary">' + esc(p.summary) + '</p>' +
      '<div class="two"><div class="body">' + (md(p.body) || '<p class="empty">No body.</p>') + '</div><aside>';
    var decisions = p.decisions.map(function (d) { return pageById[d]; }).filter(Boolean);
    if (decisions.length) {
      h += section('The decisions behind it', decisions.length, decisions.map(function (d) {
        var q = /^\s*>\s*(.+)$/m.exec(d.body);
        return '<blockquote class="quote">' + (q ? inline(q[1]) : esc(d.summary)) + '<a class="who" href="' + href('page', d.id) + '">' + esc(d.title) + '</a></blockquote>';
      }).join('<div style="height:8px"></div>'));
    }
    h += factsBlock(p);
    if (p.code.length) h += section('Files', p.code.length, rows(p.code.map(function (c) {
      var parts = c.split('#'), f = parts[0].replace(/\/$/, '');
      return fileRow(f, parts[1] ? '#' + esc(parts[1]) : (fileByPath[f] ? '' : 'folder'));
    })));
    h += blastSection({ kind: 'page', id: p.id });
    if (p.uses.length) h += section('Uses', p.uses.length, '<div class="chips">' + p.uses.map(function (x) { return pageLink(x); }).join('') + '</div>', 'Pages whose code this page\'s code imports.');
    if (p.usedBy.length) h += section('Used by', p.usedBy.length, '<div class="chips">' + p.usedBy.map(function (x) { return pageLink(x); }).join('') + '</div>');
    var linked = [].concat(p.links, p.refs, p.replaces, p.about).filter(function (v, i, a) { return a.indexOf(v) === i && v !== p.id && p.decisions.indexOf(v) < 0; });
    if (linked.length) h += section('Links', linked.length, '<div class="chips">' + linked.map(function (x) { return pageLink(x); }).join('') + '</div>');
    var back = D.pages.filter(function (q) { return q.id !== p.id && [].concat(q.links, q.refs, q.about, q.replaces).indexOf(p.id) >= 0; });
    if (back.length) h += section('Linked from', back.length, '<div class="chips">' + back.map(function (q) { return pageLink(q.id); }).join('') + '</div>');
    h += '<p style="margin-top:18px"><button class="btn" data-brief-page="' + esc(p.id) + '">Copy brief</button></p><p class="meta mono">' + esc(p.file) + (p.changed ? ' · edited ' + ago(p.changed) : '') + '</p></aside></div></article>';
    return h;
  }

  function fileView(path) {
    var f = fileByPath[path];
    if (!f) {
      var under = D.files.filter(function (x) { return x.path.indexOf(path + '/') === 0; });
      if (!under.length) return notFound();
      return '<div class="crumbs"><a href="#/explore">Explore</a> › folder</div><div class="reader"><h1 class="mono">' + esc(path) + '/</h1></div>' + section('Files', under.length, rows(under.map(function (x) { return fileRow(x.path); })));
    }
    var h = '<div class="crumbs"><a href="#/explore">Explore</a> › ' + (f.area ? '<a href="' + href('area', f.area) + '">' + esc(f.area) + '</a> › ' : '') + 'file</div>' +
      '<div class="reader boot"><h1 class="mono" style="font-size:1.2rem">' + esc(f.path) + '</h1><div class="chips">' + (f.lines ? '<span class="chip">' + f.lines + ' lines</span>' : '') +
      (f.churn ? '<span class="chip">' + plural(f.churn, 'change') + ' in 90 days</span>' : '') + (f.last ? '<span class="chip">last changed ' + ago(f.last) + '</span>' : '') + '</div></div>';
    h += section('Described by', f.pages.length, f.pages.length ? rows(f.pages.map(function (id) { return pageRow(pageById[id]); })) : '<p class="notice">No page describes this file yet.</p>');
    if (f.imports.length) h += section('Uses', f.imports.length, rows(f.imports.map(function (x) { return fileRow(x.replace(/\/$/, '')); })));
    h += section('Used by', f.importedBy.length, f.importedBy.length ? rows(f.importedBy.map(function (x) { return fileRow(x); })) : '<p class="notice">Nothing in the project imports this file' + (f.unused ? '.' : ' (it looks like an entry point).') + '</p>');
    h += blastSection({ kind: 'file', id: f.path });
    return h;
  }

  function investigate() {
    var f = state.statusFilter;
    var ps = D.pages.filter(function (p) { return p.type !== 'area' && (!f || p.status === f); }).sort(byStatus);
    var counts = {}; D.pages.forEach(function (p) { if (p.type !== 'area') counts[p.status] = (counts[p.status] || 0) + 1; });
    var h = '<h2 class="sec">Investigate</h2><p class="lede">Pick a feature to see its facts, its files, what it uses, what uses it, and the decisions behind it. Or search for a file above.</p>';
    h += '<div class="filters">' + '<button data-filter="" aria-pressed="' + (!f) + '">all</button>' + STATUS.filter(function (s) { return counts[s]; }).map(function (s) {
      return '<button data-filter="' + s + '" aria-pressed="' + (f === s) + '">' + st(s).replace('>' + s + '<', '>' + s + ' ' + counts[s] + '<') + '</button>';
    }).join('') + '</div>';
    var byArea = {};
    ps.forEach(function (p) { var k = p.areas[0] || '(across the project)'; (byArea[k] = byArea[k] || []).push(p); });
    h += Object.keys(byArea).sort().map(function (k) { return fold(esc(k) + ' <span class="meta">' + byArea[k].length + '</span>', byArea[k].map(function (p) { return pageRow(p); }), true); }).join('');
    if (!ps.length) h += '<p class="empty">No pages yet. Run survey to draft them.</p>';
    return h;
  }

  function planView() {
    var h = '<h2 class="sec">Plan</h2><p class="lede">What is planned, what each needs first and what it would touch. Copy a brief to hand one to an agent or a person.</p>';
    if (!D.plan.length) h += '<p class="notice">Nothing is planned. A planned page is written before its code: status planned.</p>';
    var idle = D.plan.filter(function (x) { return x.idleDays != null && x.idleDays >= 21; });
    h += '<div class="grid">' + D.plan.map(function (x) {
      var p = pageById[x.id];
      return '<div class="card faint-not"><div class="chips" style="margin-top:0">' + st('planned') + (x.idleDays != null && x.idleDays >= 21 ? '<span class="chip">untouched ' + Math.round(x.idleDays / 7) + ' weeks</span>' : '') + '</div>' +
        '<h3 style="margin-top:6px"><a href="' + href('page', p.id) + '">' + esc(p.title) + '</a></h3><p>' + esc(p.summary) + '</p>' +
        (x.needs.length ? '<div class="meta" style="margin-top:10px">Needs first</div><div class="chips">' + x.needs.map(function (id) { return pageLink(id); }).join('') + '</div>' : '') +
        (x.touches.length ? '<div class="meta" style="margin-top:10px">Would touch</div><div class="chips">' + x.touches.map(fileLink).join('') + '</div>' : '') +
        '<p style="margin-top:12px"><button class="btn ghost" data-brief-page="' + esc(p.id) + '">Copy brief</button></p></div>';
    }).join('') + '</div>';
    if (idle.length) h += '<p class="meta" style="margin-top:10px">' + plural(idle.length, 'plan') + ' untouched for three weeks or more.</p>';
    h += section('Brief an area', D.areas.length, '<div class="chips">' + D.areas.map(function (a) { return '<button class="chip" data-brief-area="' + esc(a.name) + '">▦ ' + esc(a.name) + '</button>'; }).join('') + '</div>');
    return h;
  }

  function pruneView() {
    var P = D.prune, h = '<h2 class="sec">Prune</h2><p class="lede">Candidates to delete, merge or improve. Each list is a lead, not a verdict: check before cutting.</p>';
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
    D.areas.forEach(function (a) { if ((a.name + ' ' + a.purpose).toLowerCase().indexOf(t) >= 0) out.push('<a class="row" href="' + href('area', a.name) + '"><span>▦</span><span class="grow"><b>' + esc(a.name) + '</b><span class="sub">area · ' + esc(a.purpose || plural(a.files, 'file')) + '</span></span></a>'); });
    var ps = D.pages.filter(function (p) { return (p.id + ' ' + p.title + ' ' + p.summary).toLowerCase().indexOf(t) >= 0; });
    var deep = D.pages.filter(function (p) { return ps.indexOf(p) < 0 && p.body.toLowerCase().indexOf(t) >= 0; });
    ps.concat(deep).slice(0, 25).forEach(function (p) { out.push(pageRow(p)); });
    D.files.filter(function (f) { return f.path.toLowerCase().indexOf(t) >= 0; }).slice(0, 25).forEach(function (f) { out.push(fileRow(f.path)); });
    return '<h2 class="sec">Search <span class="n">' + out.length + (out.length >= 50 ? '+' : '') + '</span></h2>' + rows(out);
  }

  function notFound() { return '<p class="notice">Not on this map. <a href="#/explore">Back to Explore</a></p>'; }

  // ---------- shell ----------
  function lensOf(route) { return /^focus=/.test(route[0]) ? 'explore' : { area: 'explore', file: 'explore', page: 'investigate' }[route[0]] || route[0] || 'explore'; }
  function header(lens) {
    var H = D.health, s = H.byStatus;
    var pct = H.progress.of ? Math.round(100 * H.progress.done / H.progress.of) : 0;
    var skins = Object.keys(D.skins).map(function (k) { return '<label><input type="radio" name="skin" value="' + k + '"' + (root.getAttribute('data-skin') === k ? ' checked' : '') + '> ' + esc(D.skins[k]) + '</label>'; }).join('');
    return '<header class="top"><div class="brand"><span class="kicker">' + (LIVE ? '<span class="livedot"></span>live map' : 'map') + '</span><h1>' + esc(D.project.name) + '</h1></div>' + (D.project.about ? '<p class="about">' + esc(D.project.about) + '</p>' : '') +
      (H.progress.of ? '<div class="progress"><span>' + H.progress.done + ' of ' + H.progress.of + ' built or live</span><span class="bar" role="img" aria-label="' + pct + '% built"><i style="width:' + pct + '%"></i></span><span class="counts">' +
        STATUS.filter(function (k) { return s[k]; }).map(function (k) { return st(k).replace('>' + k + '<', '>' + s[k] + ' ' + k + '<'); }).join('') + '</span></div>' : '') + '</header>' +
      '<nav class="lenses" aria-label="Lenses"><div class="lensrow"><div class="tabs" role="tablist">' + LENSES.map(function (l) {
        return '<button role="tab" data-lens="' + l[0] + '" aria-current="' + (lens === l[0] ? 'page' : 'false') + '">' + l[1] + '</button>';
      }).join('') + '</div><div style="position:relative"><button class="iconbtn" data-menu aria-label="Look and effects" aria-expanded="' + state.menu + '">Aa</button>' +
      (state.menu ? '<div class="menu"><h4>Skin</h4>' + skins + '<h4 style="margin-top:10px">Effects</h4><label><input type="checkbox" data-effects' + (root.getAttribute('data-effects') === 'on' ? ' checked' : '') + '> CRT and motion (off when your system asks for less motion)</label></div>' : '') +
      '</div></div><div class="search"><input type="search" placeholder="Search pages, areas, files" aria-label="Search" value="' + esc(state.query) + '"></div></nav>';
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
    app.innerHTML = '<div class="wrap">' + header(lens) + '<main>' + body + '</main><footer class="foot">Made by specdoctor from ' + esc(D.project.pagesRoot) + ' and the code' +
      (D.project.commit ? ' at ' + esc(D.project.commit) : '') + ', ' + esc(D.project.generated.slice(0, 10)) + '. Imports read by ' + esc(D.project.parser) + '. Regenerate: <span class="mono">' + esc(D.project.tool) + ' map</span></footer></div>';
    initZoom();
    if (hadFocus) { var inp = app.querySelector('input[type=search]'); inp.focus(); if (caret != null) inp.setSelectionRange(caret, caret); }
    document.title = D.project.name + ': ' + (view === 'page' && pageById[arg] ? pageById[arg].title : view === 'area' ? arg : lens);
  }

  app.addEventListener('click', function (e) {
    var t = e.target.closest('[data-lens],[data-menu],[data-brief-page],[data-brief-area],[data-filter],[data-showmap],[data-showchg],a[href^="#/"]');
    if (!t) { if (state.menu && !e.target.closest('.menu')) { state.menu = false; render(); } return; }
    if (t.hasAttribute('data-lens')) { state.query = ''; location.hash = '#/' + t.getAttribute('data-lens'); }
    else if (t.hasAttribute('data-menu')) { state.menu = !state.menu; render(); }
    else if (t.hasAttribute('data-brief-page')) copy(pageBrief(pageById[t.getAttribute('data-brief-page')]));
    else if (t.hasAttribute('data-brief-area')) copy(areaBrief(areaByName[t.getAttribute('data-brief-area')]));
    else if (t.hasAttribute('data-showmap')) { var v = t.getAttribute('data-showmap'), i = v.indexOf(':'); state.sel = { kind: v.slice(0, i), id: v.slice(i + 1) }; state.blasting = true; state.flyToSel = true; location.hash = '#/explore'; }
    else if (t.hasAttribute('data-showchg')) { state.showChanges = true; render(); var z = app.querySelector('.zoom'); if (z) z.scrollIntoView({ block: 'center' }); }
    else if (t.hasAttribute('data-filter')) { state.statusFilter = t.getAttribute('data-filter') || null; render(); }
    else if (t.tagName === 'A' && state.query) { state.query = ''; }
  });
  app.addEventListener('change', function (e) {
    if (e.target.name === 'skin') { root.setAttribute('data-skin', e.target.value); pref('skin', e.target.value); }
    if (e.target.hasAttribute('data-effects')) { var v = e.target.checked ? 'on' : 'off'; root.setAttribute('data-effects', v); pref('effects', v); }
  });
  app.addEventListener('input', function (e) { if (e.target.type === 'search') { state.query = e.target.value; render(); } });
  document.addEventListener('keydown', function (e) {
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); var i = app.querySelector('input[type=search]'); if (i) i.focus(); }
    if (e.key === 'Escape') {
      if (e.target.matches && e.target.matches('[data-find]')) return;
      if (!state.menu && !state.query && mapEsc && app.querySelector('.zoom') && mapEsc()) return;
      state.menu = false; if (state.query) state.query = ''; render();
    }
  });
  window.addEventListener('hashchange', function () { var f = parseFocus(location.hash); if (f) { state.sel = f; state.flyToSel = true; } render(); if (!f) window.scrollTo(0, 0); });
  // ---------- live (specdoc serve): the map reloads itself, the agent's trail shows where it works, comments flow both ways ----------
  var fillThread = function () {};
  function setData(nd) {
    // /api/data is the plain model: what the page added at render time (skins and the like) carries over
    Object.keys(D).forEach(function (k) { if (!(k in nd)) nd[k] = D[k]; });
    nd.live = LIVE; D = nd;
    pageById = {}; D.pages.forEach(function (p) { pageById[p.id] = p; });
    fileByPath = {}; D.files.forEach(function (f) { fileByPath[f.path] = f; });
    areaByName = {}; D.areas.forEach(function (a) { areaByName[a.name] = a; });
    H = D.history && D.history.samples && D.history.samples.length > 1 ? D.history.samples : null;
    C = D.changes && D.changes.files && D.changes.files.length ? D.changes : null;
  }
  var KIND = { read: 'read', edit: 'edited', create: 'created', owed: 'left owed', stamp: 'stamped', comment: 'got your comment on', start: 'session started', stop: 'session ended' };
  function pagesOfEvent(e) { var ps = (e.pages || []).slice(); if (e.file && fileByPath[e.file]) fileByPath[e.file].pages.forEach(function (id) { if (ps.indexOf(id) < 0) ps.push(id); }); return ps; }
  function markLive() {
    var z = app.querySelector('.zoom'); if (!z) return;
    z.querySelectorAll('[data-comments]').forEach(function (el) { el.removeAttribute('data-comments'); });
    var n = {};
    state.comments.filter(function (c) { return c.status !== 'closed'; }).forEach(function (c) { var k = c.target.kind + ':' + c.target.id; n[k] = (n[k] || 0) + 1; });
    Object.keys(n).forEach(function (k) {
      var i = k.indexOf(':'), kind = k.slice(0, i), id = k.slice(i + 1);
      var el = kind === 'page' ? z.querySelector('.zc[data-page="' + CSS.escape(id) + '"]') : kind === 'area' ? z.querySelector('.zbox[data-area="' + CSS.escape(id) + '"]') : null;
      if (el) el.setAttribute('data-comments', n[k]);
    });
    z.querySelectorAll('.here').forEach(function (el) { el.classList.remove('here'); });
    var last = state.trail[0];
    if (last) pagesOfEvent(last).forEach(function (id) { var c = z.querySelector('.zc[data-page="' + CSS.escape(id) + '"]'); if (c) c.classList.add('here'); });
    var strip = app.querySelector('.ztrail');
    if (strip) strip.innerHTML = state.trail.length ? state.trail.slice(0, 6).map(function (e) {
      var ps = pagesOfEvent(e);
      return '<div><span class="meta">' + esc((e.t || '').slice(11, 16)) + '</span> ' + esc(KIND[e.kind] || e.kind) + (e.file ? ' <span class="mono">' + esc(e.file) + '</span>' : '') + (ps.length ? ' → ' + ps.slice(0, 3).map(function (id) { return pageLink(id); }).join('') + (ps.length > 3 ? ' +' + (ps.length - 3) : '') : '') + '</div>';
    }).join('') : '<div class="meta">Waiting for the agent: its reads and edits show here and on the map (hooks on: <span class="mono">' + esc(D.project.tool) + ' init --hooks</span>).</div>';
  }
  function pulse(e) {
    var z = app.querySelector('.zoom'); if (!z) return;
    pagesOfEvent(e).forEach(function (id) {
      var c = z.querySelector('.zc[data-page="' + CSS.escape(id) + '"]'); if (!c) return;
      c.classList.remove('pulse-read', 'pulse-edit', 'pulse-stamp'); void c.offsetWidth;
      c.classList.add(e.kind === 'read' ? 'pulse-read' : e.kind === 'stamp' ? 'pulse-stamp' : 'pulse-edit');
    });
  }
  if (LIVE && window.EventSource) {
    var es = new EventSource(LIVE.events);
    es.onopen = function () { root.setAttribute('data-live', 'on'); };
    es.onerror = function () { root.setAttribute('data-live', 'off'); };
    es.addEventListener('reload', function () {
      fetch(LIVE.api + '/data').then(function (r) { return r.json(); }).then(function (nd) {
        var y = window.scrollY, ae = document.activeElement, f = ae && ae.offsetParent && ae.value && ae.matches('[data-say],[data-ptitle],[data-psum],[data-find],input[type=search]');
        if (f) { state.pendingReload = nd; return; } // do not wipe what is being typed; apply on the next quiet moment
        setData(nd); render(); window.scrollTo(0, y);
      });
    });
    es.addEventListener('trail', function (m) { var e = JSON.parse(m.data); state.trail.unshift(e); state.trail.length = Math.min(state.trail.length, 30); markLive(); pulse(e); });
    es.addEventListener('comments', function (m) { state.comments = JSON.parse(m.data); markLive(); fillThread(); });
    document.addEventListener('focusout', function () { setTimeout(function () { if (state.pendingReload && !document.activeElement.matches('input,textarea')) { var y = window.scrollY; setData(state.pendingReload); state.pendingReload = null; render(); window.scrollTo(0, y); } }, 50); });
    fetch(LIVE.api + '/trail?limit=30').then(function (r) { return r.json(); }).then(function (list) { state.trail = (list.events || list || []).slice().reverse(); markLive(); }).catch(function () {});
  }
  var focus0 = parseFocus(location.hash);
  if (focus0) { state.sel = focus0; state.flyToSel = true; }
  render();
  if (focus0) { var z0 = app.querySelector('.zoom'); if (z0) z0.scrollIntoView({ block: 'center' }); }
})();

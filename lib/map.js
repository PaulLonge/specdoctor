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
  var state = { query: '', menu: false, statusFilter: null, sel: null, blasting: false, flyToSel: false };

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
      (a.purpose || 'Purpose not written yet.'), '', 'Folders: ' + a.folders.map(function (f) { return f ? f + '/' : '(root files)'; }).join(', ') + ' (' + a.files + ' files).'];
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
  var CW = 240, CH = 230, GAP = 16, PAD = 24, HEAD = 64;
  var Z = null; // { world, boxes: {name: {x,y,w,h}}, cards: {id: {x,y}}, W, H }
  function layout() {
    var areas = D.areas.slice(), level = {};
    function depth(n, stack) {
      if (level[n] != null) return level[n];
      if (stack[n]) return 0;
      stack[n] = true;
      var uses = Object.keys(areaByName[n].uses).filter(function (u) { return areaByName[u]; });
      var d = uses.length ? 1 + Math.max.apply(null, uses.map(function (u) { return depth(u, stack); })) : 0;
      stack[n] = false;
      return (level[n] = d);
    }
    areas.forEach(function (a) { depth(a.name, {}); });
    var placed = {}, members = {};
    areas.forEach(function (a) {
      members[a.name] = a.pages.map(function (id) { return pageById[id]; }).filter(function (p) { return p && p.type !== 'area' && !placed[p.id] && (placed[p.id] = true); }).sort(byStatus);
    });
    var loose = D.pages.filter(function (p) { return !placed[p.id] && p.type !== 'area'; }).sort(byStatus);
    var groups = areas.map(function (a) { return { name: a.name, area: a, pages: members[a.name], level: level[a.name] }; });
    var max = Math.max.apply(null, [0].concat(groups.map(function (g) { return g.level; })));
    if (loose.length) groups.push({ name: '', area: null, pages: loose, level: -1 });
    groups.forEach(function (g) {
      var n = g.pages.length, cols = n ? Math.max(1, Math.ceil(Math.sqrt(n * 1.4))) : 0, rws = n ? Math.ceil(n / cols) : 0;
      g.cols = cols; g.w = Math.max(300, cols * CW + (cols - 1) * GAP + 2 * PAD); g.h = HEAD + (n ? rws * CH + (rws - 1) * GAP + PAD : 70);
    });
    // rows in dependency order (an area comes before the areas it uses), packed to a wide shape; a new row starts at a new
    // layer when the row is already well filled, so shallow projects keep clean layers and deep ones still fit a screen
    var GX = 120, GY = 140;
    var order = groups.slice().sort(function (a, b) { return (b.level - a.level) || (b.pages.length - a.pages.length) || a.name.localeCompare(b.name); });
    var areaSum = order.reduce(function (s, g) { return s + (g.w + GX) * (g.h + GY); }, 0);
    var Tw = Math.max.apply(null, [Math.sqrt(areaSum * 1.6)].concat(order.map(function (g) { return g.w; })));
    var rowsOf = [[]], rw = 0;
    order.forEach(function (g, i) {
      var row = rowsOf[rowsOf.length - 1], prev = order[i - 1];
      var newLayer = prev && prev.level !== g.level && rw >= Tw * .6;
      if (row.length && (rw + g.w > Tw || newLayer || (g.level < 0 && prev.level >= 0))) { rowsOf.push([]); rw = 0; }
      rowsOf[rowsOf.length - 1].push(g); rw += g.w + GX;
    });
    var widths = rowsOf.map(function (r) { return r.reduce(function (s, g) { return s + g.w; }, 0) + (r.length - 1) * GX; });
    var W = Math.max.apply(null, widths), y = 0, boxes = {}, cards = {};
    rowsOf.forEach(function (r, i) {
      var x = (W - widths[i]) / 2, h = Math.max.apply(null, r.map(function (g) { return g.h; }));
      r.forEach(function (g) {
        g.x = x; g.y = y; boxes[g.name] = g;
        g.pages.forEach(function (p, k) { cards[p.id] = { x: x + PAD + (k % g.cols) * (CW + GAP), y: y + HEAD + Math.floor(k / g.cols) * (CH + GAP), area: g.name }; });
        x += g.w + GX;
      });
      y += h + GY;
    });
    return { boxes: boxes, cards: cards, W: W, H: y - GY, groups: groups };
  }
  function zoomMap() {
    if (!D.pages.length && !D.areas.length) return '';
    var L = layout();
    var html = L.groups.map(function (g) {
      var a = g.area;
      return '<div class="zbox' + (g.name ? '' : ' loose') + '" data-area="' + esc(g.name) + '" style="left:' + g.x + 'px;top:' + g.y + 'px;width:' + g.w + 'px;height:' + g.h + 'px">' +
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
      '<div class="zworld" style="width:' + L.W + 'px;height:' + L.H + 'px">' + html + '</div><svg class="zedges" aria-hidden="true"></svg><div class="zlabels"></div>' +
      '<div class="ztools"><div class="zfind"><input type="text" data-find placeholder="Find on the map" aria-label="Find on the map" autocomplete="off"><div class="zhits"></div></div>' +
      '<button class="iconbtn" data-z="in" aria-label="Zoom in">+</button><button class="iconbtn" data-z="out" aria-label="Zoom out">−</button><button class="iconbtn" data-z="fit" aria-label="Fit">⤢</button>' +
      (document.fullscreenEnabled ? '<button class="iconbtn" data-z="full" aria-label="Full screen">⛶</button>' : '') + '</div><div class="zpanel" hidden></div></div>' +
      '<p class="legend">Pinch or scroll to zoom: areas, then their pages, then each page\'s files and facts. Drag to move. Tap a page or an area to see what breaks if it changes.</p>';
  }

  var cam = null, fitCam = null;
  function initZoom() {
    var vp = app.querySelector('.zoom');
    if (!vp || !Z) return;
    var world = vp.querySelector('.zworld'), edges = vp.querySelector('.zedges'), labels = vp.querySelector('.zlabels'), panel = vp.querySelector('.zpanel');
    var L = Z.L, raf = 0, lod = -1;
    function fit() {
      var w = vp.clientWidth, h = vp.clientHeight, s = Math.min(w / L.W, h / L.H) * .92;
      return { s: s, x: (w - L.W * s) / 2, y: (h - L.H * s) / 2 };
    }
    fitCam = fit();
    if (!cam) cam = fitCam;
    var labelEls = Object.keys(L.boxes).map(function (n) {
      var el = document.createElement('button'); el.className = 'zlabel'; el.setAttribute('data-area', n);
      var a = areaByName[n]; el.innerHTML = a ? '<b>' + esc(a.title || a.name) + '</b> <span>' + plural(L.boxes[n].pages.length, 'page') + ' · ' + plural(a.files, 'file') + '</span>' : '<b>Across the project</b> <span>' + plural(L.boxes[n].pages.length, 'page') + '</span>';
      labels.appendChild(el); return { el: el, b: L.boxes[n] };
    });
    var breaks = {};
    D.boundaries.forEach(function (b) { (b.edges || []).forEach(function (e) { breaks[e[0] + '>' + e[1]] = true; }); });
    var links = [];
    D.areas.forEach(function (a) { Object.keys(a.uses).forEach(function (u) { if (L.boxes[u] && L.boxes[a.name]) links.push({ s: L.boxes[a.name], t: L.boxes[u], br: breaks[a.name + '>' + u], title: a.name + ' uses ' + u + ' (' + plural(a.uses[u], 'import') + ')' }); }); });
    function draw() {
      raf = 0;
      world.style.transform = 'translate(' + cam.x + 'px,' + cam.y + 'px) scale(' + cam.s + ')';
      var l = cam.s < .42 ? 0 : cam.s < 1 ? 1 : 2;
      if (l !== lod) { lod = l; vp.setAttribute('data-lod', l); }
      function P(x, y) { return [cam.x + x * cam.s, cam.y + y * cam.s]; }
      edges.innerHTML = '<defs><marker id="zarr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z"/></marker></defs>' + links.map(function (k) {
        var down = k.t.y > k.s.y + 1, same = Math.abs(k.t.y - k.s.y) < 1;
        var a = same ? P(k.s.x + (k.t.x > k.s.x ? k.s.w : 0), k.s.y + 30) : P(k.s.x + k.s.w / 2, down ? k.s.y + k.s.h : k.s.y);
        var b = same ? P(k.t.x + (k.t.x > k.s.x ? 0 : k.t.w), k.t.y + 30) : P(k.t.x + k.t.w / 2, down ? k.t.y : k.t.y + k.t.h);
        var my = (a[1] + b[1]) / 2;
        var d = same ? 'M' + a + ' C' + a[0] + ',' + (a[1] - 60 * cam.s) + ' ' + b[0] + ',' + (b[1] - 60 * cam.s) + ' ' + b : 'M' + a + ' C' + a[0] + ',' + my + ' ' + b[0] + ',' + my + ' ' + b;
        var on = focusArea && (k.s.name === focusArea || k.t.name === focusArea);
        return '<path class="' + (k.br ? 'break' : '') + (on ? ' on' : '') + '" d="' + d + '" marker-end="url(#zarr)"><title>' + esc(k.title) + '</title></path>';
      }).join('');
      labelEls.forEach(function (o) {
        var p = P(o.b.x, o.b.y), w = o.b.w * cam.s;
        o.el.hidden = l > 0 || w < 30;
        if (!o.el.hidden) { o.el.style.transform = 'translate(' + Math.round(p[0] + 6) + 'px,' + Math.round(p[1] + 3) + 'px)'; o.el.style.maxWidth = (w - 12) + 'px'; }
      });
    }
    function redraw() { if (!raf) raf = requestAnimationFrame(draw); }
    var focusArea = null;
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
      focusArea = !sel ? null : sel.kind === 'area' ? sel.id : sel.kind === 'page' ? (L.cards[sel.id] || {}).area : (fileByPath[sel.id] || {}).area;
      vp.classList.toggle('focus', !!focusArea); redraw();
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
        '<p class="blast">' + esc(blastText(b)) + '</p><div class="chips">' +
        '<button class="btn' + (blasting ? '' : ' ghost') + '" data-z="blast" aria-pressed="' + !!blasting + '">What breaks?</button>' +
        '<a class="btn ghost" href="' + href(sel.kind, sel.id) + '">Open</a>' +
        (p ? '<button class="btn ghost" data-brief-page="' + esc(p.id) + '">Copy brief</button>' : a ? '<button class="btn ghost" data-brief-area="' + esc(a.name) + '">Copy brief</button>' : '') + '</div>';
      panel.hidden = false;
      if (go) { var t = target(sel); if (t) flyTo(t[0], t[1], t[2], t[3], t[4]); }
    }

    // gestures: one pointer pans, two pinch; a tap selects; a double tap zooms in (or back to fit)
    var pts = {}, moved = 0, downAt = null, lastTap = { t: 0, x: 0, y: 0 }, pinch = null;
    function rel(e) { var r = vp.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    vp.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.ztools,.zpanel')) return;
      vp.setPointerCapture(e.pointerId);
      pts[e.pointerId] = rel(e);
      if (Object.keys(pts).length === 1) { moved = 0; downAt = { el: e.target, p: rel(e) }; }
      pinch = null; cancelAnimationFrame(anim);
    });
    vp.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId]) return;
      var p = rel(e), prev = pts[e.pointerId], ids = Object.keys(pts);
      pts[e.pointerId] = p;
      if (ids.length === 1) { cam = { s: cam.s, x: cam.x + p[0] - prev[0], y: cam.y + p[1] - prev[1] }; moved += Math.abs(p[0] - prev[0]) + Math.abs(p[1] - prev[1]); redraw(); }
      else if (ids.length === 2) {
        var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (pinch) { cam = { s: cam.s, x: cam.x + m[0] - pinch.m[0], y: cam.y + m[1] - pinch.m[1] }; zoomAt(d / pinch.d, m[0], m[1]); }
        pinch = { d: d, m: m }; moved = 99;
      }
    });
    function up(e) {
      if (!pts[e.pointerId]) return;
      delete pts[e.pointerId];
      if (Object.keys(pts).length || !downAt) { pinch = null; return; }
      if (moved < 8) {
        var now = Date.now(), p = downAt.p;
        if (now - lastTap.t < 320 && Math.abs(p[0] - lastTap.x) + Math.abs(p[1] - lastTap.y) < 30) { lastTap.t = 0; if (cam.s > fitCam.s * 2.5) fly(fitCam); else zoomAt(2.5, p[0], p[1]); return; }
        lastTap = { t: now, x: p[0], y: p[1] };
        var t = downAt.el, f = t.closest('[data-file]'), c = t.closest('[data-page]'), ar = t.closest('[data-area]');
        if (f && lod === 2) select({ kind: 'file', id: f.getAttribute('data-file') }, state.blasting);
        else if (c && lod > 0) select({ kind: 'page', id: c.getAttribute('data-page') }, state.blasting, lod === 1 && cam.s < .8);
        else if (ar && ar.getAttribute('data-area')) select({ kind: 'area', id: ar.getAttribute('data-area') }, state.blasting, lod === 0 || t.closest('.zlabel'));
        else if (c) select({ kind: 'page', id: c.getAttribute('data-page') }, state.blasting, true);
        else select(null);
      }
      downAt = null;
    }
    vp.addEventListener('pointerup', up);
    vp.addEventListener('pointercancel', up);
    vp.addEventListener('wheel', function (e) {
      if (e.target.closest('.zpanel,.zhits')) return;
      e.preventDefault();
      var p = rel(e), k = e.deltaMode === 1 ? 16 : 1;
      zoomAt(Math.exp(-e.deltaY * k * (e.ctrlKey ? .01 : .0016)), p[0], p[1]);
    }, { passive: false });
    vp.addEventListener('keydown', function (e) {
      if (e.target.tagName === 'INPUT') return;
      var c = [vp.clientWidth / 2, vp.clientHeight / 2], step = 60;
      var k = { '+': function () { zoomAt(1.4, c[0], c[1]); }, '=': function () { zoomAt(1.4, c[0], c[1]); }, '-': function () { zoomAt(1 / 1.4, c[0], c[1]); }, '0': function () { fly(fitCam); },
        ArrowLeft: function () { cam.x += step; redraw(); }, ArrowRight: function () { cam.x -= step; redraw(); }, ArrowUp: function () { cam.y += step; redraw(); }, ArrowDown: function () { cam.y -= step; redraw(); } }[e.key];
      if (k) { e.preventDefault(); k(); }
    });
    vp.addEventListener('click', function (e) {
      var b = e.target.closest('[data-z]');
      if (!b) return;
      var z = b.getAttribute('data-z'), c = [vp.clientWidth / 2, vp.clientHeight / 2];
      if (z === 'in') zoomAt(1.6, c[0], c[1]);
      else if (z === 'out') zoomAt(1 / 1.6, c[0], c[1]);
      else if (z === 'fit') fly(fitCam);
      else if (z === 'full') { if (document.fullscreenElement) document.exitFullscreen(); else vp.requestFullscreen(); }
      else if (z === 'close') select(null);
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

    new ResizeObserver(function () { var f = fit(), wasFit = cam === fitCam; fitCam = f; if (wasFit) cam = f; redraw(); }).observe(vp);
    draw();
    if (state.sel) select(state.sel, state.blasting, state.flyToSel);
    state.flyToSel = false;
  }

  // ---------- views ----------
  function statusDots(byS) {
    return '<div class="dots">' + STATUS.filter(function (s) { return byS[s]; }).map(function (s) { return st(s).replace('>' + s + '<', '>' + byS[s] + ' ' + s + '<'); }).join(' ') + '</div>';
  }
  function areaCard(a) {
    return '<a class="card" href="' + href('area', a.name) + '"><h3>' + esc(a.title || a.name) + '</h3><div class="meta">' + a.folders.map(function (f) { return f ? f + '/' : 'root files'; }).join(', ') + ' · ' + plural(a.files, 'file') + '</div>' +
      '<p>' + (a.purpose ? esc(a.purpose) : '<span class="empty">No purpose written yet.</span>') + '</p>' + (a.pages.length ? statusDots(a.byStatus) : '<div class="dots"><span class="recheck" style="--x:0">no pages yet</span></div>') + '</a>';
  }

  function explore() {
    var h = '';
    var wk = D.week;
    if (wk.pages.length || wk.files.length) {
      var items = wk.pages.map(function (id) { return pageRow(pageById[id], 'page changed'); }).concat(wk.files.slice(0, 12).map(function (f) { return fileRow(f, ago(fileByPath[f].last)); }));
      h += section('This week', null, fold(plural(wk.pages.length, 'page') + ' and ' + plural(wk.files.length, 'file') + ' changed in the last 7 days', items, false));
    }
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
      '<div class="chips">' + a.folders.map(function (f) { return '<span class="chip mono">' + esc(f ? f + '/' : '(root files)') + '</span>'; }).join('') + '<span class="chip">' + plural(a.files, 'file') + '</span>' + (a.lines ? '<span class="chip">' + a.lines.toLocaleString() + ' lines</span>' : '') + '</div>' +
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
  function lensOf(route) { return { area: 'explore', file: 'explore', page: 'investigate' }[route[0]] || route[0] || 'explore'; }
  function header(lens) {
    var H = D.health, s = H.byStatus;
    var pct = H.progress.of ? Math.round(100 * H.progress.done / H.progress.of) : 0;
    var skins = Object.keys(D.skins).map(function (k) { return '<label><input type="radio" name="skin" value="' + k + '"' + (root.getAttribute('data-skin') === k ? ' checked' : '') + '> ' + esc(D.skins[k]) + '</label>'; }).join('');
    return '<header class="top"><div class="brand"><span class="kicker">map</span><h1>' + esc(D.project.name) + '</h1></div>' + (D.project.about ? '<p class="about">' + esc(D.project.about) + '</p>' : '') +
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
    var t = e.target.closest('[data-lens],[data-menu],[data-brief-page],[data-brief-area],[data-filter],[data-showmap],a[href^="#/"]');
    if (!t) { if (state.menu && !e.target.closest('.menu')) { state.menu = false; render(); } return; }
    if (t.hasAttribute('data-lens')) { state.query = ''; location.hash = '#/' + t.getAttribute('data-lens'); }
    else if (t.hasAttribute('data-menu')) { state.menu = !state.menu; render(); }
    else if (t.hasAttribute('data-brief-page')) copy(pageBrief(pageById[t.getAttribute('data-brief-page')]));
    else if (t.hasAttribute('data-brief-area')) copy(areaBrief(areaByName[t.getAttribute('data-brief-area')]));
    else if (t.hasAttribute('data-showmap')) { var v = t.getAttribute('data-showmap'), i = v.indexOf(':'); state.sel = { kind: v.slice(0, i), id: v.slice(i + 1) }; state.blasting = true; state.flyToSel = true; location.hash = '#/explore'; }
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
    if (e.key === 'Escape') { state.menu = false; if (state.query) state.query = ''; render(); }
  });
  window.addEventListener('hashchange', function () { render(); window.scrollTo(0, 0); });
  render();
})();

// specdoctor: the usage counters in <project>/.specdoctor/usage.json. The trail keeps its last 1000 lines; these never trim, so they
// say which pages reach the agent over weeks. lib/trail.mjs feeds every event that names pages here. A leaf: Node built-ins only
// (the trail and the model both import it, so it may import neither). Never throws.

import fs from 'node:fs';
import path from 'node:path';

// { v, since, events, sessions: { id: { t, d: [delivered ids], o: [owed ids] } }, pages: { id: counters }, pairs: { "a|b": n } }

export const usageFile = (projectRoot) => path.join(projectRoot, '.specdoctor', 'usage.json');
const DELIVER_KINDS = ['read', 'edit', 'create', 'start'];
export const USAGE_SESSIONS = 40; // sessions remembered for once-per-session counting and co-reads
export const USAGE_PAIRS = 400; // co-read pairs kept (the top ones) once there are more than USAGE_PAIRS * 1.25
const PAGE_ZERO = () => ({ delivered: 0, lastDelivered: null, owed: 0, lastOwed: null, stamps: 0, unchanged: 0, changed: 0, auto: 0 });

// The counters, or a fresh record (missing or unreadable file).
export function readUsage(projectRoot) {
  try {
    const u = JSON.parse(fs.readFileSync(usageFile(projectRoot), 'utf8'));
    if (u && u.v === 1 && u.pages && u.pairs && u.sessions) return u;
  } catch { /* none yet, or corrupt: start over */ }
  return { v: 1, since: null, events: 0, sessions: {}, pages: {}, pairs: {} };
}

// A stamp event's per-page flag: `pageChanged`/`auto` may be a boolean (every page), an object by id, or a list of the ids it is
// true for. Absent means unknown (undefined).
const flagFor = (v, id) => (typeof v === 'boolean' ? v : Array.isArray(v) ? v.includes(id) : v && typeof v === 'object' && typeof v[id] === 'boolean' ? v[id] : undefined);

// Applies one trail event to the counters (pure, for tests and the bench). Returns the record.
export function applyUsage(u, ev) {
  const kind = ev.kind, ids = [...new Set(ev.pages || [])];
  const deliver = DELIVER_KINDS.includes(kind), owe = kind === 'owed', stamp = kind === 'stamp';
  if (!ids.length || !(deliver || owe || stamp)) return u;
  const t = ev.t || new Date().toISOString();
  u.since ||= t;
  u.events++;
  let s = null;
  if (ev.session && !stamp) {
    s = u.sessions[ev.session] ||= { t, d: [], o: [] };
    s.t = t;
  }
  for (const id of ids) {
    const p = (u.pages[id] ||= PAGE_ZERO());
    if (deliver) {
      if (s?.d.includes(id)) continue;
      if (s) {
        for (const q of s.d) { const k = q < id ? `${q}|${id}` : `${id}|${q}`; u.pairs[k] = (u.pairs[k] || 0) + 1; }
        s.d.push(id);
      }
      p.delivered++; p.lastDelivered = t;
    } else if (owe) {
      if (s?.o.includes(id)) continue;
      s?.o.push(id);
      p.owed++; p.lastOwed = t;
    } else {
      p.stamps++;
      const changed = flagFor(ev.pageChanged, id);
      if (changed === true) p.changed++; else if (changed === false) p.unchanged++;
      if (flagFor(ev.auto, id) === true) p.auto++;
    }
  }
  const sids = Object.keys(u.sessions);
  if (sids.length > USAGE_SESSIONS) for (const k of sids.sort((a, b) => (u.sessions[a].t < u.sessions[b].t ? -1 : 1)).slice(0, sids.length - USAGE_SESSIONS)) delete u.sessions[k];
  const pairs = Object.entries(u.pairs);
  if (pairs.length > USAGE_PAIRS * 1.25) u.pairs = Object.fromEntries(pairs.sort((a, b) => b[1] - a[1]).slice(0, USAGE_PAIRS));
  return u;
}

// Read, apply, write (to a temp file, then renamed: a reader never sees half a file). Never throws.
export function countUsage(projectRoot, ev) {
  try {
    const file = usageFile(projectRoot);
    const u = applyUsage(readUsage(projectRoot), ev);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(u));
    try { fs.renameSync(tmp, file); } catch { try { fs.unlinkSync(tmp); } catch { /* gone */ } }
  } catch { /* counters are best effort */ }
}

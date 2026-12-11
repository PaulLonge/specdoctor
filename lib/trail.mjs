// specdoctor v7: the trail. One JSON line per event in <project>/.specdoctor/trail.jsonl: what the agent read, edited, created,
// what it left owed, what was stamped. `serve` tails the file and shows it live. Never throws; no imports from the tool (no cycles).
// Line: { t: ISO time, session, kind: read|edit|create|owed|stamp|comment|start|stop, file?, pages?: [ids] }
// Events that name pages also update the usage counters (lib/usage-counts.mjs, .specdoctor/usage.json), which are never trimmed.

import fs from 'node:fs';
import path from 'node:path';
import { countUsage } from './usage-counts.mjs';

export const TRAIL_MAX = 2000; // lines kept at most; when over, the last TRAIL_KEEP stay
export const TRAIL_KEEP = 1000;
const CHECK_SIZE = 64 * 1024; // only count lines once the file is this big (keeps the common append to one write)

export const trailFile = (projectRoot) => path.join(projectRoot, '.specdoctor', 'trail.jsonl');

// Appends one event. Returns the event written, or null when it could not be.
export function trailAppend(projectRoot, event) {
  try {
    const file = trailFile(projectRoot);
    const line = { t: new Date().toISOString(), session: null, ...event };
    if (!line.file) delete line.file;
    if (!line.pages) delete line.pages;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, JSON.stringify(line) + '\n');
    let size = 0;
    try { size = fs.statSync(file).size; } catch { /* gone */ }
    if (size > CHECK_SIZE) capTrail(file);
    if (line.pages?.length) countUsage(projectRoot, line);
    return line;
  } catch { return null; }
}

// Keeps the last TRAIL_KEEP lines when there are more than TRAIL_MAX. Returns true when it cut.
export function capTrail(file, max = TRAIL_MAX, keep = TRAIL_KEEP) {
  try {
    const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
    if (lines.length <= max) return false;
    fs.writeFileSync(file, lines.slice(-keep).join('\n') + '\n');
    return true;
  } catch { return false; }
}

// The events in the file, oldest first (the last `limit` when given). Unreadable lines are skipped.
export function readTrail(projectRoot, limit = 0) {
  try {
    const out = [];
    for (const l of fs.readFileSync(trailFile(projectRoot), 'utf8').split('\n')) {
      if (!l) continue;
      try { out.push(JSON.parse(l)); } catch { /* partial line */ }
    }
    return limit ? out.slice(-limit) : out;
  } catch { return []; }
}

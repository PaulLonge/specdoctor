// specdoctor v6: decisions from chat. Finds what the human said that reads like a decision, quoted verbatim, so the agent
// (or the model, with llm "api") can propose decision pages. Off by default ("decisions": true in specdoc.json).

import fs from 'node:fs';

// Phrases that usually carry a choice. Deliberately broad: the agent (or the human) accepts or ignores each proposal.
const CUES = /\b(let'?s|go with|going with|we('|\s+wi)ll|i want|i'd like|i would like|i think (we|it) should|default (should|is)|should (be|use|have)|decided?|decision|agreed?|instead|rather than|don'?t|never|always|must|prefer|choose|chose|call it|name it|keep it|drop it|use (the|a)|yes,? (do|build|go|use|that)|option \w+|i (like|love|hate)|not needed|isn'?t needed)\b/i;
const NOISE = /^\s*<(command-|local-command|system-reminder|task-notification|user-prompt-submit-hook|bash-)/;

// The human's own messages in a Claude Code transcript (JSONL): [{ uuid, time, text }], oldest first. Tool results, meta
// messages and slash-command output are left out.
export function humanMessages(transcriptPath) {
  let raw;
  try { raw = fs.readFileSync(transcriptPath, 'utf8'); } catch { return []; }
  const out = [];
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e.type !== 'user' || e.isMeta || e.isSidechain || e.message?.role !== 'user') continue;
    const c = e.message.content;
    const text = typeof c === 'string' ? c : Array.isArray(c) ? c.filter((x) => x.type === 'text').map((x) => x.text).join('\n') : '';
    if (!text.trim() || NOISE.test(text) || (Array.isArray(c) && c.some((x) => x.type === 'tool_result'))) continue;
    out.push({ uuid: e.uuid || String(out.length), time: e.timestamp || null, text: text.trim() });
  }
  return out;
}

// The sentences of a message that carry a cue, verbatim (whole message when short). [] when none do.
export function decisionQuotes(text) {
  const clean = text.replace(/<pasted_content[\s\S]*?<\/pasted_content[^>]*>/g, ' ').replace(/```[\s\S]*?```/g, ' ').trim();
  if (!CUES.test(clean)) return [];
  if (clean.length <= 280) return [clean];
  return clean.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => s && CUES.test(s)).map((s) => (s.length > 280 ? s.slice(0, 277) + '...' : s));
}

// Proposals from messages not yet seen: [{ uuid, time, quotes }].
export function proposals(messages, seen = new Set()) {
  return messages.filter((m) => !seen.has(m.uuid)).map((m) => ({ uuid: m.uuid, time: m.time, quotes: decisionQuotes(m.text) })).filter((p) => p.quotes.length);
}

// What the agent is asked to do with proposals (the agent route: no API key, the running agent writes the pages).
export function proposalBrief(props, { tool = 'specdoc', root = 'docs/pages' } = {}) {
  const lines = ['specdoctor: decisions from this chat. The human said these things, which may be decisions:'];
  for (const p of props.slice(-8)) for (const q of p.quotes.slice(0, 3)) lines.push(`- ${p.time ? `(${p.time.slice(0, 10)}) ` : ''}"${q.replace(/\s+/g, ' ')}"`);
  lines.push(
    `For each one that is a real decision not already on a page: write or update a page in ${root}/ with \`type: decision\`, quoting the human verbatim and dated (or add the quote to the page it changes). Then run \`${tool} index\`.`,
    'Skip what is not a decision (questions, chatter, instructions for this task only). If none are decisions, say so in one line and stop.',
  );
  return lines.join('\n');
}

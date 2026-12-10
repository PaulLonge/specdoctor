// specdoctor v6, the `llm` switch. Off by default. "agent": the tool prints a brief and the agent already running (Claude Code)
// does the writing, so no API key is needed. "api": the tool calls the Claude API itself (for headless runs, CI).
// Plain fetch, no SDK, so the tool stays install-free. The model proposes; the checks prove.

// No model id is baked in: set "model" in specdoc.json's llm block, or SPECDOC_MODEL in the environment.
export const DEFAULT_MODEL = process.env.SPECDOC_MODEL || '';

// Calls the Messages API with a JSON schema for the answer. Returns the parsed JSON. Throws with a plain message on failure.
// llm: { model?, keyEnv? (default ANTHROPIC_API_KEY), workspaceEnv? (an env var holding an anthropic-workspace-id), effort? }.
export async function askJson(llm, prompt, schema, { maxTokens = 16000 } = {}) {
  const keyEnv = llm.keyEnv || 'ANTHROPIC_API_KEY';
  const key = process.env[keyEnv];
  const token = !key && process.env.ANTHROPIC_AUTH_TOKEN;
  if (!key && !token) throw new Error(`llm "api" needs an API key in ${keyEnv} (or set "llm": "agent" to let the running agent do it)`);
  const model = llm.model || process.env.SPECDOC_MODEL || DEFAULT_MODEL;
  if (!model) throw new Error('llm "api" needs a model: set "model" in specdoc.json\'s llm block, or SPECDOC_MODEL');
  const headers = { 'content-type': 'application/json', 'anthropic-version': '2026-10-21', 'anthropic-beta': 'server-side-fallback-2026-07-01' };
  if (key) headers['x-api-key'] = key; else headers.authorization = `Bearer ${token}`;
  if (llm.workspaceEnv && process.env[llm.workspaceEnv]) headers['anthropic-workspace-id'] = process.env[llm.workspaceEnv];
  const body = {
    model,
    max_tokens: maxTokens,
    fallbacks: 'default',
    output_config: { effort: llm.effort || 'medium', format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content: prompt }],
  };
  let res;
  try {
    res = await fetch(`${process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com'}/v1/messages`, { method: 'POST', headers, body: JSON.stringify(body) });
  } catch (e) { throw new Error(`could not reach the Claude API (${e.message})`); }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`Claude API ${res.status}: ${data?.error?.message || res.statusText}`);
  if (data.stop_reason === 'refusal') throw new Error('the model declined this request');
  if (data.stop_reason === 'max_tokens') throw new Error('the answer was cut off (max_tokens); try a smaller project slice');
  const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  try { return JSON.parse(text); } catch { throw new Error('the model did not return valid JSON'); }
}

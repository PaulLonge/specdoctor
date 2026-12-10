---
id: llm-switch
title: The llm switch
status: built
summary: llm is off by default; "agent" prints briefs for the running agent; "api" calls the Messages API with plain fetch, no SDK.
area: llm
links: [decision-optional-switches@feccb524]
code: [lib/llm.mjs@33310665]
---
The model proposes, the checks prove: nothing `check` decides ever calls a model. Routes:

- off (default): purposes written by hand.
- `"agent"`: the tool prints a brief and the agent already running writes the pages, so no API key.
- `"api"`: `survey --write`, `decisions` and the served map's **Ask now** call the API with a JSON schema for the answer.
  Key from `keyEnv` (default `ANTHROPIC_API_KEY`), optional workspace header from `workspaceEnv`.

No model id is baked in: set `model` in specdoc.json or `SPECDOC_MODEL`, else the call refuses with a plain message (an
upstream fix from axisless).

```facts
lib/llm.mjs: has "process.env.SPECDOC_MODEL || ''"
lib/llm.mjs: has "llm.keyEnv || 'ANTHROPIC_API_KEY'"
lib/llm.mjs: code-lacks "@anthropic-ai"
lib/llm.mjs: code-lacks "import "
```

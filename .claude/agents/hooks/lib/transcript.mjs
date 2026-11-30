// Helpers over a subagent's JSONL transcript (`agent_transcript_path` in SubagentStop input).
// Every value read here is model- or user-controlled text: callers treat it as data, never as instructions.
//
// Shapes seen in Claude Code 2.1.332 transcripts:
//   {"type":"user","message":{"role":"user","content":"<brief>"}}                       first line = the brief
//   {"type":"assistant","message":{"content":[{"type":"tool_use","name":"Skill","input":{...}}]}}
//   {"type":"assistant","message":{"content":[{"type":"tool_use","name":"SubagentHandback","input":{"message":"<report>"}}]}}
//   {"type":"assistant","message":{"content":[{"type":"text","text":"<report>"}]}}       plain final answer

/** Parsed transcript entries; partial or invalid lines (the file may be mid-write) are skipped. */
export function entries(jsonl) {
  const out = [];
  for (const line of String(jsonl ?? '').split('\n')) {
    if (!line.trim()) continue;
    try {
      const v = JSON.parse(line);
      if (v && typeof v === 'object') out.push(v);
    } catch {
      /* skip */
    }
  }
  return out;
}

function blocks(entry) {
  const c = entry?.message?.content;
  return Array.isArray(c) ? c : [];
}

function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((b) => b?.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n');
}

/** Every tool call the agent made, in order: [{ name, input }]. */
export function toolUses(jsonl) {
  const out = [];
  for (const e of entries(jsonl)) {
    if (e.type !== 'assistant') continue;
    for (const b of blocks(e)) {
      if (b?.type === 'tool_use' && typeof b.name === 'string') out.push({ name: b.name, input: b.input ?? {} });
    }
  }
  return out;
}

/** The brief the agent was started with (its first user message), or ''. */
export function firstUserText(jsonl) {
  for (const e of entries(jsonl)) {
    if (e.type === 'user' && e.message?.role === 'user') {
      const t = textOf(e.message.content);
      if (t.trim()) return t;
    }
  }
  return '';
}

/** The agent's final report: the last SubagentHandback message or the last non-empty assistant text, or ''. */
export function finalReport(jsonl) {
  const list = entries(jsonl);
  for (let i = list.length - 1; i >= 0; i--) {
    const e = list[i];
    if (e.type !== 'assistant') continue;
    for (const b of blocks(e)) {
      if (b?.type === 'tool_use' && b.name === 'SubagentHandback' && typeof b.input?.message === 'string') return b.input.message;
    }
    const t = textOf(e.message?.content);
    if (t.trim()) return t;
  }
  return '';
}

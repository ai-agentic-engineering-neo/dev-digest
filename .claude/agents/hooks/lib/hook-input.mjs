// Where a check hook finds the report and the transcript, for the two events it runs on.
//
// Seen in Claude Code 2.1.332 (probe agent, 2026-11-29):
// - PreToolUse with tool_name "SubagentHandback": the report is tool_input.message. Exit 2 blocks the delivery,
//   and the agent gets stderr and continues. This is where report checks must run. The input has agent_id and
//   agent_type, but no agent_transcript_path, and transcript_path is the MAIN session's transcript.
// - SubagentStop: fires after the hand-back has been delivered. It carries agent_transcript_path, and
//   last_assistant_message is null for a SubagentHandback ending. Exit 2 no longer makes that agent continue,
//   so only side effects (restoring files) are useful there.
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { finalReport, toolUses } from './transcript.mjs';

export const isHandback = (input) => input?.hook_event_name === 'PreToolUse' && input?.tool_name === 'SubagentHandback';

/** <session>.jsonl → <session>/subagents/agent-<agent_id>.jsonl, or agent_transcript_path when given. */
export function agentTranscriptPath(input) {
  if (input?.agent_transcript_path) return input.agent_transcript_path;
  if (!input?.transcript_path || !input?.agent_id) return null;
  const tp = input.transcript_path;
  return join(dirname(tp), basename(tp, '.jsonl'), 'subagents', `agent-${input.agent_id}.jsonl`);
}

export function readTranscript(input) {
  const p = agentTranscriptPath(input);
  try {
    return p && existsSync(p) ? readFileSync(p, 'utf8') : '';
  } catch {
    return '';
  }
}

/** The report being handed back (PreToolUse), or the final report of a finished agent (Stop/SubagentStop). */
export function hookReport(input, transcript) {
  if (isHandback(input)) return String(input.tool_input?.message ?? '');
  const lam = input?.last_assistant_message;
  return (typeof lam === 'string' && lam.trim()) || finalReport(transcript);
}

/** SubagentStop/Stop after a delivered hand-back: the agent cannot continue, so blocking is pointless. */
export function afterHandback(input, transcript) {
  if (isHandback(input)) return false;
  const uses = toolUses(transcript);
  return uses.length > 0 && uses[uses.length - 1].name === 'SubagentHandback';
}

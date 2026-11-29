// Consecutive-block counter shared by the Stop/SubagentStop hooks, so no stop check can trap an agent forever.
// State lives in <tmpdir>/devdigest-<name>-stop/<agent_id|session_id>.json.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const MAX_BLOCKS = 3;

export function stateFile(input, name, dir = tmpdir()) {
  const d = join(dir, `devdigest-${name}-stop`);
  mkdirSync(d, { recursive: true });
  const id = String(input?.agent_id || input?.session_id || 'default').replace(/[^\w-]/g, '_');
  return join(d, `${id}.json`);
}

/** Blocks already spent in this stop cycle (0 when the agent is stopping for the first time). */
export function readBlocks(input, file) {
  if (!input?.stop_hook_active) return 0;
  try {
    return JSON.parse(readFileSync(file, 'utf8')).blocks ?? 0;
  } catch {
    return 0;
  }
}

export function writeBlocks(file, blocks) {
  writeFileSync(file, JSON.stringify({ blocks }));
}

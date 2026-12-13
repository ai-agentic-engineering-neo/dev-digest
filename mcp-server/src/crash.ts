import type { EventEmitter } from 'node:events';
import type { LogLevel } from './log';

export interface CrashDeps {
  exit: (code: number) => void;
  log: (level: LogLevel, msg: string, data?: unknown) => void;
}

/**
 * After an uncaught exception or unhandled rejection the process state is
 * unknown, so log it to stderr and exit; the MCP client restarts stdio servers.
 */
export function installCrashHandlers(proc: Pick<EventEmitter, 'on'>, { exit, log }: CrashDeps): void {
  proc.on('uncaughtException', (err: unknown) => {
    log('error', 'uncaught exception, exiting', String(err));
    exit(1);
  });
  proc.on('unhandledRejection', (err: unknown) => {
    log('error', 'unhandled rejection, exiting', String(err));
    exit(1);
  });
}

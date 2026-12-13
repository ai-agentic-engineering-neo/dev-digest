import { describe, it, expect } from 'vitest';
import { EventEmitter } from 'node:events';
import { installCrashHandlers } from '../src/crash';

describe('installCrashHandlers', () => {
  it('logs an uncaught exception and exits with code 1', () => {
    const proc = new EventEmitter();
    const exits: number[] = [];
    const logs: string[] = [];
    installCrashHandlers(proc, {
      exit: (code) => exits.push(code),
      log: (_level, msg) => logs.push(msg),
    });
    proc.emit('uncaughtException', new Error('boom'));
    expect(exits).toEqual([1]);
    expect(logs.join(' ')).toContain('uncaught exception');
  });
});

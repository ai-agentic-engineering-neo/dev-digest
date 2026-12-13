import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface AppConfig {
  port: number;
  logLevel: LogLevel;
  dataDir: string;
}

const LEVELS: LogLevel[] = ['debug', 'info', 'warn', 'error'];

export function loadConfig(cwd: string = process.cwd()): AppConfig {
  const file = path.join(cwd, 'devdigest.config.json');
  const fromFile: Partial<Record<keyof AppConfig, unknown>> = existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : {};

  const port = Number(process.env.PORT ?? fromFile.port ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid port: ${process.env.PORT ?? fromFile.port}`);
  }

  let logLevel = String(process.env.LOG_LEVEL ?? fromFile.logLevel ?? 'info') as LogLevel;
  if (!LEVELS.includes(logLevel)) {
    console.warn(`Unknown log level "${logLevel}", falling back to "info"`);
    logLevel = 'info';
  }

  const dataDir = path.resolve(cwd, String(process.env.DATA_DIR ?? fromFile.dataDir ?? '.data'));

  return { port, logLevel, dataDir };
}

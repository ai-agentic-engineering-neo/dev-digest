#!/usr/bin/env node
// Runs the TypeScript source through tsx with this package's tsconfig, so the
// `@devdigest/shared` alias resolves from any working directory. Prints nothing:
// stdout is reserved for MCP frames.
import { fileURLToPath } from 'node:url';
import { register } from 'tsx/esm/api';

register({ tsconfig: fileURLToPath(new URL('../tsconfig.json', import.meta.url)) });
await import('../src/index.ts');

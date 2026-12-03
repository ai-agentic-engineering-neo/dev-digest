import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  bundle: true,
  sourcemap: true,
  clean: true,
  // The shared contracts are vendored in server/; inline them. zod and the MCP SDK
  // stay external (resolved from mcp/node_modules → a single zod instance).
  noExternal: ['@devdigest/shared'],
  tsconfig: 'tsconfig.json',
});

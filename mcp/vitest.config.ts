import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      // Contracts live in the server's vendored shared (see tsconfig paths).
      '@devdigest/shared': path.resolve(__dirname, '../server/src/vendor/shared'),
      // server/node_modules is not installed in the mcp lane: one zod from mcp/.
      zod: path.resolve(__dirname, 'node_modules/zod'),
    },
    dedupe: ['zod'],
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.test.ts', 'src/**/*.test.ts'],
  },
});

/**
 * Layer boundaries of devdigest-mcp; see plan §4.5 (docs/plans/2026-12-01-mcp-server.md)
 * and mcp/CLAUDE.md. domain ← api ← tools ← server/index (composition root).
 */
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'mcp-domain-pure',
      comment: 'domain/ is pure presentation logic: no MCP SDK, no node:* I/O, no outer layers.',
      severity: 'error',
      from: { path: '^src/domain/' },
      to: {
        path: [
          'node_modules/@modelcontextprotocol/',
          '^src/(api|tools)/',
          '^src/(server|index|config|log)\\.ts$',
        ],
      },
    },
    {
      name: 'mcp-domain-no-node-core',
      comment: 'domain/ imports no node:* core modules (no I/O).',
      severity: 'error',
      from: { path: '^src/domain/' },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'mcp-sdk-at-edge',
      comment: 'The MCP SDK is imported only in tools/, server.ts and index.ts.',
      severity: 'error',
      from: { path: '^src/', pathNot: ['^src/tools/', '^src/server\\.ts$', '^src/index\\.ts$'] },
      to: { path: 'node_modules/@modelcontextprotocol/' },
    },
    {
      name: 'mcp-api-no-protocol',
      comment: 'The HTTP adapter knows nothing about MCP or presentation.',
      severity: 'error',
      from: { path: '^src/api/' },
      to: { path: ['^src/(tools|domain)/', '^src/(server|index)\\.ts$'] },
    },
    {
      name: 'mcp-no-server-internals',
      comment: 'Only the shared contracts of server/ may be imported, never server code.',
      severity: 'error',
      from: { path: '^src/' },
      to: {
        path: '^\\.\\./(server|client|reviewer-core)/',
        pathNot: '^\\.\\./server/src/vendor/shared/',
      },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    tsConfig: { fileName: 'tsconfig.json' },
    preserveSymlinks: true,
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '\\.test\\.ts$' },
    // Resolve package `exports` maps (the MCP SDK ships only subpath exports).
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
  },
};

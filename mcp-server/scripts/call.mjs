#!/usr/bin/env node
// Manual check without Inspector: `npm run call -- <tool> '<json args>'`.
// Spawns the server over stdio, calls one tool, prints the result and exits.
// With no tool name it lists the tools.
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const [tool, rawArgs = '{}'] = process.argv.slice(2);
const bin = fileURLToPath(new URL('../bin/devdigest-mcp.mjs', import.meta.url));
const transport = new StdioClientTransport({ command: process.execPath, args: [bin], stderr: 'inherit' });
const client = new Client({ name: 'devdigest-call', version: '0' });

try {
  await client.connect(transport);
  if (!tool) {
    const { tools } = await client.listTools();
    for (const t of tools) console.log(`${t.name}${t.annotations?.readOnlyHint ? ' (read-only)' : ''}`);
  } else {
    const res = await client.callTool({ name: tool, arguments: JSON.parse(rawArgs) });
    if (res.isError) {
      console.error(res.content?.[0]?.text ?? 'tool error');
      process.exitCode = 1;
    } else {
      console.log(JSON.stringify(res.structuredContent ?? res.content, null, 2));
    }
  }
} finally {
  await client.close();
}

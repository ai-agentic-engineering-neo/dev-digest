import { describe, it, expect, beforeAll } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { SERVER_INSTRUCTIONS } from '../src/constants';
import { createServer } from '../src/server';
import { agent } from './fake-api';
import { fakeDeps } from './helpers';

const READ_TOOLS = ['devdigest_list_agents', 'devdigest_get_findings', 'devdigest_get_conventions', 'devdigest_get_blast_radius'];

describe('devdigest MCP server', () => {
  const client = new Client({ name: 'test', version: '0' });

  beforeAll(async () => {
    const { deps } = fakeDeps({ 'GET /agents': () => ({ body: [agent({ name: 'Security Reviewer' })] }) });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await createServer(deps).connect(serverSide);
    await client.connect(clientSide);
  });

  it('lists exactly the five tools with schemas and read-only hints', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([...READ_TOOLS, 'devdigest_run_agent_on_pr'].sort());
    for (const t of tools) {
      expect(t.inputSchema.type).toBe('object');
      expect(t.outputSchema?.type).toBe('object');
      expect(t.annotations?.readOnlyHint).toBe(READ_TOOLS.includes(t.name));
    }
    expect(tools.find((t) => t.name === 'devdigest_run_agent_on_pr')?.annotations).toMatchObject({
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    });
  });

  it('announces the instructions', () => {
    expect(client.getInstructions()).toBe(SERVER_INSTRUCTIONS);
  });

  it('returns structured content that passes SDK output validation', async () => {
    const res = await client.callTool({ name: 'devdigest_list_agents', arguments: {} });
    expect(res.isError).toBeFalsy();
    expect((res.structuredContent as { agents: { name: string }[] }).agents[0]!.name).toBe('Security Reviewer');
    expect(JSON.stringify(res)).not.toContain('SECRET PROMPT');
  });
});

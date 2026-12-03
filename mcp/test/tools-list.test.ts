import { afterEach, describe, expect, it, vi } from 'vitest';
import { setup, type Harness } from './helpers/fake-api.js';

let h: Harness | undefined;
afterEach(async () => {
  await h?.close();
  h = undefined;
});

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

describe('tools/list (DoD-8, DoD-10)', () => {
  it('exposes exactly the five tools with the planned annotations and flat, primitive-only inputs', async () => {
    h = await setup({ routes: {} });
    const { tools } = await h.client.listTools();

    expect(tools.map((t) => t.name).sort()).toEqual(
      ['get_blast_radius', 'get_conventions', 'get_findings', 'list_agents', 'run_agent_on_pr'].sort(),
    );
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));

    expect(byName.list_agents!.annotations).toMatchObject(READ_ONLY);
    expect(byName.get_findings!.annotations).toMatchObject(READ_ONLY);
    expect(byName.get_conventions!.annotations).toMatchObject(READ_ONLY);
    expect(byName.get_blast_radius!.annotations).toMatchObject(READ_ONLY);
    expect(byName.run_agent_on_pr!.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    });

    for (const t of tools) {
      // Revision 2: text-only, no outputSchema; and no alwaysLoad meta.
      expect(t.outputSchema, t.name).toBeUndefined();
      expect(JSON.stringify(t._meta ?? {}), t.name).not.toContain('alwaysLoad');
      const props = (t.inputSchema.properties ?? {}) as Record<string, { type?: string }>;
      for (const [key, schema] of Object.entries(props)) {
        expect(['object', 'array'], `${t.name}.${key}`).not.toContain(schema.type);
        expect(schema.type, `${t.name}.${key}`).toBeTypeOf('string');
      }
      // 1-3 sentences, main point first (non-empty).
      const sentences = t.description!.split(/[.!?]+(?:\s+|$)/).filter((s) => s.trim().length > 0);
      expect(sentences.length, t.name).toBeGreaterThanOrEqual(1);
      expect(sentences.length, t.name).toBeLessThanOrEqual(3);
    }

    expect(byName.get_blast_radius!.description!).not.toMatch(/placeholder/i);
    expect(Object.keys(byName.run_agent_on_pr!.inputSchema.properties ?? {}).sort()).toEqual(['agent', 'pr', 'repo']);
    expect(Object.keys(byName.get_findings!.inputSchema.properties ?? {}).sort()).toEqual(
      ['limit', 'response_format', 'run_id', 'severity'],
    );
  });

  it('turns malformed arguments into an isError result, not a transport failure', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    h = await setup({ routes: {}, fetchImpl });
    const bad = await h.call('run_agent_on_pr', { repo: 'not-a-slug', pr: 0, agent: '' });
    expect(bad.isError).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

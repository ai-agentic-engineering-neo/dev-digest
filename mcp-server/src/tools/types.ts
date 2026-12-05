import type { RequestHandlerExtra } from '@modelcontextprotocol/sdk/shared/protocol.js';
import type {
  CallToolResult,
  ServerNotification,
  ServerRequest,
  ToolAnnotations,
} from '@modelcontextprotocol/sdk/types.js';
import type { z, ZodRawShape } from 'zod';
import type { ApiClient } from '../api-client';
import type { Config } from '../config';

/** What every tool gets injected: the API, the settings, and a clock tests can fake. */
export interface ToolDeps {
  api: ApiClient;
  config: Config;
  /** Waits `ms`; rejects when `signal` aborts. */
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  now: () => number;
}

export type ToolExtra = RequestHandlerExtra<ServerRequest, ServerNotification>;

/** One MCP tool: its name, `registerTool` config and handler (args are already validated by the SDK). */
export interface ToolDefinition<In extends ZodRawShape> {
  name: string;
  config: {
    title: string;
    description: string;
    inputSchema: In;
    outputSchema: z.AnyZodObject;
    annotations: ToolAnnotations;
  };
  handler: (args: z.objectOutputType<In, z.ZodTypeAny>, extra: ToolExtra) => Promise<CallToolResult>;
}

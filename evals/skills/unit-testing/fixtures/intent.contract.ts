export interface LLMProvider {
  complete(prompt: string): Promise<string>;
}
export interface Intent { intent: string; confidence: number }
export class InvalidLlmOutputError extends Error {}
export class LlmUnavailableError extends Error {}

export async function classifyIntent(llm: LLMProvider, text: string): Promise<Intent> {
  throw new Error("NOT_IMPLEMENTED");
}

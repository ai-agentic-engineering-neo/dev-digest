export interface CompletionRequest {
  model: string;
  system: string;
  user: string;
}

export interface CompletionResult {
  text: string;
  tokensIn: number;
  tokensOut: number;
}

export interface LLMProvider {
  complete(req: CompletionRequest): Promise<CompletionResult>;
}

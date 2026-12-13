import { randomUUID } from 'node:crypto';
import type { LLMProvider } from './llm';

export interface PullRequestInput {
  number: number;
  title: string;
  files: string[];
}

export interface PrSummary {
  id: string;
  prNumber: number;
  text: string;
  generatedAt: string;
  costUsd: number;
}

const PRICE_IN_PER_1K = 0.002;
const PRICE_OUT_PER_1K = 0.008;
const MAX_FILES_IN_PROMPT = 20;

export function buildPrompt(title: string, files: string[]): string {
  const shown = files.slice(0, MAX_FILES_IN_PROMPT);
  const more = files.length - shown.length;
  const list = shown.map((f) => `- ${f}`).join('\n');
  return `Title: ${title}\nChanged files:\n${list}${more > 0 ? `\n(and ${more} more)` : ''}`;
}

export function estimateCost(tokensIn: number, tokensOut: number): number {
  return Math.round(((tokensIn / 1000) * PRICE_IN_PER_1K + (tokensOut / 1000) * PRICE_OUT_PER_1K) * 1e6) / 1e6;
}

export async function summarizePr(
  llm: LLMProvider,
  pr: PullRequestInput,
  model = 'gpt-4.1',
): Promise<PrSummary> {
  if (pr.files.length === 0) {
    throw new Error('PR has no changed files');
  }
  const res = await llm.complete({
    model,
    system: 'Summarize the pull request in two sentences.',
    user: buildPrompt(pr.title, pr.files),
  });
  return {
    id: randomUUID(),
    prNumber: pr.number,
    text: res.text.trim(),
    generatedAt: new Date().toISOString(),
    costUsd: estimateCost(res.tokensIn, res.tokensOut),
  };
}

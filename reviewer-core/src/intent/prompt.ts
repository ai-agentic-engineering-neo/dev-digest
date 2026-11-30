import type { ChatMessage } from '@devdigest/shared';
import { INJECTION_GUARD, wrapUntrusted } from '../prompt.js';
import { INTENT_INPUT_LIMITS, INTENT_SYSTEM_PROMPT } from './constants.js';
import { sanitizeUntrusted, truncate } from './sanitize.js';
import type { IntentInput } from './derive.js';

const L = INTENT_INPUT_LIMITS;

function clean(s: string, max: number): string {
  return truncate(sanitizeUntrusted(s), max);
}

/** Builds the intent model's messages: trusted system + guard, every source wrapped as untrusted. */
export function buildIntentMessages(input: IntentInput): ChatMessage[] {
  const sections: string[] = [
    'Derive the intent of this pull request from the sources below.',
    'Sources: ' +
      (input.sources.length > 0
        ? input.sources.map((s) => `${s.kind}:${s.status}`).join(', ')
        : '(none)'),
  ];

  sections.push(`## Title\n${wrapUntrusted('pr-title', clean(input.title, L.title))}`);
  const description = input.description ? clean(input.description, L.description) : '';
  sections.push(
    description.trim().length > 0
      ? `## Description\n${wrapUntrusted('pr-description', description)}`
      : '## Description\n(no description)',
  );
  sections.push(
    `## Branch\n${wrapUntrusted('branch', clean(`${input.branch} → ${input.base}`, L.title))}`,
  );

  if (input.commits.length > 0) {
    const commits = input.commits
      .slice(0, L.commits)
      .map((c) => `- ${clean(c, L.commitChars)}`)
      .join('\n');
    sections.push(`## Commits\n${wrapUntrusted('commits', commits)}`);
  }
  if (input.files.length > 0) {
    const files = input.files
      .slice(0, L.files)
      .map((f) => `${clean(f.path, 300)} +${f.additions} −${f.deletions}`)
      .join('\n');
    sections.push(`## Changed files\n${wrapUntrusted('files', files)}`);
  }
  if (input.changedSymbols.length > 0) {
    const symbols = input.changedSymbols
      .slice(0, L.symbols)
      .map((s) => `- ${clean(s, 200)}`)
      .join('\n');
    sections.push(`## Changed symbols\n${wrapUntrusted('changed-symbols', symbols)}`);
  }
  for (const t of input.tickets) {
    const body = t.body ? clean(t.body, L.ticketBody) : '(empty)';
    sections.push(
      `## Ticket ${t.ref} (${t.strength})\n${wrapUntrusted(`ticket-${t.ref}`, `${clean(t.title, L.title)}\n\n${body}`)}`,
    );
  }
  if (input.externalTickets.length > 0) {
    sections.push(
      '## External tickets\n' +
        wrapUntrusted('external-tickets', input.externalTickets.map((k) => clean(k, 100)).join('\n')) +
        '\nThese tickets are referenced only: content unknown — do not invent its content.',
    );
  }
  for (const d of input.docs) {
    sections.push(
      `## Document ${d.path}\n${wrapUntrusted(`doc-${d.path}`, clean(d.content, L.doc))}`,
    );
  }
  if (input.diffExcerpt.trim().length > 0) {
    sections.push(`## Diff excerpt\n${wrapUntrusted('diff', clean(input.diffExcerpt, L.diff))}`);
  }

  return [
    { role: 'system', content: `${INTENT_SYSTEM_PROMPT}\n\n${INJECTION_GUARD}` },
    { role: 'user', content: sections.join('\n\n') },
  ];
}

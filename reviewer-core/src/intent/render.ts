import type { IntentDraft } from '@devdigest/shared';

/** Renders a derived intent as plain text for the review prompt (caller wraps it as untrusted). */
export function renderIntentForReview(i: IntentDraft): string {
  const list = (items: string[]) => (items.length > 0 ? items.map((x) => `- ${x}`) : ['- (none)']);
  return [
    `Intent: ${i.intent}`,
    `Confidence: ${i.confidence}${i.inferred ? ' (inferred from code changes)' : ''}`,
    'In scope:',
    ...list(i.in_scope),
    'Out of scope:',
    ...list(i.out_of_scope),
    `Risk areas: ${i.risk_areas.length > 0 ? i.risk_areas.map((r) => r.label).join('; ') : '(none)'}`,
  ].join('\n');
}

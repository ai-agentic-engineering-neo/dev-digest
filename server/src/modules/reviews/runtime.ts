import type { Container } from '../../platform/container.js';

/**
 * The Container members the (not yet migrated) reviews module reads. Narrower
 * than `Container`, so the module's dependencies are explicit. Migration step 4
 * replaces it with ports in `application/ports.ts` and deletes this file.
 */
export type ReviewsRuntime = Pick<Container, 'db' | 'runBus' | 'git' | 'llm'>;

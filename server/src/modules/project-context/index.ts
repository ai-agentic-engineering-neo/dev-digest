/**
 * Public surface of the project-context module (M5). The service is type-only:
 * other modules receive it through a port wired in the container.
 */
export type { ProjectContextService } from './service.js';
export type { ContextRunRead } from './domain.js';
export { firstInvalidContextPath, isSafeContextPath, dedupePaths, contextPathsChanged } from './domain.js';

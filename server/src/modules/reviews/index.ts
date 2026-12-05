// Public API of the reviews module for other modules. Domain items only:
// never export the service, repository or routes from here, so a domain file
// that imports this never reaches an outer ring.
export { latestPerAgent } from './domain.js';
export type { LatestPerAgentKey } from './domain.js';

/** Public facade of the pulls module: the only file other modules may import. */
export { PullSyncService } from './service.js';
export type { PullStore, PullRepoRef, SyncLogger } from './ports.js';

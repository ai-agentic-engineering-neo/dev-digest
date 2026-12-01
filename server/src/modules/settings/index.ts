import type { FastifyPluginAsync } from 'fastify';
import type { FeatureModelChoice, FeatureModelId } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { resolveFeatureModel } from './feature-models.js';
import routes from './routes.js';

/**
 * settings module composition root. Legacy flat module until its migration step
 * in server/specs/onion-migration.md; no jobs.
 */
/** What other modules read from settings. */
export interface SettingsFacade {
  /** The workspace's provider+model for a system feature, else the registry default. */
  resolveFeatureModel(workspaceId: string, feature: FeatureModelId): Promise<FeatureModelChoice>;
}

export interface SettingsModule {
  routes: FastifyPluginAsync;
  facade: SettingsFacade;
}

export function createSettingsModule(deps: { container: Container }): SettingsModule {
  return {
    routes,
    facade: {
      resolveFeatureModel: (workspaceId, feature) =>
        resolveFeatureModel(deps.container, workspaceId, feature),
    },
  };
}

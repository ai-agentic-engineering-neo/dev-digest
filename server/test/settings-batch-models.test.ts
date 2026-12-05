/** A batch model id (`…:batch`) must not reach a synchronous feature. */
import { describe, it, expect } from 'vitest';
import { Settings } from '@devdigest/shared';
import { isBatchModelId } from '../src/modules/settings/domain.js';
import {
  defaultFeatureModel,
  getFeatureModelOverride,
  resolveFeatureModel,
} from '../src/modules/settings/feature-models.js';
import { SettingsService } from '../src/modules/settings/service.js';

function storeWith(featureModels: Record<string, { provider: 'openrouter'; model: string }>) {
  const puts: unknown[] = [];
  return {
    puts,
    store: {
      get: async () => Settings.parse({ feature_models: featureModels }),
      put: async (_ws: string, _user: string, values: Record<string, unknown>) => {
        puts.push(values);
      },
    },
  };
}

describe('isBatchModelId', () => {
  it('matches only a trailing :batch', () => {
    expect(isBatchModelId('openai/gpt-5-nano:batch')).toBe(true);
    expect(isBatchModelId('openai/gpt-5-nano')).toBe(false);
    expect(isBatchModelId('vendor/batch:free')).toBe(false);
  });
});

describe('getFeatureModelOverride', () => {
  it('treats a batch override as unset, so a caller with its own default (conventions) keeps that default', async () => {
    const { store } = storeWith({ conventions: { provider: 'openrouter', model: 'openai/gpt-5-nano:batch' } });
    expect(await getFeatureModelOverride(store, 'ws', 'conventions')).toBeUndefined();
  });

  it('returns a normal override as is', async () => {
    const { store } = storeWith({ conventions: { provider: 'openrouter', model: 'openai/gpt-5-nano' } });
    expect(await getFeatureModelOverride(store, 'ws', 'conventions')).toEqual({ provider: 'openrouter', model: 'openai/gpt-5-nano' });
  });
});

describe('resolveFeatureModel', () => {
  it('ignores a batch override and falls back to the registry default', async () => {
    const { store } = storeWith({ review_intent: { provider: 'openrouter', model: 'x/y:batch' } });
    expect(await resolveFeatureModel(store, 'ws', 'review_intent')).toEqual(defaultFeatureModel('review_intent'));
  });

  it('keeps a normal override', async () => {
    const { store } = storeWith({ review_intent: { provider: 'openrouter', model: 'x/y' } });
    expect((await resolveFeatureModel(store, 'ws', 'review_intent')).model).toBe('x/y');
  });
});

describe('SettingsService.update', () => {
  const deps = (store: ReturnType<typeof storeWith>['store']) => ({
    settings: store,
    secrets: { get: async () => undefined },
    clients: {} as never,
  });

  it('rejects a batch feature model with 400 batch_model_not_supported, naming the feature', async () => {
    const { store, puts } = storeWith({});
    const service = new SettingsService(deps(store));
    await expect(
      service.update('ws', 'u', { feature_models: { conventions: { provider: 'openrouter', model: 'x/y:batch' } } }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'batch_model_not_supported',
      message: expect.stringContaining('conventions'),
    });
    expect(puts).toEqual([]);
  });

  it('saves other settings and non-batch feature models', async () => {
    const { store, puts } = storeWith({});
    const service = new SettingsService(deps(store));
    await service.update('ws', 'u', { theme: 'light' });
    await service.update('ws', 'u', { feature_models: { conventions: { provider: 'openrouter', model: 'x/y' } } });
    expect(puts).toHaveLength(2);
  });
});

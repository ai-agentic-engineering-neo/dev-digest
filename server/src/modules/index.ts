import type { FastifyPluginAsync } from 'fastify';
import settings from './settings/routes.js';
import repos from './repos/routes.js';
import pulls from './pulls/routes.js';
import pullsLookup from './pulls/lookup-routes.js';
import polling from './polling/routes.js';
import workspace from './workspace/routes.js';
import agents from './agents/routes.js';
import reviews from './reviews/routes.js';
import reviewsMultiAgent from './reviews/multi-agent-routes.js';
import skills from './skills/routes.js';
import repoIntel from './repo-intel/routes.js';
import conventions from './conventions/routes.js';
import intent from './intent/routes.js';
import blast from './blast/routes.js';
import contextDocs from './context-docs/routes.js';
import onboarding from './onboarding/routes.js';
import brief from './brief/routes.js';
import evalModule from './eval/routes.js';
import ci from './ci/routes.js';

/**
 * Module registry. Each feature module is a Fastify plugin in
 * `modules/<name>/routes.ts`. Registered here in one place.
 *
 * ADD A MODULE: create `modules/<name>/routes.ts` exporting a default Fastify
 * plugin, then add one import + one entry below. (We register statically rather
 * than via filesystem autoload so the same code path works under tsx, the
 * bundler, and vitest — native dynamic import() of .ts files is not portable.)
 *
 * This is the starter set. Each later milestone adds its own module here
 * (skills, intent/smart-diff, blast, brief/context/onboarding, eval/ci/hooks,
 * memory, plugins, …) without touching any other module or the shared schema.
 */
export const modules: Record<string, FastifyPluginAsync> = {
  settings,
  repos,
  pulls,
  pullsLookup,
  polling,
  workspace,
  agents,
  reviews,
  reviewsMultiAgent,
  skills,
  repoIntel,
  conventions,
  intent,
  blast,
  contextDocs,
  onboarding,
  brief,
  eval: evalModule,
  ci,
};

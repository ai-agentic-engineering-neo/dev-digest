import { type Repo } from '@devdigest/shared';
import * as t from '../../db/schema.js';
import { AppError } from '../../platform/errors.js';
import {
  GIT_TOKEN_USERNAME,
  GITHUB_HTTPS_HOST,
} from './constants.js';

/**
 * F1 — repos pure helpers (extracted from routes.ts; no behaviour change).
 * Pure functions only — no I/O, no DB, no container.
 */

export function parseRepoUrl(raw: string, gitlabUrls: string[] = ['https://gitlab.com']) {
  const invalid = () => new AppError('invalid_repo_url',
    'Use a GitHub or configured GitLab HTTPS project URL. Add self-managed hosts to GITLAB_URLS.', 400);
  if (/[\s\\?#%]/.test(raw) || /\/\.{1,2}(\/|$)/.test(raw)) throw invalid();
  let url: URL;
  try { url = new URL(raw.replace(/^git@github\.com:/, 'https://github.com/')); }
  catch { throw invalid(); }
  if (url.protocol !== 'https:' || url.username || url.password) throw invalid();
  const baseUrl = ['https://github.com', ...gitlabUrls].find(base => url.href.startsWith(base + '/'));
  if (!baseUrl) throw invalid();
  const parts = url.href.slice(baseUrl.length + 1).replace(/\/$/, '').replace(/\.git$/, '').split('/');
  if (baseUrl === 'https://github.com' && (parts.length !== 2 || parts[0]?.startsWith('.'))) throw invalid();
  if (parts.length < 2 || parts.some(p =>
    !/^[\w.-]+$/.test(p) || p.endsWith('.') || p === '-' || p === '.git'
  )) throw invalid();
  return { baseUrl, name: parts.pop()!, owner: parts.join('/') };
}

/**
 * Embed a token into an https github.com URL so private clones authenticate
 * non-interactively. SSH/non-GitHub URLs are left untouched.
 */
export function withGitHubToken(url: string, token: string): string {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' && u.hostname === GITHUB_HTTPS_HOST) {
      u.username = GIT_TOKEN_USERNAME;
      u.password = token;
      return u.toString();
    }
  } catch {
    /* non-URL (e.g. git@github.com:...) — leave as-is */
  }
  return url;
}

/** Map a persisted repo row to the API `Repo` DTO. */
export function toRepoDto(row: typeof t.repos.$inferSelect): Repo {
  return {
    id: row.id,
    workspace_id: row.workspaceId,
    owner: row.owner,
    name: row.name,
    full_name: row.fullName,
    base_url: row.baseUrl,
    provider: row.baseUrl === 'https://github.com' ? 'github' : 'gitlab',
    default_branch: row.defaultBranch,
    clone_path: row.clonePath,
    last_polled_at: row.lastPolledAt?.toISOString() ?? null,
    created_by: row.createdBy,
  };
}

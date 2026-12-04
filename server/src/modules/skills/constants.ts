/** Constants for the skills module. */
import { SkillType } from '@devdigest/shared';

// Contract limits (single source of truth: @devdigest/shared), re-exported so the
// pure domain can use them without importing runtime contract code itself.
export {
  SKILL_BODY_MAX,
  SKILL_DESCRIPTION_MAX,
  SKILL_NAME_PATTERN,
} from '@devdigest/shared';

/** Every valid skill type, in contract order. */
export const SKILL_TYPES: readonly SkillType[] = SkillType.options;

/** Type used when an imported file declares none (or an unknown one). */
export const DEFAULT_SKILL_TYPE: SkillType = 'custom';

/** Version recorded for a newly created skill (snapshot in skill_versions). */
export const INITIAL_SKILL_VERSION = 1;

/** Max decoded size of an uploaded .md / .zip for the import preview. */
export const MAX_IMPORT_BYTES = 1_048_576;

/**
 * Route-level JSON body cap for POST /skills/import/preview: base64 inflates
 * the 1 MB upload by 4/3, plus the JSON envelope.
 */
export const IMPORT_BODY_LIMIT = 1_572_864;

/** Upload extensions the import preview understands. */
export const IMPORT_EXTENSIONS = ['.md', '.zip'] as const;

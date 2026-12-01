import { AppError } from '../../../kernel/errors.js';

export function skillNotFound(message = 'Skill not found', details?: unknown): AppError {
  return new AppError('skill_not_found', message, details);
}

export function skillNameTaken(name: string): AppError {
  return new AppError('skill_name_taken', `A skill named "${name}" already exists`);
}

export function importInvalid(message: string): AppError {
  return new AppError('skill_import_invalid', message);
}

export function importNoMarkdown(message: string): AppError {
  return new AppError('skill_import_no_markdown', message);
}

export function importTooLarge(message: string): AppError {
  return new AppError('skill_import_too_large', message);
}

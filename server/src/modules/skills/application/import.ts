import { importInvalid, importTooLarge } from '../domain/errors.js';
import { importNote, type Skill, type SkillType } from '../domain/skill.js';
import {
  IMPORT_LIMITS,
  parseSkillArchive,
  parseSkillMarkdown,
  stripExtension,
  type SkillImportDraft,
} from '../domain/skill-import.js';
import type { CreateSkill } from './commands.js';
import type { ArchiveReader } from './ports.js';

/** Parses an upload into a draft the user confirms. Saves nothing. */
export class PreviewSkillImport {
  constructor(private readonly deps: { archives: ArchiveReader }) {}

  execute({ filename, data }: { filename: string; data: Uint8Array }): SkillImportDraft {
    const name = filename.split(/[/\\]/).pop()!;
    if (/\.zip$/i.test(name)) {
      if (data.byteLength > IMPORT_LIMITS.archiveBytes) {
        throw importTooLarge('The archive is larger than 2 MB');
      }
      return parseSkillArchive(
        this.deps.archives.list(data, IMPORT_LIMITS.archiveEntries),
        name,
      );
    }
    if (/\.md$/i.test(name)) return parseSkillMarkdown(data, stripExtension(name));
    throw importInvalid('Only .md and .zip files can be imported');
  }
}

/** Saves the preview the user confirmed (and may have edited). */
export class ImportSkill {
  constructor(private readonly deps: { createSkill: CreateSkill }) {}

  execute(cmd: {
    workspaceId: string;
    filename: string;
    name: string;
    description: string;
    type: SkillType;
    body: string;
  }): Promise<Skill> {
    const { filename, ...skill } = cmd;
    return this.deps.createSkill.execute({
      ...skill,
      source: 'imported_file',
      note: importNote(filename),
    });
  }
}

import { applyEdit, type Convention, type ConventionEdit } from '../domain/convention.js';
import { conventionNotFound } from '../domain/errors.js';
import type { ConventionsUnitOfWork, RepoLookup } from './ports.js';
import { requireRepo } from './require-repo.js';

export class UpdateConvention {
  constructor(private readonly deps: { repos: RepoLookup; uow: ConventionsUnitOfWork }) {}

  async execute(cmd: {
    workspaceId: string;
    repoId: string;
    conventionId: string;
    edit: ConventionEdit;
  }): Promise<Convention> {
    const { workspaceId, repoId, conventionId } = cmd;
    await requireRepo(this.deps.repos, workspaceId, repoId);
    return this.deps.uow.run(async ({ conventions }) => {
      // Same lock as a scan: concurrent edits and a re-scan cannot overwrite each other.
      await conventions.lockForWrite(workspaceId, repoId);
      const current = await conventions.findById(workspaceId, repoId, conventionId);
      if (!current) throw conventionNotFound();
      const updated = await conventions.update(workspaceId, repoId, applyEdit(current, cmd.edit));
      if (!updated) throw conventionNotFound();
      return updated;
    });
  }
}

# Homework L02 — Conventions Extractor + API Contract Reviewer

Texts to paste into the DevDigest UI, and the protocol of the "without skills /
with skills" experiment. The feature specs are
[server/specs/M2-conventions.md](../../server/specs/M2-conventions.md) and
[client/specs/M2-conventions.md](../../client/specs/M2-conventions.md).

## Files

| File | What |
|------|------|
| [agent-prompt.md](agent-prompt.md) | System prompt of the **API Contract Reviewer** agent |
| [skills/breaking-change.md](skills/breaking-change.md) | Skill, added via **Import** (frontmatter `name`/`description`/`type`) |
| [skills/response-schema.md](skills/response-schema.md) | Skill |
| [skills/semver-discipline.md](skills/semver-discipline.md) | Skill |
| [skills/deprecation-policy.md](skills/deprecation-policy.md) | Skill |
| [experiment.md](experiment.md) | Results of the experiment |

Each skill file is in the import format the Skills page accepts: a YAML
frontmatter block with `name`, `description` and `type`, then the Markdown body.
For the skills created by hand, copy the frontmatter values into the form and
the body below `---` into **Skill body**.

## The agent comes from the seed

`./scripts/dev.sh` seeds the **API Contract Reviewer** (default provider and
model, the same as the Security Reviewer, so the runs compare) with the prompt
from `agent-prompt.md`, and its four skills linked in the order above, all
enabled. The seed copies are in `server/src/db/seed-prompts.ts` and
`server/src/db/seed-skills.ts`; keep them in sync with the files here. On a
database seeded before the agent existed, `pnpm db:seed` from `server/` adds it.

The UI path still works for a second copy: **Agents → Create from scratch**
with the prompt, **Skills → Import** `skills/breaking-change.md`, **Skills →
New skill** for the other three.

## Experiment

1. Test PR: branch `experiment/api-contract-break` renames the `deleted` field
   of the `DELETE /repos/:id` response to `removedId` and moves
   `POST /repos/:id/poll` to `POST /repos/:id/sync`, server side only. The
   client still reads `deleted` and calls `/poll`.
2. Agent → **Skills** tab: switch the four skill links off. Open that PR in
   DevDigest, **Run review → API Contract Reviewer** (no skills).
3. Agent → **Skills** tab: switch the four links back on.
4. Run the review again on the same PR. In the run trace, **Prompt assembly**
   shows the **Skills (dynamic)** block and its tokens.
5. Fill in [experiment.md](experiment.md).

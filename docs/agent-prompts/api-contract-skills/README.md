# API Contract Reviewer skills

Four `rubric` skills for the **API Contract Reviewer** agent. They are not seeded:
add them in the UI.

| File | Skill | How to add |
|---|---|---|
| [`breaking-change.md`](./breaking-change.md) | `breaking-change` | by hand |
| [`response-schema.md`](./response-schema.md) | `response-schema` | by hand |
| [`semver-discipline.md`](./semver-discipline.md) | `semver-discipline` | by hand |
| [`deprecation-policy/SKILL.md`](./deprecation-policy/SKILL.md) | `deprecation-policy` | file import |

## 1. Create three skills by hand

For each of the first three files, in **Skills Lab → Skills**:

1. **Add Skill → Create from scratch**.
2. Copy `name`, `description` and `type` from the frontmatter into **Name**,
   **Description** and **Type**.
3. Paste everything **below** the second `---` into **Skill body** (without the
   frontmatter).
4. Check that **Enabled** is on, then **Save skill**.

## 2. Import `deprecation-policy`

1. **Add Skill → Import from file**: the **Import a skill** dialog opens.
2. Choose `deprecation-policy/SKILL.md`.
3. Review the preview (name `deprecation-policy`, type `rubric`, the description
   and the body), then **Save skill**.
4. Check that the skill is **Enabled**. It is listed with the **Imported** badge.

## 3. Link the skills to the agent

Open **Agents → API Contract Reviewer → Skills** tab:

1. Untick the two seeded skills, `breaking-change-detector` and
   `route-signature-rubric`, for the duration of the experiment. Do not delete or
   edit them.
2. Tick the four skills above. The counter shows 4 enabled; no row may say
   "disabled globally".
3. Order them as in the table (drag, or Alt + arrow keys): this is their order in
   the prompt.

## Comparing runs without and with skills

Run the same PR twice with the same agent, model and system prompt:

1. **Without skills**: all skills unticked.
2. **With skills**: exactly the four above ticked.

The run trace shows which skills entered the prompt. After the experiment, tick the
seeded skills again if you want the agent's original setup back (and untick the
four, so the rules do not overlap). Re-running the seed does not restore links.

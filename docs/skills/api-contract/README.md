# API Contract skills

These are the source texts for the four skills of the **API Contract Reviewer** agent. Its prompt is in
[`../../agent-prompts/api-contract-reviewer.md`](../../agent-prompts/api-contract-reviewer.md).
At run time the DB is the source of truth; these files are the reviewable originals.
The feature spec is [`server/specs/M2-skills.md`](../../../server/specs/M2-skills.md).

The agent prompt is deliberately short on rules. The detailed rules live in these
skills, so the control experiment below shows what the skills add.

## Paste into the Create form

| Name | Type | Description |
|---|---|---|
| `breaking-change` | security | Flag the diff when it removes, renames or changes the signature of a public route, exported function or client method that existing consumers call, without keeping the old contract working. |
| `response-schema` | security | Flag the diff when a response or request body changes shape (a field renamed, removed, retyped, made nullable or optional, or nested differently) or when the client and server in the diff disagree on a field name. |
| `semver-discipline` | security | Flag the diff when it ships a breaking API change without a major version bump, a versioned route (/v2) or a BREAKING CHANGE note, or when it bumps the major version for a purely additive change. |

**Skill body** = everything in the file **below** the closing `---` of the frontmatter.

`deprecation-policy` (type `security`) is **not** created by hand. It goes through Import.

Each skill owns one aspect, so one rename does not turn into four findings:
- `breaking-change`: *what* broke (a route or function signature);
- `response-schema`: the *shape* of the body;
- `semver-discipline`: the *version signal*;
- `deprecation-policy`: the *transition*.

Do not also link the general [`api-contract-changes`](../general/api-contract-changes.md)
skill. It overlaps with these four and would muddy the experiment.

## 1. Create the skills

1. Start the stack with `./scripts/dev.sh`, then open `/skills`.
2. For each row of the table:
   1. Choose **Add Skill ▾ → Create**.
   2. Fill in Name, Description and Type.
   3. Paste the body of the matching `.md` file into **Skill body**, then click **Save**.
   4. Check the **Preview** tab. It shows `### Skill: <name>`, the description and the body, exactly as the agent receives them.
3. Choose **Add Skill ▾ → Import…** and select [`deprecation-policy.md`](./deprecation-policy.md).
   The preview shows the name, description and type (`security`) parsed from the
   frontmatter, the body and the trust notice. Click **Save (disabled until vetted)**.
4. Open `deprecation-policy`, read the body, then switch **Enabled** on. Imported
   skills are saved disabled on purpose: a skill written elsewhere puts someone else's instructions into the prompt.

## 2. Create the agent and link the skills

1. Open `/agents` and click **Create agent**:
   - **Name**: `API Contract Reviewer`
   - **Description**: `Finds breaking changes to routes, response bodies and client methods.`
   - **Provider / model**: the same ones as your other agents (see
     [`choosing-a-model.md`](../../agent-prompts/choosing-a-model.md))
   - **System prompt**: the full contents of
     [`api-contract-reviewer.md`](../../agent-prompts/api-contract-reviewer.md)
2. On the agent's **Skills** tab, use **Link skill** to add these skills in this order:
   1. `breaking-change`
   2. `response-schema`
   3. `semver-discipline`
   4. `deprecation-policy`
3. Fix the order with drag and drop or ↑/↓. The order of the `### Skill:` blocks in the prompt follows it.
4. The header shows **4 of N enabled**.

A skill reaches the prompt only when **both** the skill (the global switch on `/skills`)
and the link (the checkbox on the agent's Skills tab) are enabled.

## 3. Control experiment

Goal: show that the skills change what the agent finds, and that the trace proves
which skills were in the prompt.

**The PR.** Use the blog/comments PR that is already imported. It moves comments into
their own module and breaks the old contract in several ways:
- it removes `POST /api/blog/add-comment` and `POST /api/blog/comments` (`server/src/routes/blogRoutes.js`);
- it adds `/api/comment/add` and `/api/comment/blog/:blogId` instead;
- it changes the admin comment routes and their response shape (`server/src/routes/adminRoutes.js`);
- it removes or renames methods in `client/src/api/commentApi.js`, where `submitComment` sends `comment` while the server reads `content`.

None of these changes come with a deprecation step or a version bump.

**Run A, skills off.**
1. On the agent's Skills tab, uncheck all four links.
2. Open the PR and run **API Contract Reviewer** only.
3. Open the run trace → **Prompt assembly**. There is no Skills block, and the user
   message has no `## Skills / rules` section.
4. Write down the findings.

**Run B, skills on.**
1. Check all four links again.
2. Run API Contract Reviewer again on the same PR.
3. Open the run trace → **Prompt assembly** → **Skills**. It shows four `### Skill:` blocks in
   the linked order, the list `name · vN · tokens`, and **+N tokens** for the whole block.

**Expected outcome.**
- Run A: the agent catches the obvious mismatch (`comment` vs `content` in
  `commentApi.submitComment`) and little else. Removed routes may go unremarked.
- Run B: findings anchored on the server routes and the client API, for:
  - the removed blog comment routes with no alias (`breaking-change`, CRITICAL);
  - the changed admin routes and response shape (`response-schema`, CRITICAL);
  - the `comment` / `content` key mismatch (`response-schema`, CRITICAL);
  - the removed client methods (`breaking-change`);
  - no deprecation step for the old routes (`deprecation-policy`, WARNING);
  - no major bump or BREAKING note (`semver-discipline`, WARNING, at most once).
- Watch for noise. Deleted UI components, hooks or admin pages are **not** API
  contracts, and both the prompt and the skills say so. A finding on them is a
  false positive worth noting.

## Results

| Run | Skills enabled | Skills tokens | Findings (severity · title) | Verdict | Cost |
|---|---|---|---|---|---|
| A | none | — | | | |
| B | all 4 | | | | |

Notes (what the skills added, false positives, duplicates):

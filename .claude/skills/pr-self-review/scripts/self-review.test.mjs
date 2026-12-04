// node --test .claude/skills/pr-self-review/scripts/self-review.test.mjs
// Hermetic: each test builds a throwaway git repo with a tiny skill map; no LLM, no toolchain.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { GATED, globToRegExp, parseHunks } from "./self-review.mjs";

test("gate matches real commands, not mentions", () => {
  for (const c of ["gh pr create --fill", "git push", "cd x && git push origin HEAD", "FOO=1 git push", "git -C repo push", "x; gh pr merge 3", "echo $(git push)"])
    assert.ok(GATED.test(c), c);
  for (const c of ["git status", "echo 'run git push later'", "perl -pe 's/a/`git push`/'", "git log --grep push", "gh pr view"])
    assert.ok(!GATED.test(c), c);
});

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "self-review.mjs");

function repo() {
  const root = mkdtempSync(join(tmpdir(), "self-review-"));
  const sh = (cmd, ...args) => spawnSync(cmd, args, { cwd: root, encoding: "utf8" });
  const write = (p, s) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), s); };
  sh("git", "init", "-q", "-b", "main");
  sh("git", "config", "user.email", "t@t"); sh("git", "config", "user.name", "tester");
  write(".gitignore", ".devdigest/self-review/\n");
  write(".claude/skills/ui/SKILL.md", "---\nname: ui\n---\n");
  write(".claude/skills/backend/SKILL.md", "---\nname: backend\n---\n");
  write("map.json", JSON.stringify({
    excludeFiles: ["map.json", ".claude/**"], excludedSkills: {},
    routes: [{ skill: "ui", paths: ["client/**/*.tsx"] }, { skill: "backend", paths: ["server/src/**/*.ts"] }],
  }));
  write("server/src/db/migrations/0001_init.sql", "create table a();\n");
  write("server/src/app.ts", "export const a = 1;\n");
  sh("git", "add", "-A"); sh("git", "commit", "-qm", "init");
  const run = (...args) => spawnSync("node", [SCRIPT, ...args], { cwd: root, encoding: "utf8", env: { ...process.env, SELF_REVIEW_MAP: join(root, "map.json") } });
  const findings = (id, list) => write(`.devdigest/self-review/run/findings/${id}.json`, JSON.stringify({ findings: list }));
  const plan = () => JSON.parse(readFileSync(join(root, ".devdigest/self-review/run/plan.json"), "utf8"));
  return { root, sh, write, run, findings, plan };
}

test("glob and hunk helpers", () => {
  assert.ok(globToRegExp("client/**/*.{ts,tsx}").test("client/src/a/B.tsx"));
  assert.ok(globToRegExp("client/**/*.{ts,tsx}").test("client/x.ts"));
  assert.ok(!globToRegExp("client/src/*.ts").test("client/src/a/b.ts"));
  const h = parseHunks("@@ -1,2 +1,3 @@\n a\n+b\n c\n@@ -10 +11,2 @@\n-x\n+y\n+z");
  assert.deepEqual(h.flatMap((x) => x.added.map((a) => a.line)), [2, 11, 12]);
});

test("routes UI and backend files to their skills; unmapped skill fails", () => {
  const r = repo();
  r.write("client/src/A.tsx", "export const A = () => null;\n");
  r.write("server/src/app.ts", "export const a = 2;\n");
  assert.equal(r.run("collect").status, 0);
  assert.deepEqual(r.plan().batches.map((b) => [b.skill, b.files]).sort(), [["backend", ["server/src/app.ts"]], ["ui", ["client/src/A.tsx"]]]);
  r.write(".claude/skills/new-one/SKILL.md", "---\nname: new-one\n---\n");
  const res = r.run("collect");
  assert.equal(res.status, 2);
  assert.match(res.stderr, /new-one/);
});

test("critical blocks, hook denies, change makes verdict stale, override opens", () => {
  const r = repo();
  r.write("server/src/app.ts", "export const a = 2;\nexport const b = 3;\n");
  r.run("collect"); r.run("checks", "--no-toolchain");
  r.findings(r.plan().batches[0].id, [{ severity: "critical", file: "server/src/app.ts", line: 2, title: "bad", confidence: "high" }]);
  assert.match(r.run("verdict").stdout, /BLOCK/);
  assert.equal(r.run("gate").status, 1);

  const hook = spawnSync("node", [SCRIPT, "hook"], { cwd: r.root, encoding: "utf8", input: JSON.stringify({ cwd: r.root, tool_input: { command: "gh pr create --fill" } }) });
  assert.equal(JSON.parse(hook.stdout).hookSpecificOutput.permissionDecision, "deny");
  const other = spawnSync("node", [SCRIPT, "hook"], { cwd: r.root, encoding: "utf8", input: JSON.stringify({ cwd: r.root, tool_input: { command: "git status" } }) });
  assert.equal(other.stdout, "");

  assert.equal(r.run("override", "short").status, 2);
  assert.equal(r.run("override", "known false positive, tracked in issue 12").status, 0);
  assert.equal(r.run("gate").status, 0);
  r.sh("git", "add", "-A"); r.sh("git", "commit", "-qm", "wip");          // committing keeps the verdict
  assert.equal(r.run("gate").status, 0);
  r.write("server/src/app.ts", "export const a = 3;\n");                    // editing makes it stale
  assert.equal(r.run("gate").status, 1);
});

test("findings outside changed lines are dropped; minor-only passes", () => {
  const r = repo();
  const body = Array.from({ length: 30 }, (_, i) => `export const v${i} = ${i};`);
  r.write("server/src/app.ts", body.join("\n") + "\n");
  r.sh("git", "add", "-A"); r.sh("git", "commit", "-qm", "long file");
  body[29] = "export const v29 = 99;";
  r.write("server/src/app.ts", body.join("\n") + "\n");
  r.run("collect"); r.run("checks", "--no-toolchain");
  r.findings(r.plan().batches[0].id, [
    { severity: "critical", file: "server/src/app.ts", line: 1, title: "old code" },
    { severity: "minor", file: "server/src/app.ts", line: 30, title: "nit" },
  ]);
  // only line 30 changed (hunk 27-30): the critical on untouched line 1 is dropped
  const out = r.run("verdict").stdout;
  assert.match(out, /PASS/);
  assert.match(out, /1 finding\(s\) dropped/);
});

test("missing batch output stops the verdict", () => {
  const r = repo();
  r.write("server/src/app.ts", "export const a = 5;\n");
  r.run("collect"); r.run("checks", "--no-toolchain");
  const v = r.run("verdict");
  assert.equal(v.status, 1);
  assert.match(v.stderr, /missing/);
});

test("editing an existing migration is critical; adding one with an append-only journal is not", () => {
  const r = repo();
  r.write("server/src/db/migrations/meta/_journal.json", '{"entries":[{"idx":0}]}\n'.replace("[{", "[\n{").replace("}]", "}\n]"));
  r.sh("git", "add", "-A"); r.sh("git", "commit", "-qm", "journal");
  r.write("server/src/db/migrations/0002_next.sql", "alter table a add b int;\n");
  r.write("server/src/db/migrations/meta/_journal.json", '{"entries":[\n{"idx":0},\n{"idx":1}\n]}\n');
  r.run("collect"); r.run("checks", "--no-toolchain");
  let checks = JSON.parse(readFileSync(join(r.root, ".devdigest/self-review/run/checks.json"), "utf8"));
  assert.equal(checks.findings.length, 0);

  r.write("server/src/db/migrations/0001_init.sql", "create table a(x int);\n");
  r.run("collect"); r.run("checks", "--no-toolchain");
  checks = JSON.parse(readFileSync(join(r.root, ".devdigest/self-review/run/checks.json"), "utf8"));
  assert.deepEqual(checks.findings.map((f) => [f.severity, f.rule]), [["critical", "do-not-touch/migrations"]]);
});

// DRY-RUN: створено як тестовий прогін агента test-writer (docs/plans/2026-11-29-review-test-doc-agents.md, крок 11.2), не як частина реальної фічі.
import { describe, expect, it } from "vitest";
import { githubBlobUrl, githubPrUrl } from "./github-urls";

describe("githubPrUrl", () => {
  it("builds the pull request URL from repo full name and number", () => {
    expect(githubPrUrl("acme/payments-api", 482)).toBe(
      "https://github.com/acme/payments-api/pull/482",
    );
  });
});

describe("githubBlobUrl", () => {
  const repo = "acme/payments-api";
  const sha = "abc123";

  it("pins the file to the sha and anchors a single line", () => {
    expect(githubBlobUrl(repo, sha, "src/app.ts", 10)).toBe(
      "https://github.com/acme/payments-api/blob/abc123/src/app.ts#L10",
    );
  });

  it("anchors a line range, collapsing it when start equals end", () => {
    expect(githubBlobUrl(repo, sha, "src/app.ts", 10, 20)).toBe(
      "https://github.com/acme/payments-api/blob/abc123/src/app.ts#L10-L20",
    );
    expect(githubBlobUrl(repo, sha, "src/app.ts", 10, 10)).toBe(
      "https://github.com/acme/payments-api/blob/abc123/src/app.ts#L10",
    );
  });

  it("omits the anchor without a line and encodes path segments but keeps slashes", () => {
    expect(githubBlobUrl(repo, sha, "src/my file#1.ts")).toBe(
      "https://github.com/acme/payments-api/blob/abc123/src/my%20file%231.ts",
    );
  });
});

import { it, expect } from "vitest";
import { githubPrUrl, githubBlobUrl } from "./github-urls";

it("keeps GitHub links and line anchors", () => {
  expect(githubPrUrl("team/demo", 7)).toBe("https://github.com/team/demo/pull/7");
  expect(githubBlobUrl("team/demo", "abc", "a b.ts", 3, 6)).toBe("https://github.com/team/demo/blob/abc/a%20b.ts#L3-L6");
});

it("preserves GitLab port, installation path and subgroups", () => {
  const url = "https://code.example:8443/lab/group/sub/repo";
  expect(githubPrUrl(url, 7)).toBe(url + "/-/merge_requests/7");
  expect(githubBlobUrl(url, "abc", "src/a b.ts", 3, 6)).toBe(url + "/-/blob/abc/src/a%20b.ts#L3-6");
});

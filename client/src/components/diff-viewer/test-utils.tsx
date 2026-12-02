/* Shared test fixtures for the diff-viewer tests. */
import React from "react";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { vi } from "vitest";
import shell from "../../../messages/en/shell.json";
import type { PrFile, PrReviewComment } from "@/lib/types";
import type { DiffCommentApi } from "./comments";

export { shell };

export function renderWithIntl(ui: React.ReactElement) {
  return render(ui, {
    wrapper: ({ children }) => (
      <NextIntlClientProvider locale="en" messages={{ shell }}>
        {children}
      </NextIntlClientProvider>
    ),
  });
}

/** Hunk `@@ -10,3 +10,3 @@`: ctx(10/10), del(old 11), add(new 11), ctx(12/12). */
export const PATCH = ["@@ -10,3 +10,3 @@", " keep", "-removed", "+added", " tail"].join("\n");

export function makeFile(over: Partial<PrFile> = {}): PrFile {
  return { path: "src/a.ts", additions: 1, deletions: 1, patch: PATCH, ...over };
}

export function makeComment(over: Partial<PrReviewComment> = {}): PrReviewComment {
  return {
    id: 1,
    path: "src/a.ts",
    line: 11,
    original_line: 11,
    side: "RIGHT",
    body: "root comment",
    user: "octo",
    created_at: "2026-01-01T00:00:00Z",
    html_url: "https://github.com/x/y/pull/1#c1",
    in_reply_to_id: null,
    is_outdated: false,
    ...over,
  };
}

export function makeApi(over: Partial<DiffCommentApi> = {}): DiffCommentApi {
  return {
    comments: [],
    canComment: true,
    showComments: true,
    posting: false,
    onSubmit: vi.fn().mockResolvedValue(undefined),
    ...over,
  };
}

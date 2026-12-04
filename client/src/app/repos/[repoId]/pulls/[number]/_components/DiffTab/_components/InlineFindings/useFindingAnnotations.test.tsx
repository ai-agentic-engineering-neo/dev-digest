import React from "react";
import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import type { PrFile } from "@/lib/types";
import prReview from "../../../../../../../../../../messages/en/prReview.json";
import { useFindingAnnotations } from "./useFindingAnnotations";

const PATCH = ["@@ -10,2 +10,3 @@", " keep", "+added", " tail"].join("\n");
const FILE: PrFile = { path: "src/a.ts", additions: 1, deletions: 0, patch: PATCH };
const OTHER: PrFile = { path: "src/b.ts", additions: 1, deletions: 0, patch: PATCH };
const ROW = { kind: "add" as const, text: "added", newNo: 11 };

const finding = (over: Partial<FindingRecord>): FindingRecord =>
  ({ id: "f", severity: "WARNING", file: "src/a.ts", start_line: 11, accepted_at: null, dismissed_at: null, ...over }) as FindingRecord;

function annotations(findings: FindingRecord[], closed: string[] = [], openPaths: string[] = []) {
  const { result } = renderHook(
    () =>
      useFindingAnnotations({
        findings,
        openPaths: new Set(openPaths),
        closedIds: new Set(closed),
        onClose: () => {},
        prId: "p1",
        repoFullName: null,
        headSha: "sha",
      }),
    {
      wrapper: ({ children }) => (
        <NextIntlClientProvider locale="en" messages={{ prReview }}>
          {children}
        </NextIntlClientProvider>
      ),
    },
  );
  return result.current;
}

describe("useFindingAnnotations", () => {
  it("the row's tone is the most severe finding on it, and stays after its cards are closed (×)", () => {
    const list = [finding({ id: "w" }), finding({ id: "c", severity: "CRITICAL" })];
    const a = annotations(list).annotationsFor(FILE)!;
    expect(a.lineTone!(ROW)).toBe("CRITICAL");
    expect(a.afterLine!(ROW)).not.toBeNull();

    const closed = annotations(list, ["w", "c"]).annotationsFor(FILE)!;
    expect(closed.afterLine!(ROW)).toBeNull();
    expect(closed.lineTone!(ROW)).toBe("CRITICAL");
  });

  it("no slots for a file without findings; closed unmatched findings drop the end-of-file list", () => {
    const unmatched = finding({ id: "u", start_line: 999 });
    const hook = annotations([unmatched], ["u"]);
    expect(hook.annotationsFor(OTHER)).toBeUndefined();
    expect(hook.annotationsFor(FILE)!.bottom).toBeUndefined();
    expect(annotations([unmatched]).annotationsFor(FILE)!.bottom).toBeDefined();
  });

  it("the file dot follows openPaths only", () => {
    const hook = annotations([finding({})], [], ["src/a.ts"]);
    expect(hook.headerExtraFor(FILE)).not.toBeNull();
    expect(hook.headerExtraFor(OTHER)).toBeNull();
  });
});

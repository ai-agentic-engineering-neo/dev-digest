/* ExpectedOutput — the expected-output JSON textarea with its validity line
   and the "Finding skeleton" button. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Textarea } from "@devdigest/ui";
import type { EvalExpectation } from "@devdigest/shared";
import { EXPECTED_ROWS } from "./constants";
import { appendSkeleton, type ParsedExpectations } from "./helpers";
import { s } from "./styles";

export function ExpectedOutput({
  value,
  parsed,
  skeleton,
  error,
  onChange,
}: {
  value: string;
  parsed: ParsedExpectations;
  skeleton: EvalExpectation | null;
  error: string | undefined;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("eval");

  return (
    <div>
      <div style={s.expectedHead}>
        <label htmlFor="eval-expected" style={s.label}>
          {t("caseEditor.expectedLabel")}
        </label>
        <span style={parsed.ok ? s.ok : s.bad}>
          {parsed.ok ? t("caseEditor.validJson") : parsed.kind === "json" ? t("caseEditor.invalidJson") : parsed.message}
        </span>
        <span style={s.expectedSpacer} />
        <Button kind="ghost" size="sm" icon="Plus" disabled={!skeleton} onClick={() => skeleton && onChange(appendSkeleton(value, skeleton))}>
          {t("caseEditor.skeleton")}
        </Button>
      </div>
      <Textarea id="eval-expected" mono rows={EXPECTED_ROWS} value={value} onChange={onChange} />
      {error && (
        <p role="alert" style={s.error}>
          {error}
        </p>
      )}
    </div>
  );
}

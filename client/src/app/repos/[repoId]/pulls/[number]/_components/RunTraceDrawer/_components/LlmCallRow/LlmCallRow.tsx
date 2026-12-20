/* LlmCallRow — one model call attempt in the Model calls section: its metadata
   and the model's reasoning (copy + fullscreen search via PromptBlock). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { LlmCall } from "@devdigest/shared";
import { s } from "../../styles";
import { PromptBlock } from "../PromptBlock";

export function LlmCallRow({ call }: { call: LlmCall }) {
  const t = useTranslations("runs");
  const meta = [
    `${t("trace.llm.finish")}: ${call.finish_reason ?? "—"}`,
    `${call.tokens_in}→${call.tokens_out} tok`,
    call.reasoning_tokens != null ? t("trace.llm.reasoningTokens", { count: call.reasoning_tokens }) : null,
    call.generation_id ?? null,
    call.parsed ? null : t("trace.llm.failedSchema"),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div style={s.toolRow}>
      <div style={s.toolHead}>
        <span className="mono" style={s.toolName}>
          {call.chunk}
          <span style={s.toolArgs}> · {t("trace.llm.attempt", { n: call.attempt })}</span>
        </span>
        <span className="mono" style={s.toolMeta}>
          {meta}
        </span>
      </div>
      {call.reasoning ? (
        <PromptBlock label={t("trace.llm.reasoning")} text={call.reasoning} color="var(--accent)" />
      ) : (
        <div style={s.noToolCalls}>
          {call.reasoning_hidden ? t("trace.llm.reasoningHidden") : t("trace.llm.noReasoning")}
        </div>
      )}
    </div>
  );
}

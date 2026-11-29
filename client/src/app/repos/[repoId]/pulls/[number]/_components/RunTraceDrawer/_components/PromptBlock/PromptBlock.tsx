/* PromptBlock — one labelled prompt segment. Clicking the row (or «expand») opens the searchable
   dialog; the row also copies the block. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, Modal } from "@devdigest/ui";
import { DIALOG_WIDTH } from "../../constants";
import { s } from "../../styles";
import { PromptModalBody } from "../PromptModalBody";

export function PromptBlock({
  label,
  text,
  color,
  meta,
}: {
  label: string;
  text: string;
  color: string;
  /** Short note shown after the label (e.g. the block's token count). */
  meta?: string;
}) {
  const t = useTranslations("runs");
  const [open, setOpen] = React.useState(false);
  const [hover, setHover] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(text || "");
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };
  return (
    <>
      <div
        onClick={() => setOpen(true)}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        style={s.promptRow(hover)}
      >
        <span style={s.promptDot(color)} />
        <span style={s.promptTitle}>
          <span style={s.promptLabel}>{label}</span>
          {meta && (
            <span className="tnum" style={s.promptMeta}>
              {meta}
            </span>
          )}
        </span>
        <button
          type="button"
          title={t("trace.prompt.copyBlock")}
          aria-label={t("trace.prompt.copyBlock")}
          onClick={(e) => {
            e.stopPropagation();
            copy();
          }}
          style={s.promptCopy}
        >
          {copied ? <Icon.Check size={13} /> : <Icon.Copy size={13} />}
        </button>
        {/* The keyboard way in: its click bubbles to the row. */}
        <button type="button" aria-label={t("trace.prompt.expandBlock", { label })} style={s.promptExpand(hover)}>
          <Icon.ExternalLink size={12} />
          {t("trace.prompt.expand")}
        </button>
      </div>
      {/* A sibling of the row: clicks inside the dialog must not reach the row and reopen it. */}
      {open && (
        <Modal width={DIALOG_WIDTH} title={label} onClose={() => setOpen(false)}>
          <PromptModalBody text={text} copied={copied} onCopy={copy} />
        </Modal>
      )}
    </>
  );
}

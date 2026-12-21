/* SkillBodyEditor — the skill body as a code editor, as in the design's
   CodeEditor: a file bar (name.md, "unsaved", token count), line numbers and
   Markdown headings in the accent color. A transparent textarea sits on top of
   the colored copy, so the text stays a plain, fully editable textarea.
   Read-only (the import preview) renders only the colored copy, scrollable. */
"use client";

import { useRef, type ChangeEvent, type UIEvent } from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import { estimateTokens } from "@/domains/skills/utils";

/** Line-number column (40px) plus the gap before the text (14px), as in the design. */
const GUTTER_WIDTH = 54;
const LINE_HEIGHT = "21px";
const DEFAULT_HEIGHT = 460;

/** Both layers share these, so the text wraps at the same place in each. Editable, both
    always show a scrollbar, so the two text columns keep the same width. */
const TEXT_LAYER_CLASS = "mono absolute inset-0 py-2.5 pr-3.5 text-[12.5px]";

interface ISkillBodyEditorProps {
  value: string;
  /** Required unless `isReadOnly`. */
  onChange?: (value: string) => void;
  fileName: string;
  isUnsaved?: boolean;
  placeholder?: string;
  isInvalid?: boolean;
  /** Id of the element that describes the textarea, e.g. its error message. */
  ariaDescribedBy?: string;
  height?: number;
  /** Show the body without a textarea, e.g. to review an import before saving it. */
  isReadOnly?: boolean;
}

function getLineClassName(line: string): string {
  if (line.startsWith("#")) {
    return "font-semibold text-accent-text";
  }

  if (line.startsWith("-") || /^\d+\./.test(line)) {
    return "text-text-secondary";
  }

  return "text-text-primary";
}

export function SkillBodyEditor({
  value,
  onChange,
  fileName,
  isUnsaved = false,
  placeholder,
  isInvalid = false,
  ariaDescribedBy,
  height = DEFAULT_HEIGHT,
  isReadOnly = false,
}: ISkillBodyEditorProps) {
  const t = useTranslations("skills");
  const highlightRef = useRef<HTMLDivElement>(null);

  const lines = value.split("\n");
  const tokenCount = estimateTokens(value).toLocaleString("en-US");

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    onChange?.(event.target.value);
  };

  const handleScroll = (event: UIEvent<HTMLTextAreaElement>) => {
    if (highlightRef.current) {
      highlightRef.current.scrollTop = event.currentTarget.scrollTop;
    }
  };

  return (
    <div
      className={`flex flex-col overflow-hidden rounded-lg border bg-bg-surface ${
        isInvalid ? "border-crit" : "border-border-strong"
      }`}
      style={{ height }}
    >
      <div className="flex items-center gap-2 border-b border-border px-3.5 py-[9px]">
        <Icon.FileText size={14} className="text-text-muted" />
        <span className="mono truncate text-[12.5px] font-semibold">{fileName}</span>
        {isUnsaved && <Badge color="var(--text-muted)">{t("editor.unsaved")}</Badge>}
        <span className="mono ml-auto shrink-0 text-[11px] text-text-muted">
          {t("form.tokens", { count: tokenCount })}
        </span>
      </div>

      <div className="relative min-h-0 flex-1">
        <div
          ref={highlightRef}
          aria-hidden={isReadOnly ? undefined : "true"}
          data-testid="skill-body-highlight"
          className={`${TEXT_LAYER_CLASS} ${isReadOnly ? "overflow-y-auto" : "pointer-events-none overflow-y-scroll"}`}
          style={{ lineHeight: LINE_HEIGHT }}
        >
          {lines.map((line, index) => {
            return (
              <div key={index} className="flex">
                <span
                  className="tnum shrink-0 select-none pr-3.5 text-right text-text-muted"
                  style={{ width: GUTTER_WIDTH }}
                >
                  {index + 1}
                </span>
                <span className={`min-w-0 flex-1 whitespace-pre-wrap break-words ${getLineClassName(line)}`}>
                  {line || " "}
                </span>
              </div>
            );
          })}
        </div>

        {!isReadOnly && (
          <textarea
            value={value}
            onChange={handleChange}
            onScroll={handleScroll}
            placeholder={placeholder}
            aria-label={t("form.body")}
            aria-invalid={isInvalid}
            aria-describedby={ariaDescribedBy}
            spellCheck={false}
            className={`${TEXT_LAYER_CLASS} overflow-y-scroll resize-none whitespace-pre-wrap break-words border-none bg-transparent text-transparent caret-text-primary outline-none placeholder:text-text-muted`}
            style={{ lineHeight: LINE_HEIGHT, paddingLeft: GUTTER_WIDTH }}
          />
        )}
      </div>
    </div>
  );
}

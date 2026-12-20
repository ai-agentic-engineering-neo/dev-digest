/* ConfigureStep — step 3: which PR events trigger the workflow, how results are posted,
   and how to make findings block a merge. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { CiPostAs, CiTrigger } from "@devdigest/shared";
import { s } from "./styles";

export function ConfigureStep({
  triggerOptions,
  triggers,
  postAsOptions,
  postAs,
  onToggleTrigger,
  onPostAs,
}: {
  triggerOptions: readonly CiTrigger[];
  triggers: readonly CiTrigger[];
  postAsOptions: readonly { value: CiPostAs; recommended: boolean }[];
  postAs: CiPostAs;
  onToggleTrigger: (t: CiTrigger) => void;
  onPostAs: (p: CiPostAs) => void;
}) {
  const t = useTranslations("ci.exportWizard.configure");
  return (
    <>
      <div>
        <div style={s.label}>{t("triggerLabel")}</div>
        <div style={s.triggers}>
          {triggerOptions.map((tr) => (
            <button
              key={tr}
              type="button"
              className="mono"
              aria-pressed={triggers.includes(tr)}
              style={s.trigger(triggers.includes(tr))}
              onClick={() => onToggleTrigger(tr)}
            >
              {t(`trigger.${tr}`)}
            </button>
          ))}
        </div>
      </div>
      <div>
        <div id="ci-post-as-label" style={s.label}>
          {t("postResultsLabel")}
        </div>
        <div role="radiogroup" aria-labelledby="ci-post-as-label" style={s.radios}>
          {postAsOptions.map((o) => (
            <div key={o.value}>
              <label style={s.radio}>
                <input type="radio" name="ci-post-as" checked={postAs === o.value} onChange={() => onPostAs(o.value)} />
                {t(`postAs.${o.value}`)}
                {o.recommended && <Badge>{t("recommended")}</Badge>}
              </label>
              {o.value === "github_review" && <p style={s.hint}>{t("reviewHint")}</p>}
            </div>
          ))}
        </div>
      </div>
      <div style={s.block}>
        <div style={s.blockTitle}>{t("blockMergeTitle")}</div>
        {t("blockMergeDesc")}
      </div>
    </>
  );
}

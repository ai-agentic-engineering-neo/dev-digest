/* PrBriefCard — the PR Brief section of the Overview tab, laid out as in the
   design: the verdict banner or summary on top (or the "No brief yet" card),
   then the Intent card with the brief's risk areas beside the Blast radius
   card, then the review reading order. Reads the stored brief; generating is
   an explicit click. Model text is rendered as plain text only. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, Card, Icon, SectionLabel, Skeleton } from "@devdigest/ui";
import type { PrBrief, ReviewRecord } from "@devdigest/shared";
import { useGenerateBrief, usePrBrief } from "@/lib/hooks/brief";
import { usePrReviews } from "@/lib/hooks/reviews";
import { VerdictBanner } from "../../../VerdictBanner";
import { SETTINGS_MODELS_HREF, SKELETON_WIDTHS } from "./constants";
import { blockerCount, briefErrorKind, contentKeys, missingNotes, newestVerdictReview } from "./helpers";
import { RiskAreas } from "./_components/RiskAreas";
import { ReviewFocus } from "./_components/ReviewFocus";
import { contentFor, s } from "./styles";

interface PrBriefCardProps {
  prId: string;
  onOpenFile: (file: string, line: number | null) => void;
  /** Renders the Intent card; it gets the brief's risk areas to show inside it (null without a brief). */
  renderIntent?: (riskAreas: React.ReactNode) => React.ReactNode;
  /** The Blast radius card, shown beside the Intent card. */
  blast?: React.ReactNode;
}

export function PrBriefCard({ prId, onOpenFile, renderIntent, blast }: PrBriefCardProps) {
  const t = useTranslations("brief");
  const { data } = usePrBrief(prId);
  const verdictReview = newestVerdictReview(usePrReviews(prId).data);
  const generate = useGenerateBrief(prId);
  const brief = data?.brief ?? null;
  const pending = generate.isPending;

  // Focus goes back to Generate / Refresh once a generation ends.
  const actionRef = React.useRef<HTMLSpanElement>(null);
  const wasPending = React.useRef(false);
  React.useEffect(() => {
    if (wasPending.current && !pending) actionRef.current?.querySelector("button")?.focus();
    wasPending.current = pending;
  }, [pending]);

  const run = () => generate.mutate();
  const riskAreas = brief ? <RiskAreas key={brief.generated_at} risks={brief.risks} onOpenFile={onOpenFile} /> : null;

  return (
    <section style={s.section}>
      <SectionLabel
        icon="FileText"
        right={
          brief ? (
            <span ref={actionRef} style={s.actions}>
              {data?.stale && <span style={s.muted}>{t("card.stale")}</span>}
              {pending && <span style={s.muted}>{t("card.generating")}</span>}
              <Button size="sm" icon="RefreshCw" disabled={pending} onClick={run}>
                {t("card.refresh")}
              </Button>
            </span>
          ) : undefined
        }
      >
        {t("card.title")}
      </SectionLabel>

      {brief && (
        <div style={contentFor(pending)}>
          <BriefTop brief={brief} verdictReview={verdictReview} />
        </div>
      )}
      {!brief && pending && (
        <Card pad>
          <div style={s.body}>
            <span style={s.actions}>
              <Button kind="primary" icon="FileText" disabled>
                {t("card.generate")}
              </Button>
              <span style={s.muted}>{t("card.generating")}</span>
            </span>
            {SKELETON_WIDTHS.map((w) => (
              <Skeleton key={w} width={w} />
            ))}
          </div>
        </Card>
      )}
      {!brief && !pending && (
        <Card pad>
          <div style={s.empty}>
            <span style={s.emptyIcon}>
              <Icon.FileText size={24} />
            </span>
            <span style={s.emptyTitle}>{t("card.empty")}</span>
            <p style={s.emptyBody}>{t("card.emptyBody")}</p>
            <span ref={actionRef}>
              <Button kind="primary" icon="FileText" onClick={run}>
                {t("card.generate")}
              </Button>
            </span>
          </div>
        </Card>
      )}

      {generate.isError && (
        <div role="alert" style={s.alert}>
          {briefErrorKind(generate.error) === "not_configured" ? (
            <>
              <span>{t("card.notConfigured")}</span>
              <Link href={SETTINGS_MODELS_HREF} style={s.link}>
                {t("card.notConfiguredLink")}
              </Link>
            </>
          ) : (
            <>
              <span>{t("card.error", { reason: generate.error.message })}</span>
              <Button size="sm" onClick={run}>
                {t("card.retry")}
              </Button>
            </>
          )}
        </div>
      )}

      {(renderIntent || blast || riskAreas) && (
        <div style={s.cards}>
          {renderIntent ? renderIntent(riskAreas) : riskAreas && <Card pad>{riskAreas}</Card>}
          {blast}
        </div>
      )}

      {brief && <ReviewFocus items={brief.review_focus} onOpenFile={onOpenFile} />}
    </section>
  );
}

/** The top of a brief: the newest review's verdict with the brief's summary, or the summary alone; then what was missing or trimmed. */
function BriefTop({ brief, verdictReview }: { brief: PrBrief; verdictReview: ReviewRecord | null }) {
  const t = useTranslations("brief");
  const notes = missingNotes(brief.missing, brief.trimmed);
  const noteKeys = contentKeys(notes.map((n) => `${n.key}:${JSON.stringify(n.values)}`));
  return (
    <>
      {verdictReview?.verdict ? (
        <VerdictBanner
          verdict={verdictReview.verdict}
          summary={brief.summary}
          score={verdictReview.score}
          findingsCount={verdictReview.findings.length}
          blockers={blockerCount(verdictReview.findings)}
        />
      ) : (
        <Card pad>
          <p style={s.summary}>{brief.summary}</p>
        </Card>
      )}
      {notes.length > 0 && (
        <ul style={s.notes}>
          {notes.map((n, i) => (
            <li key={noteKeys[i]} style={s.muted}>
              {t(n.key, n.values)}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

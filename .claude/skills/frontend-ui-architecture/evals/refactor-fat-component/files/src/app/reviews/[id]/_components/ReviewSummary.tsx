"use client";

import { useEffect, useState } from "react";

type Finding = {
  id: string;
  severity: "critical" | "high" | "medium" | "low";
  dismissed: boolean;
  file: string;
  line: number;
  title: string;
  cost_usd?: number | null;
};

type Review = {
  id: string;
  status: "queued" | "running" | "done" | "failed";
  findings: Finding[];
  total_cost_usd: number | null;
  started_at: string;
  finished_at: string | null;
};

export default function ReviewSummary({ reviewId }: { reviewId: string }) {
  const [review, setReview] = useState<Review | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showDismissed, setShowDismissed] = useState(false);
  const [visible, setVisible] = useState<Finding[]>([]);

  useEffect(() => {
    setLoading(true);
    fetch(`${process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:3001"}/reviews/${reviewId}`)
      .then((r) => {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then((data: Review) => setReview(data))
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, [reviewId]);

  useEffect(() => {
    if (!review) return;
    setVisible(review.findings.filter((f) => showDismissed || !f.dismissed));
  }, [review, showDismissed]);

  if (loading) return <div style={{ padding: 24, color: "#888" }}>Loading…</div>;
  if (error || !review) return <div style={{ padding: 24, color: "#e5484d" }}>Failed: {error}</div>;

  const order = { critical: 0, high: 1, medium: 2, low: 3 };
  const sorted = [...visible].sort((a, b) => order[a.severity] - order[b.severity] || a.file.localeCompare(b.file));

  const blocking = review.findings.some(
    (f) => f.severity === "critical" || (f.severity === "high" && !f.dismissed),
  );

  const durationSec = review.finished_at
    ? Math.round((new Date(review.finished_at).getTime() - new Date(review.started_at).getTime()) / 1000)
    : null;

  return (
    <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <h2 style={{ margin: 0 }}>Review {review.id.slice(0, 7)}</h2>
        <span
          style={{
            padding: "2px 8px",
            borderRadius: 6,
            background: review.status === "done" ? "#1f6f43" : review.status === "failed" ? "#7a1f22" : "#444",
          }}
        >
          {review.status}
        </span>
        {blocking && <span style={{ color: "#e5484d", fontWeight: 600 }}>Blocking issues</span>}
      </div>
      <div style={{ color: "#888" }}>
        Cost: {review.total_cost_usd != null ? `$${review.total_cost_usd.toFixed(2)}` : "—"} · Duration:{" "}
        {durationSec == null ? "—" : durationSec > 60 ? `${Math.floor(durationSec / 60)}m ${durationSec % 60}s` : `${durationSec}s`}
      </div>
      <label>
        <input type="checkbox" checked={showDismissed} onChange={(e) => setShowDismissed(e.target.checked)} /> Show
        dismissed
      </label>
      <ul style={{ listStyle: "none", padding: 0 }}>
        {sorted.map((f) => (
          <li key={f.id} style={{ padding: 8, borderBottom: "1px solid #333", opacity: f.dismissed ? 0.5 : 1 }}>
            <span
              style={{
                color: f.severity === "critical" ? "#e5484d" : f.severity === "high" ? "#f76b15" : f.severity === "medium" ? "#ffc53d" : "#888",
                fontWeight: 600,
                marginRight: 8,
              }}
            >
              {f.severity.toUpperCase()}
            </span>
            {f.title} — <code>{f.file}:{f.line}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}

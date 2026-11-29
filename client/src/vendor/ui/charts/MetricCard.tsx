/* MetricCard — KPI tile: big value, signed delta, and an optional Sparkline. */
import React from "react";
import { Icon } from "../icons";
import { Sparkline } from "./Sparkline";

export function MetricCard({
  label,
  value,
  delta,
  color,
  trend,
  suffix,
  deltaGood = "up",
  formatDelta,
}: {
  label: string;
  value: React.ReactNode;
  delta?: number;
  color?: string;
  trend?: number[];
  suffix?: string;
  /** Which direction is an improvement: "up" (default) colours a rise green, "down" a fall. */
  deltaGood?: "up" | "down";
  /** Delta text; receives the signed delta. Default: absolute value with 2 decimals. */
  formatDelta?: (d: number) => string;
}) {
  const up = (delta ?? 0) > 0;
  const flat = delta === 0;
  const good = deltaGood === "up" ? up : !up;
  const dc = flat ? "var(--text-muted)" : good ? "var(--ok)" : "var(--crit)";
  const DeltaIcon = flat ? Icon.Slash : up ? Icon.ArrowUp : Icon.ArrowDown;
  return (
    <div
      style={{
        flex: 1,
        background: "var(--bg-elevated)",
        border: "1px solid var(--border)",
        borderRadius: 9,
        padding: 18,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: "var(--text-muted)",
            letterSpacing: "0.03em",
          }}
        >
          {label}
        </span>
        {trend && <Sparkline data={trend} color={color || "var(--accent)"} w={56} h={20} />}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 12 }}>
        <span className="tnum" style={{ fontSize: 32, fontWeight: 700, letterSpacing: "-0.02em" }}>
          {value}
          {suffix && <span style={{ fontSize: 18, color: "var(--text-muted)" }}>{suffix}</span>}
        </span>
        {delta != null && (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 2,
              fontSize: 13,
              fontWeight: 600,
              color: dc,
            }}
          >
            <DeltaIcon size={12} />
            <span className="tnum">{formatDelta ? formatDelta(delta) : Math.abs(delta).toFixed(2)}</span>
          </span>
        )}
      </div>
    </div>
  );
}

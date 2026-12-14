/* toast.tsx — A6 cross-cutting: system-level notifications.
   Error UX taxonomy: system errors → toast (here); form errors → inline;
   critical → full-screen (ErrorState fullScreen). */
"use client";

import React from "react";

type ToastKind = "success" | "error" | "info";
export interface ToastOptions {
  /** Muted second line under the message. */
  detail?: string;
  /** Buttons; a click runs `onClick` and dismisses the toast. */
  actions?: { label: string; onClick: () => void }[];
  /** Auto-dismiss delay. Default 4000 ms, 10000 ms when there are actions. */
  durationMs?: number;
}
interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
  detail?: string;
  actions?: ToastOptions["actions"];
}

const DEFAULT_MS = 4000;
const ACTIONS_MS = 10000;

interface ToastApi {
  toast: (message: string, kind?: ToastKind, opts?: ToastOptions) => void;
  success: (m: string, opts?: ToastOptions) => void;
  error: (m: string, opts?: ToastOptions) => void;
  info: (m: string, opts?: ToastOptions) => void;
}

const ToastCtx = React.createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = React.useContext(ToastCtx);
  if (!ctx) throw new Error("useToast must be used within <ToastProvider>");
  return ctx;
}

/* Module-level bridge so non-React code (e.g. the React Query cache) can raise
   toasts without the hook. The mounted <ToastProvider> registers its pusher. */
type Pusher = (message: string, kind?: ToastKind, opts?: ToastOptions) => void;
let activePusher: Pusher | null = null;
export const notify = {
  toast: (m: string, k?: ToastKind, o?: ToastOptions) => activePusher?.(m, k, o),
  success: (m: string, o?: ToastOptions) => activePusher?.(m, "success", o),
  error: (m: string, o?: ToastOptions) => activePusher?.(m, "error", o),
  info: (m: string, o?: ToastOptions) => activePusher?.(m, "info", o),
};

const COLORS: Record<ToastKind, { bg: string; border: string; icon: string }> = {
  success: { bg: "var(--ok-bg, #052e1c)", border: "var(--ok)", icon: "✓" },
  error: { bg: "var(--crit-bg, #2e0a0a)", border: "var(--crit)", icon: "✕" },
  info: { bg: "var(--bg-elevated)", border: "var(--border-strong)", icon: "ℹ" },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<Toast[]>([]);
  const seq = React.useRef(1);

  const push = React.useCallback((message: string, kind: ToastKind = "info", opts?: ToastOptions) => {
    const id = seq.current++;
    setItems((prev) => [...prev, { id, kind, message, detail: opts?.detail, actions: opts?.actions }]);
    // auto-dismiss: 4s, 10s when there are actions to read and click, or the caller's choice
    const ms = opts?.durationMs ?? (opts?.actions?.length ? ACTIONS_MS : DEFAULT_MS);
    setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), ms);
  }, []);

  const api = React.useMemo<ToastApi>(
    () => ({
      toast: push,
      success: (m, o) => push(m, "success", o),
      error: (m, o) => push(m, "error", o),
      info: (m, o) => push(m, "info", o),
    }),
    [push],
  );

  // Expose this provider's pusher to the module-level `notify` bridge.
  React.useEffect(() => {
    activePusher = push;
    return () => {
      if (activePusher === push) activePusher = null;
    };
  }, [push]);

  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div
        style={{
          position: "fixed",
          bottom: 20,
          right: 20,
          zIndex: 1000,
          display: "flex",
          flexDirection: "column",
          gap: 10,
          maxWidth: 380,
        }}
        role="status"
        aria-live="polite"
      >
        {items.map((t) => {
          const c = COLORS[t.kind];
          return (
            <div
              key={t.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "12px 16px",
                borderRadius: 9,
                background: c.bg,
                border: `1px solid ${c.border}`,
                color: "var(--text-primary)",
                fontSize: 14,
                boxShadow: "0 6px 24px rgba(0,0,0,0.3)",
                animation: "ddToastIn .16s ease-out",
              }}
            >
              <span style={{ color: c.border, fontWeight: 700 }}>{c.icon}</span>
              <span style={{ flex: 1, display: "grid", gap: 4 }}>
                <span>{t.message}</span>
                {t.detail && <span style={{ color: "var(--text-muted)", fontSize: 12 }}>{t.detail}</span>}
                {t.actions && t.actions.length > 0 && (
                  <span style={{ display: "flex", gap: 8, marginTop: 4 }}>
                    {t.actions.map((a) => (
                      <button
                        key={a.label}
                        onClick={() => {
                          a.onClick();
                          setItems((prev) => prev.filter((x) => x.id !== t.id));
                        }}
                        style={{
                          background: "none",
                          border: `1px solid ${c.border}`,
                          borderRadius: 6,
                          color: "var(--text-primary)",
                          cursor: "pointer",
                          fontSize: 12,
                          padding: "3px 10px",
                        }}
                      >
                        {a.label}
                      </button>
                    ))}
                  </span>
                )}
              </span>
              <button
                onClick={() => setItems((prev) => prev.filter((x) => x.id !== t.id))}
                style={{ background: "none", border: "none", color: "var(--text-muted)", cursor: "pointer", fontSize: 16 }}
                aria-label="Dismiss"
              >
                ×
              </button>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}

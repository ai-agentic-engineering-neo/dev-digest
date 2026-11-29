/* ConfirmDialog — reusable confirm/cancel modal built on the vendored Modal.
   Esc and backdrop cancel; focus starts on Cancel. */
"use client";

import React from "react";
import { Modal, Button } from "@devdigest/ui";

export interface ConfirmDialogProps {
  title: string;
  message: React.ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  destructive?: boolean;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive,
  pending,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !pending) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel, pending]);

  return (
    <Modal
      width={440}
      title={title}
      onClose={pending ? undefined : onCancel}
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            disabled={pending}
            style={{
              padding: "7px 13px",
              fontSize: 13,
              borderRadius: 6,
              border: "1px solid var(--border-strong)",
              background: "var(--bg-elevated)",
              color: "var(--text-primary)",
              cursor: pending ? "not-allowed" : "pointer",
              opacity: pending ? 0.6 : 1,
            }}
          >
            {cancelLabel}
          </button>
          <Button
            kind={destructive ? "danger" : "primary"}
            loading={pending}
            onClick={onConfirm}
            style={destructive ? { background: "var(--crit)", color: "#fff", borderColor: "var(--crit)" } : undefined}
          >
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <div style={{ padding: "18px 24px", fontSize: 13.5, lineHeight: 1.5, whiteSpace: "pre-line" }}>{message}</div>
    </Modal>
  );
}

export default ConfirmDialog;

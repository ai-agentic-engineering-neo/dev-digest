import React from "react";

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type=hidden])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]",
]
  .map((selector) => `${selector}:not([tabindex="-1"])`)
  .join(",");

/** Open dialogs, oldest first: only the last one answers the keyboard. */
const openDialogs: HTMLElement[] = [];

const focusables = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));

/**
 * Keyboard behaviour of a modal dialog. On open, focus moves to the first control of the body (a
 * child's `autoFocus` wins), else to the dialog itself, so no button is pre-selected. Tab stays
 * inside, Escape calls `onClose` (the same as the close button), and closing returns the focus to
 * the element that had it before. Returns the ref for the dialog element.
 */
export function useDialogFocus(body: React.RefObject<HTMLElement | null>, onClose?: () => void) {
  const ref = React.useRef<HTMLDivElement>(null);
  // Read during the first render: a child's `autoFocus` moves the focus before effects run.
  const [opener] = React.useState(() => (typeof document === "undefined" ? null : document.activeElement));
  const close = React.useRef(onClose);
  React.useEffect(() => {
    close.current = onClose;
  });

  React.useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    openDialogs.push(dialog);
    if (!dialog.contains(document.activeElement)) {
      const first = body.current ? focusables(body.current)[0] : undefined;
      (first ?? dialog).focus();
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || openDialogs[openDialogs.length - 1] !== dialog) return;
      const target = e.target as Node;
      // Focus on <body> means a focused control went away. Anything else outside the dialog is
      // another overlay (the command palette), which handles its own keys.
      if (target !== document.body && !dialog.contains(target)) return;
      if (e.key === "Escape") {
        if (e.repeat || e.isComposing || !close.current) return;
        e.preventDefault();
        close.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusables(dialog);
      const first = items[0];
      const last = items[items.length - 1];
      const edge = e.shiftKey ? first : last;
      const outside = target === document.body || target === dialog;
      if (!first || !last || outside || target === edge) {
        e.preventDefault();
        ((e.shiftKey ? last : first) ?? dialog).focus();
      }
    };
    document.addEventListener("keydown", onKey);

    return () => {
      document.removeEventListener("keydown", onKey);
      openDialogs.splice(openDialogs.indexOf(dialog), 1);
      const active = document.activeElement;
      // Give the focus back, unless something else outside the dialog has taken it meanwhile.
      const free = !active || active === document.body || dialog.contains(active);
      if (free && opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [body, opener]);

  return ref;
}

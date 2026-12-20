import React from "react";
import { createPortal } from "react-dom";
import { Icon } from "../icons";

type SelectOption = string | { value: string; label: string };
const optValue = (o: SelectOption) => (typeof o === "string" ? o : o.value);
const optLabel = (o: SelectOption) => (typeof o === "string" ? o : o.label);

/** Gap between the trigger and the menu. */
const MENU_GAP = 6;
/** Height of the menu's search row plus the list's padding, added to `maxHeight`. */
const MENU_CHROME_HEIGHT = 56;
/** Above modals and drawers (zIndex 50), so a select inside one still works. */
const MENU_Z_INDEX = 60;

interface IMenuPosition {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  listMaxHeight: number;
}

/**
 * Place the menu under the trigger, or above it when there is more room there.
 * The list shrinks to the room available, so the menu never leaves the window.
 */
function calculateMenuPosition(trigger: DOMRect, maxHeight: number, viewportHeight: number): IMenuPosition {
  const spaceBelow = viewportHeight - trigger.bottom - MENU_GAP;
  const spaceAbove = trigger.top - MENU_GAP;
  const neededHeight = maxHeight + MENU_CHROME_HEIGHT;
  const shouldOpenUp = spaceBelow < neededHeight && spaceAbove > spaceBelow;
  const availableHeight = shouldOpenUp ? spaceAbove : spaceBelow;
  const listMaxHeight = Math.max(80, Math.min(maxHeight, availableHeight - MENU_CHROME_HEIGHT));

  if (shouldOpenUp) {
    return {
      left: trigger.left,
      width: trigger.width,
      bottom: viewportHeight - trigger.top + MENU_GAP,
      listMaxHeight,
    };
  }

  return { left: trigger.left, width: trigger.width, top: trigger.bottom + MENU_GAP, listMaxHeight };
}

/**
 * Searchable single-select — same options API as SelectInput, but with a filter
 * box + keyboard nav, for long lists (e.g. the 300+ OpenRouter models). Filters
 * by value and label; Enter selects, ↑/↓ move, Esc closes.
 *
 * The menu renders in a portal at a fixed position, so a scrolling parent
 * (`overflow: auto`) can't clip it. It closes when the page scrolls or resizes.
 */
export function SearchableSelect({
  value,
  onChange,
  options,
  placeholder = "Search…",
  mono = true,
  maxHeight = 280,
}: {
  value: string;
  onChange?: (v: string) => void;
  options: SelectOption[];
  placeholder?: string;
  mono?: boolean;
  maxHeight?: number;
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [hi, setHi] = React.useState(0);
  const [menuPosition, setMenuPosition] = React.useState<IMenuPosition | null>(null);
  const ref = React.useRef<HTMLDivElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      const isInsideTrigger = ref.current?.contains(target) ?? false;
      const isInsideMenu = menuRef.current?.contains(target) ?? false;

      if (!isInsideTrigger && !isInsideMenu) {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleMouseDown);

    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
    };
  }, []);

  React.useLayoutEffect(() => {
    if (!open || !ref.current) {
      setMenuPosition(null);

      return;
    }

    setMenuPosition(calculateMenuPosition(ref.current.getBoundingClientRect(), maxHeight, window.innerHeight));
  }, [open, maxHeight]);

  React.useEffect(() => {
    if (!open) {
      return;
    }

    const handleScroll = (event: Event) => {
      if (menuRef.current?.contains(event.target as Node)) {
        return;
      }

      setOpen(false);
    };

    const handleResize = () => {
      setOpen(false);
    };

    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleResize);
    };
  }, [open]);

  React.useEffect(() => {
    if (open) {
      setQuery("");
      setHi(0);
    }
  }, [open]);

  // The menu mounts one render after `open`, once its position is measured, so
  // focus the search input only when it exists.
  const isMenuMounted = open && menuPosition !== null;

  React.useEffect(() => {
    if (isMenuMounted) {
      inputRef.current?.focus();
    }
  }, [isMenuMounted]);

  const q = query.trim().toLowerCase();
  const filtered = q
    ? options.filter(
        (o) => optValue(o).toLowerCase().includes(q) || optLabel(o).toLowerCase().includes(q),
      )
    : options;

  const current = options.find((o) => optValue(o) === value);
  const currentLabel = current ? optLabel(current) : value || placeholder;

  const pick = (o: SelectOption) => {
    onChange?.(optValue(o));
    setOpen(false);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHi((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHi((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const o = filtered[hi];
      if (o) pick(o);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <div
        onClick={() => setOpen((o) => !o)}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "10px 12px",
          borderRadius: 7,
          border: "1px solid var(--border-strong)",
          background: "var(--bg-elevated)",
          cursor: "pointer",
        }}
      >
        <span
          className={mono ? "mono" : undefined}
          style={{
            flex: 1,
            fontSize: 14,
            color: current ? "var(--text-primary)" : "var(--text-muted)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {currentLabel}
        </span>
        <Icon.ChevronsUpDown size={14} style={{ color: "var(--text-muted)" }} />
      </div>
      {open && menuPosition && createPortal(
        <div
          ref={menuRef}
          style={{
            position: "fixed",
            top: menuPosition.top,
            bottom: menuPosition.bottom,
            left: menuPosition.left,
            width: menuPosition.width,
            background: "var(--bg-elevated)",
            border: "1px solid var(--border-strong)",
            borderRadius: 9,
            boxShadow: "var(--shadow-modal)",
            zIndex: MENU_Z_INDEX,
            overflow: "hidden",
            animation: "ddpop .12s ease",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "8px 10px",
              borderBottom: "1px solid var(--border)",
            }}
          >
            <Icon.Search size={14} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setHi(0);
              }}
              onKeyDown={onKey}
              placeholder={placeholder}
              className={mono ? "mono" : undefined}
              style={{
                flex: 1,
                fontSize: 14,
                color: "var(--text-primary)",
                background: "transparent",
                border: "none",
                outline: "none",
              }}
            />
          </div>
          <div style={{ maxHeight: menuPosition.listMaxHeight, overflowY: "auto", padding: 6 }}>
            {filtered.length === 0 && (
              <div style={{ padding: "8px 10px", fontSize: 13, color: "var(--text-muted)" }}>
                No matches
              </div>
            )}
            {filtered.map((o, i) => {
              const v = optValue(o);
              const sel = v === value;
              const hot = i === hi;
              return (
                <button
                  key={v}
                  type="button"
                  onMouseEnter={() => setHi(i)}
                  onClick={() => pick(o)}
                  className={mono ? "mono" : undefined}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: 6,
                    border: "none",
                    background: hot ? "var(--bg-hover)" : "transparent",
                    color: "var(--text-primary)",
                    fontSize: 13,
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  <Icon.Check
                    size={13}
                    style={{ color: sel ? "var(--text-primary)" : "transparent", flexShrink: 0 }}
                  />
                  <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {optLabel(o)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

/* ContextDocRow — one row of the Context panel: an attachable document, an
   attached path the listing lost (missing) or a read-only inherited one.
   Repository text (path, title) is rendered only as React text. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Checkbox, Icon, IconBtn } from "@devdigest/ui";
import type { ContextDocument } from "@devdigest/shared";
import { TYPE_BADGE } from "./constants";
import { s } from "./styles";

/** Reorder controls of an attached row. */
export interface RowReorder {
  enabled: boolean;
  dragging: boolean;
  canUp: boolean;
  canDown: boolean;
  onUp: () => void;
  onDown: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDrop: () => void;
}

export type ContextDocRowProps = {
  path: string;
  /** File name and directory of `path`, split by the caller. */
  name: string;
  dir: string;
  doc?: ContextDocument;
  /** `skill` names the skill an inherited row comes from. */
  kind: "attached" | "available" | "missing" | "inherited";
  skill?: string;
  reorder?: RowReorder;
  onToggle?: () => void;
  onDetach?: () => void;
  onPreview?: () => void;
};

export function ContextDocRow({
  path,
  name,
  dir,
  doc,
  kind,
  skill,
  reorder,
  onToggle,
  onDetach,
  onPreview,
}: ContextDocRowProps) {
  const t = useTranslations("context");
  const label = (
    <span style={s.path} title={path}>
      <span className="mono" style={s.name}>
        {name}
      </span>
      <span className="mono" style={s.dir}>
        {dir}
      </span>
    </span>
  );
  return (
    // The row is only a drop target; the keyboard path is the Move up / Move down buttons.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <li
      data-row={path}
      style={s.row(reorder?.dragging ?? false)}
      onDragOver={(e) => {
        if (reorder) e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        reorder?.onDrop();
      }}
    >
      {reorder && (
        <button
          type="button"
          aria-label={t("dragHandle", { path })}
          title={t("dragHandle", { path })}
          aria-disabled={!reorder.enabled}
          draggable={reorder.enabled}
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", path);
            reorder.onDragStart();
          }}
          onDragEnd={reorder.onDragEnd}
          style={s.handle(reorder.enabled)}
        >
          <Icon.Menu size={15} />
        </button>
      )}
      {kind === "missing" && (
        <>
          {label}
          <span style={s.missing}>{t("missing")}</span>
        </>
      )}
      {kind === "inherited" && (
        <>
          <input type="checkbox" checked disabled readOnly aria-label={path} />
          {label}
          <span style={s.inherited}>
            {t("inheritedFrom", { skill: skill ?? "" })}
          </span>
        </>
      )}
      {(kind === "attached" || kind === "available") && (
        <Checkbox
          checked={kind === "attached"}
          onChange={() => onToggle?.()}
          label={label}
        />
      )}
      <span style={s.right}>
        {doc && (
          <>
            <Badge
              color={TYPE_BADGE[doc.type].color}
              bg={TYPE_BADGE[doc.type].bg}
            >
              {t(`type.${TYPE_BADGE[doc.type].labelKey}`)}
            </Badge>
            <span className="mono" style={s.tokens}>
              {t("tokens", { count: doc.tokens })}
            </span>
          </>
        )}
        {reorder && (
          <>
            {reorder.canUp && (
              <IconBtn
                icon="ArrowUp"
                size={26}
                label={t("moveUp", { path })}
                onClick={reorder.onUp}
              />
            )}
            {reorder.canDown && (
              <IconBtn
                icon="ArrowDown"
                size={26}
                label={t("moveDown", { path })}
                onClick={reorder.onDown}
              />
            )}
          </>
        )}
        {kind === "missing" && (
          <IconBtn
            icon="X"
            size={26}
            label={t("detach", { path })}
            onClick={onDetach}
          />
        )}
        {doc && (
          <IconBtn
            icon="Eye"
            size={26}
            label={t("preview", { path })}
            onClick={onPreview}
          />
        )}
      </span>
    </li>
  );
}

/* DocTree — the project documents as collapsible folders and file rows. */
"use client";

import React from "react";
import { Icon } from "@devdigest/ui";
import type { TreeNode } from "../../helpers";
import { s, indent } from "./styles";

export interface DocTreeProps {
  nodes: readonly TreeNode[];
  expanded: ReadonlySet<string>;
  onToggleFolder: (path: string) => void;
  selectedPath: string | null;
  onSelect: (path: string) => void;
}

export function DocTree(props: DocTreeProps) {
  return <Level {...props} depth={0} />;
}

function Level({ nodes, depth, ...rest }: DocTreeProps & { depth: number }) {
  const { expanded, onToggleFolder, selectedPath, onSelect } = rest;
  return (
    <ul style={s.list}>
      {nodes.map((n) => {
        if (n.kind === "folder") {
          const open = expanded.has(n.path);
          return (
            <li key={`d:${n.path}`}>
              <button
                type="button"
                aria-expanded={open}
                title={n.path}
                style={{ ...s.row, ...indent(depth) }}
                onClick={() => onToggleFolder(n.path)}
              >
                <span style={s.icon}>
                  {open ? <Icon.ChevronDown size={12} /> : <Icon.ChevronRight size={12} />}
                </span>
                <span style={s.icon}>
                  <Icon.Folder size={13} />
                </span>
                <span style={s.name}>{n.name}</span>
              </button>
              {open && <Level {...rest} nodes={n.children} depth={depth + 1} />}
            </li>
          );
        }
        const selected = n.doc.path === selectedPath;
        return (
          <li key={`f:${n.doc.path}`}>
            <button
              type="button"
              aria-current={selected ? "true" : undefined}
              title={n.doc.path}
              style={{ ...s.row, ...(selected ? s.rowSelected : null), ...indent(depth) }}
              onClick={() => onSelect(n.doc.path)}
            >
              <span style={selected ? s.iconSelected : s.icon}>
                <Icon.FileText size={13} />
              </span>
              <span style={s.name}>{n.name}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

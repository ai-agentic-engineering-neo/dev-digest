import React from "react";
import { Skeleton } from "@devdigest/ui";
import { s } from "./styles";

/** Placeholder of the editor while the agent (or the list that picks it) loads. */
export function PaneSkeleton() {
  return (
    <div style={s.skeleton} data-testid="agent-pane-skeleton">
      <Skeleton height={24} width={240} />
      <Skeleton height={200} />
    </div>
  );
}

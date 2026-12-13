/* useAttachmentSave — the ordered list of attached paths with an optimistic
   view. One request is in flight per owner; clicks made meanwhile collapse to
   the latest desired list, which is sent when the request settles (last click
   wins). A failed save restores the saved list and reports the error. */
"use client";

import React from "react";
import { useSetAgentContext, useSetSkillContext } from "@/lib/hooks/context";

export function useAttachmentSave(
  owner: { kind: "agent" | "skill"; id: string },
  repoId: string,
  savedPaths: readonly string[],
) {
  const setAgent = useSetAgentContext();
  const setSkill = useSetSkillContext();
  const mutation = owner.kind === "agent" ? setAgent : setSkill;
  const [desired, setDesired] = React.useState<string[] | null>(null);
  const [failed, setFailed] = React.useState(false);
  const inFlight = React.useRef(false);
  const queued = React.useRef<string[] | null>(null);

  const send = (paths: string[]) => {
    inFlight.current = true;
    mutation.mutate(
      { ownerId: owner.id, repoId, paths },
      {
        onError: () => {
          queued.current = null;
          setDesired(null);
          setFailed(true);
        },
        onSettled: () => {
          inFlight.current = false;
          const next = queued.current;
          queued.current = null;
          if (next) send(next);
          else setDesired(null);
        },
      },
    );
  };

  const save = (paths: string[]) => {
    setDesired(paths);
    setFailed(false);
    if (inFlight.current) queued.current = paths;
    else send(paths);
  };

  return { paths: desired ?? [...savedPaths], save, failed };
}

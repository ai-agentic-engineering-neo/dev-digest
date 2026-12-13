/* ContextDocPreview — a repository document in a modal. The content is
   untrusted repository text: it goes through `Markdown` (no raw HTML). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Markdown, Modal } from "@devdigest/ui";
import { useContextFile } from "@/lib/hooks/context";
import { s } from "./styles";

export function ContextDocPreview({
  repoId,
  path,
  onClose,
}: {
  repoId: string | null;
  /** The previewed path; null keeps the modal closed (and the file unrequested). */
  path: string | null;
  onClose: () => void;
}) {
  const t = useTranslations("context");
  const file = useContextFile(repoId, path);
  if (!path) return null;
  return (
    <Modal title={t("previewTitle", { path })} onClose={onClose}>
      <div style={s.body}>
        {file.isLoading && <span style={s.muted}>{t("loading")}</span>}
        {file.isError && <span style={s.error}>{t("previewError")}</span>}
        {file.data && <Markdown>{file.data.content}</Markdown>}
      </div>
    </Modal>
  );
}

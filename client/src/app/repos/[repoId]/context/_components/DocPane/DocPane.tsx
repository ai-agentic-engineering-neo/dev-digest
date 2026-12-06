/* DocPane — one project document: name, path, which agents use it, and its
   content. The content is untrusted repository text: it goes through
   `Markdown` (no raw HTML, no images). */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Markdown, Skeleton } from "@devdigest/ui";
import type { ContextDocument } from "@devdigest/shared";
import { useContextFile } from "@/lib/hooks/context";
import { fileName } from "@/lib/context-docs";
import { isNotFound, type Selection } from "../../helpers";
import { s } from "./styles";

export function DocPane({ repoId, selection }: { repoId: string; selection: Selection }) {
  const t = useTranslations("context");
  if (selection.kind === "none") return null;
  if (selection.kind === "notFound") return <p style={s.muted}>{t("page.notFound")}</p>;
  // Keyed by path: the used-by list closes when another document opens.
  return <DocBody key={selection.doc.path} repoId={repoId} doc={selection.doc} />;
}

function DocBody({ repoId, doc }: { repoId: string; doc: ContextDocument }) {
  const t = useTranslations("context");
  const file = useContextFile(repoId, doc.path);
  return (
    <article style={s.pane}>
      <header style={s.pane}>
        <h2 style={s.title}>{fileName(doc.path)}</h2>
        <span style={s.path}>{doc.path}</span>
        <UsedBy doc={doc} />
      </header>
      {file.isLoading && <Skeleton height={120} />}
      {file.isError &&
        (isNotFound(file.error) ? (
          <p style={s.muted}>{t("page.notFound")}</p>
        ) : (
          <p style={s.error}>{t("previewError")}</p>
        ))}
      {file.data && <Markdown>{file.data.content}</Markdown>}
    </article>
  );
}

function UsedBy({ doc }: { doc: ContextDocument }) {
  const t = useTranslations("context");
  const [open, setOpen] = React.useState(false);
  const text = t("page.usedBy", { count: doc.used_by_count });
  if (doc.used_by_count === 0) return <span style={s.muted}>{text}</span>;
  return (
    <div>
      <button type="button" aria-expanded={open} style={s.usedBy} onClick={() => setOpen((v) => !v)}>
        {text}
      </button>
      {open && (
        <ul aria-label={t("page.usedByList")} style={s.agents}>
          {doc.used_by.map((a) => (
            <li key={a.id}>
              <Link href={`/agents/${a.id}?tab=context`} style={s.link}>
                {a.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

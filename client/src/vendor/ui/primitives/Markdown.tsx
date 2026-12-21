import React from "react";
import ReactMarkdown, { defaultUrlTransform, type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

const SAFE_PROTOCOLS = /^(https?:|mailto:)/i;

/**
 * Only absolute http(s)/mailto links, or relative/anchor ones, survive.
 * `defaultUrlTransform` already drops `javascript:`; this also drops `data:`,
 * `vbscript:`, `file:` and anything else unexpected.
 */
export function safeUrlTransform(url: string): string {
  const cleaned = defaultUrlTransform(url);
  if (!cleaned) return "";
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(cleaned);
  return !hasScheme || SAFE_PROTOCOLS.test(cleaned) ? cleaned : "";
}

type MarkdownVariant = "inline" | "document";

const INLINE_CODE_STYLE: React.CSSProperties = {
  fontSize: "0.92em",
  padding: "1px 6px",
  borderRadius: 4,
  background: "var(--bg-hover)",
  color: "var(--accent-text)",
};

const HEADING_STYLE: React.CSSProperties = {
  fontWeight: 700,
  letterSpacing: "-0.01em",
  color: "var(--text-primary)",
};

const LIST_STYLE: React.CSSProperties = {
  margin: "6px 0",
  paddingLeft: 20,
  display: "flex",
  flexDirection: "column",
  gap: 4,
};

const TABLE_CELL_STYLE: React.CSSProperties = {
  border: "1px solid var(--border)",
  padding: "6px 10px",
  textAlign: "left",
};

/** A fenced or indented code block: it has a language class or, unlike inline code, ends with a newline. */
function checkIsBlockCode(className: string | undefined, children: React.ReactNode): boolean {
  if (className && className.startsWith("language-")) {
    return true;
  }

  return String(children).endsWith("\n");
}

/**
 * Block elements for a whole Markdown document, such as a skill body. Values
 * follow the design's skill preview (`MarkdownPreview` in screen_skills.jsx).
 * Tailwind's preflight strips heading sizes and list markers, so each one is
 * set here explicitly.
 */
const DOCUMENT_COMPONENTS: Components = {
  h1: ({ children }) => <h1 style={{ ...HEADING_STYLE, fontSize: 20, margin: "4px 0 10px" }}>{children}</h1>,
  h2: ({ children }) => <h2 style={{ ...HEADING_STYLE, fontSize: 15.5, margin: "18px 0 8px" }}>{children}</h2>,
  h3: ({ children }) => <h3 style={{ ...HEADING_STYLE, fontSize: 13.5, margin: "18px 0 8px" }}>{children}</h3>,
  h4: ({ children }) => <h4 style={{ ...HEADING_STYLE, fontSize: 13, margin: "14px 0 6px" }}>{children}</h4>,
  h5: ({ children }) => <h5 style={{ ...HEADING_STYLE, fontSize: 13, margin: "14px 0 6px" }}>{children}</h5>,
  h6: ({ children }) => <h6 style={{ ...HEADING_STYLE, fontSize: 13, margin: "14px 0 6px" }}>{children}</h6>,
  p: ({ children }) => (
    <p style={{ fontSize: 13, lineHeight: 1.6, color: "var(--text-secondary)", margin: "8px 0" }}>{children}</p>
  ),
  ul: ({ children }) => <ul style={{ ...LIST_STYLE, listStyleType: "disc" }}>{children}</ul>,
  ol: ({ children }) => <ol style={{ ...LIST_STYLE, listStyleType: "decimal" }}>{children}</ol>,
  li: ({ children }) => (
    <li style={{ fontSize: 13, lineHeight: 1.55, color: "var(--text-secondary)" }}>{children}</li>
  ),
  pre: ({ children }) => (
    <pre
      className="mono"
      style={{
        margin: "10px 0",
        padding: "12px 14px",
        fontSize: 12,
        lineHeight: 1.6,
        background: "var(--bg-surface)",
        border: "1px solid var(--border)",
        borderRadius: 8,
        overflowX: "auto",
        color: "var(--text-primary)",
      }}
    >
      {children}
    </pre>
  ),
  code: ({ className, children }) => {
    if (checkIsBlockCode(className, children)) {
      return <code className="mono">{children}</code>;
    }

    return (
      <code className="mono" style={INLINE_CODE_STYLE}>
        {children}
      </code>
    );
  },
  blockquote: ({ children }) => (
    <blockquote
      style={{
        margin: "10px 0",
        padding: "2px 12px",
        borderLeft: "3px solid var(--border-strong)",
        color: "var(--text-secondary)",
      }}
    >
      {children}
    </blockquote>
  ),
  hr: () => <hr style={{ margin: "16px 0", border: "none", borderTop: "1px solid var(--border)" }} />,
  table: ({ children }) => (
    <div style={{ overflowX: "auto", margin: "10px 0" }}>
      <table style={{ borderCollapse: "collapse", fontSize: 12.5 }}>{children}</table>
    </div>
  ),
  th: ({ children }) => <th style={{ ...TABLE_CELL_STYLE, fontWeight: 600 }}>{children}</th>,
  td: ({ children }) => <td style={TABLE_CELL_STYLE}>{children}</td>,
};

/**
 * Markdown renderer (replaces prototype mdLite). Inline + GFM.
 *
 * `variant="inline"` (default) styles only inline text, for short fragments
 * such as a finding's rationale. `variant="document"` also styles headings,
 * lists, code blocks, quotes and tables, for a whole document such as a skill.
 *
 * Renders UNTRUSTED text — LLM rationale (which can be steered by prompt
 * injection in a PR diff), PR comments, repository docs. S4
 * (security hardening): an `<img>` would make the browser fetch an
 * attacker-chosen URL the moment the text is shown, and a URL can carry
 * whatever context the model was tricked into writing into it. Images are
 * therefore rendered as inert text with their URL visible, never loaded.
 */
export function Markdown({
  children,
  variant = "inline",
}: {
  children?: string | null;
  variant?: MarkdownVariant;
}) {
  if (!children) return null;
  const documentComponents = variant === "document" ? DOCUMENT_COMPONENTS : {};
  return (
    <div className="dd-md" style={{ fontSize: "inherit", lineHeight: 1.55 }}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={safeUrlTransform}
        components={{
          img: ({ alt, src }) => (
            <span className="mono" data-testid="md-image-placeholder" style={{ color: "var(--text-secondary)" }}>
              [image{alt ? `: ${alt}` : ""}]{typeof src === "string" && src ? ` (${src})` : ""}
            </span>
          ),
          p: ({ children }) => <p style={{ margin: "0 0 10px" }}>{children}</p>,
          strong: ({ children }) => (
            <strong style={{ fontWeight: 650, color: "var(--text-primary)" }}>{children}</strong>
          ),
          code: ({ children }) => (
            <code className="mono" style={INLINE_CODE_STYLE}>
              {children}
            </code>
          ),
          a: ({ children, href }) => (
            <a
              href={href || undefined}
              target="_blank"
              rel="noopener noreferrer nofollow"
              style={{ color: "var(--accent-text)", textDecoration: "underline" }}
            >
              {children}
            </a>
          ),
          ...documentComponents,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

/* TruncatedText — single-line ellipsis with the full text in `title`.
   Rendered as a React text node, so any markup in `text` shows literally. */
import React from "react";

export function TruncatedText({
  text,
  mono,
  maxWidth = "100%",
}: {
  text: string;
  mono?: boolean;
  maxWidth?: number | string;
}) {
  return (
    <span
      className={mono ? "mono" : undefined}
      title={text}
      style={{
        display: "inline-block",
        maxWidth,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        verticalAlign: "bottom",
      }}
    >
      {text}
    </span>
  );
}

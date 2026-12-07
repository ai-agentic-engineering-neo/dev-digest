/* BlastGraph — the four-column SVG graph (Changed -> Callers -> Endpoints -> Crons) of the /blast
   answer, with the path of a hovered or focused node lit.
   Props assumed from plan C (step 9): `blast`, `repoFullName`, `sha` (the sha of the caller links).
   DOM assumed: a node is a `<g tabIndex=0 data-active>` that holds its text, an edge is a `<path
   data-active>` inside the `role="img"` svg. */
import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup, fireEvent, within } from "@testing-library/react";
import type { BlastRadius } from "@devdigest/shared";
import { renderWithProviders } from "@/test/render";
import blastMessages from "../../../../../../../../../../../../messages/en/blast.json";
import { BlastGraph } from "./BlastGraph";

afterEach(cleanup);

const sym = (name: string) => ({ name, file: "src/helpers.ts", kind: "function" });

const BLAST: BlastRadius = {
  changed_symbols: [sym("helper"), sym("other")],
  downstream: [
    {
      symbol: "helper",
      callers: [
        { name: "runA", file: "src/a.ts", line: 12 },
        { name: "runB", file: "src/b.ts", line: 20 },
      ],
      endpoints_affected: ["GET /x"],
      crons_affected: ["nightly"],
    },
    {
      symbol: "other",
      callers: [
        { name: "runA", file: "src/a.ts", line: 12 },
        { name: "runC", file: "src/c.ts", line: 30 },
      ],
      endpoints_affected: ["GET /x", "POST /y"],
      crons_affected: [],
    },
  ],
  summary: "2 changed symbols · 3 callers · 2 endpoints · 1 cron",
};

function renderGraph(blast: BlastRadius = BLAST, repoFullName: string | null = "acme/blast") {
  return renderWithProviders(<BlastGraph blast={blast} repoFullName={repoFullName} sha="abc" />);
}

/** The node group that holds `text` (its visible text and its <title> are one node). */
function nodeOf(text: string): Element {
  const groups = new Set(
    screen.getAllByText(text).map((el) => el.closest("[data-active]")),
  );
  expect(groups.size, `one node for "${text}"`).toBe(1);
  const [node] = [...groups];
  expect(node).not.toBeNull();
  return node as Element;
}

const activeOf = (text: string) => nodeOf(text).getAttribute("data-active");

const edgeStates = () =>
  Array.from(screen.getByRole("img").querySelectorAll("path[data-active]")).map((p) =>
    p.getAttribute("data-active"),
  );

const snapshot = () =>
  ["helper", "other", "runA", "runB", "runC", "GET /x", "POST /y", "nightly"].map(activeOf);

describe("BlastGraph", () => {
  it("names the svg and shows the four column headings", () => {
    renderGraph();

    expect(screen.getByRole("img", { name: blastMessages.graph.ariaLabel })).toBeInTheDocument();
    for (const heading of ["Changed", "Callers", "Endpoints", "Crons"]) {
      expect(screen.getByText(heading)).toBeInTheDocument();
    }
  });

  it("shows symbols, endpoints and crons as text, and each caller with its name and file:line once", () => {
    renderGraph();

    for (const text of ["helper", "other", "GET /x", "POST /y", "nightly", "runA", "runB", "runC"]) {
      expect(nodeOf(text)).toBeInTheDocument();
    }
    // The caller shared by two symbols is one node.
    expect(screen.getAllByRole("link")).toHaveLength(3);
    const a = nodeOf("runA");
    expect(a).toHaveTextContent("src/a.ts:12");
    expect(a).toBe(nodeOf("src/a.ts:12"));
  });

  it("links a caller to its file at the sha, in a new tab, with rel noopener", () => {
    renderGraph();

    const link = screen
      .getAllByRole("link")
      .find((l) => l.getAttribute("href") === "https://github.com/acme/blast/blob/abc/src/b.ts#L20");
    expect(link).toBeDefined();
    expect(link).toHaveAttribute("target", "_blank");
    expect(link?.getAttribute("rel")).toContain("noopener");
    expect(link).toHaveTextContent("runB");
    // The link is the caller's node, not another one.
    expect(link?.closest("[data-active]")).toBe(nodeOf("runB"));
  });

  it("draws no link without the repository name", () => {
    renderGraph(BLAST, null);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(nodeOf("runB")).toHaveTextContent("src/b.ts:20");
  });

  it("lights the path of a hovered symbol and mutes the rest; leaving restores the view", () => {
    renderGraph();
    const before = snapshot();
    const edgesBefore = edgeStates();

    fireEvent.mouseEnter(nodeOf("helper"));

    for (const own of ["helper", "runA", "runB", "GET /x", "nightly"]) {
      expect(activeOf(own), own).toBe("true");
    }
    for (const foreign of ["other", "runC", "POST /y"]) {
      expect(activeOf(foreign), foreign).toBe("false");
    }
    // The four edges of "helper" are lit, the four of "other" are not.
    expect(edgeStates().filter((s) => s === "true")).toHaveLength(4);
    expect(edgeStates().filter((s) => s === "false")).toHaveLength(4);

    fireEvent.mouseLeave(nodeOf("helper"));

    expect(snapshot()).toEqual(before);
    expect(edgeStates()).toEqual(edgesBefore);
  });

  it("lights the same path when a node gets keyboard focus, and drops it on blur", () => {
    renderGraph();
    const before = snapshot();

    expect(nodeOf("helper")).toHaveAttribute("tabindex", "0");
    fireEvent.focus(nodeOf("helper"));

    for (const own of ["helper", "runA", "runB", "GET /x", "nightly"]) {
      expect(activeOf(own), own).toBe("true");
    }
    for (const foreign of ["other", "runC", "POST /y"]) {
      expect(activeOf(foreign), foreign).toBe("false");
    }

    fireEvent.blur(nodeOf("helper"));
    expect(snapshot()).toEqual(before);
  });

  it("lights both symbols of a shared caller, and the callers of a hovered endpoint", () => {
    renderGraph();

    fireEvent.mouseEnter(nodeOf("runA"));
    for (const own of ["runA", "helper", "other", "GET /x", "POST /y", "nightly"]) {
      expect(activeOf(own), own).toBe("true");
    }
    expect(activeOf("runB")).toBe("false");
    expect(activeOf("runC")).toBe("false");
    fireEvent.mouseLeave(nodeOf("runA"));

    fireEvent.mouseEnter(nodeOf("POST /y"));
    for (const own of ["POST /y", "other", "runA", "runC"]) {
      expect(activeOf(own), own).toBe("true");
    }
    for (const foreign of ["helper", "runB", "GET /x", "nightly"]) {
      expect(activeOf(foreign), foreign).toBe("false");
    }
  });

  it("shows the empty text and no nodes for an empty downstream", () => {
    renderGraph({ ...BLAST, downstream: [] });

    expect(screen.getByText(blastMessages.graph.empty)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByText("helper")).not.toBeInTheDocument();
  });

  it("renders text from the index as text, never as markup", () => {
    const evil = '<img src=x onerror="alert(1)">';
    const { container } = renderGraph({
      ...BLAST,
      downstream: [
        {
          symbol: evil,
          callers: [{ name: evil, file: "src/a.ts", line: 1 }],
          endpoints_affected: [evil],
          crons_affected: [],
        },
      ],
    });

    expect(screen.getAllByText(evil).length).toBeGreaterThan(0);
    expect(container.querySelector("img")).toBeNull();
    const graph = screen.getByRole("img");
    expect(within(graph).queryByRole("img")).not.toBeInTheDocument();
  });
});

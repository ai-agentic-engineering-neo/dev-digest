import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Sidebar } from "@devdigest/ui";
import { activeKeyFor } from "./helpers";

describe("Sidebar Project Context entry", () => {
  it("links to the repo context page after Pull Requests and marks it current", () => {
    render(<Sidebar ctx={{ repoId: "r1", activeKey: activeKeyFor("/repos/r1/context") }} />);
    const context = screen.getByRole("link", { name: /Project Context/ });
    const pulls = screen.getByRole("link", { name: /Pull Requests/ });
    expect(context).toHaveAttribute("href", "/repos/r1/context");
    expect(pulls.compareDocumentPosition(context) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(context.querySelector('[aria-current="page"]')).not.toBeNull();
    expect(pulls.querySelector("[aria-current]")).toBeNull();
  });
});

describe("Sidebar Multi-Agent Review entry", () => {
  it("links to the repo's multi-agent page and is current on a results page", () => {
    render(<Sidebar ctx={{ repoId: "r1", activeKey: activeKeyFor("/repos/r1/multi-agent/x") }} />);
    const item = screen.getByRole("link", { name: /Multi-Agent Review/ });
    expect(item).toHaveAttribute("href", "/repos/r1/multi-agent");
    expect(item.querySelector('[aria-current="page"]')).not.toBeNull();
  });
});

describe("Sidebar Eval Dashboard entry", () => {
  it("sits under Skills Lab after Agents, links to /evals and is current there", () => {
    render(<Sidebar ctx={{ repoId: "r1", activeKey: activeKeyFor("/evals") }} />);
    const evals = screen.getByRole("link", { name: /Eval Dashboard/ });
    const agents = screen.getByRole("link", { name: /Agents/ });
    expect(evals).toHaveAttribute("href", "/evals");
    expect(agents.compareDocumentPosition(evals) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(evals.querySelector('[aria-current="page"]')).not.toBeNull();
    expect(agents.querySelector("[aria-current]")).toBeNull();
  });

  it("is current on a per-agent eval page too", () => {
    render(<Sidebar ctx={{ repoId: "r1", activeKey: activeKeyFor("/evals/ag1") }} />);
    expect(screen.getByRole("link", { name: /Eval Dashboard/ }).querySelector('[aria-current="page"]')).not.toBeNull();
  });
});

describe("Sidebar CI Runs entry", () => {
  it("sits in the Global group after Skills Lab, links to /ci-runs and is current there", () => {
    render(<Sidebar ctx={{ repoId: "r1", activeKey: activeKeyFor("/ci-runs") }} />);
    const ci = screen.getByRole("link", { name: /CI Runs/ });
    const conventions = screen.getByRole("link", { name: /Conventions/ });
    expect(screen.getByText("GLOBAL")).toBeInTheDocument();
    expect(ci).toHaveAttribute("href", "/ci-runs");
    expect(conventions.compareDocumentPosition(ci) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(ci.querySelector('[aria-current="page"]')).not.toBeNull();
  });
});

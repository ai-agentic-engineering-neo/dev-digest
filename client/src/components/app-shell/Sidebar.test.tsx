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

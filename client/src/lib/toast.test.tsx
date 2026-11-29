import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import React from "react";
import { ToastProvider, useToast } from "./toast";

afterEach(cleanup);

function Trigger({ onReady }: { onReady: (api: ReturnType<typeof useToast>) => void }) {
  const api = useToast();
  React.useEffect(() => {
    onReady(api);
  }, [api, onReady]);
  return null;
}

function renderWithApi() {
  let api!: ReturnType<typeof useToast>;
  render(
    <ToastProvider>
      <Trigger onReady={(a) => (api = a)} />
    </ToastProvider>,
  );
  return () => api;
}

describe("toast", () => {
  it("plain string calls keep working unchanged", () => {
    const getApi = renderWithApi();
    act(() => {
      getApi().success("Saved");
    });
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });

  it("renders a clickable action link when one is passed, without breaking the plain message", () => {
    const getApi = renderWithApi();
    act(() => {
      getApi().success("Skill created", { label: "View skill", href: "/skills/abc" });
    });
    expect(screen.getByText("Skill created")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "View skill" });
    expect(link).toHaveAttribute("href", "/skills/abc");
  });

  it("has no action link for a plain-string toast", () => {
    const getApi = renderWithApi();
    act(() => {
      getApi().info("Just FYI");
    });
    expect(screen.getByText("Just FYI")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

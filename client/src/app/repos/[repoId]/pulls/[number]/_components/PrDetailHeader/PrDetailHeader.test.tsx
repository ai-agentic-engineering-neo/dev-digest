/* The header publishes its real height on its scroll container, so that sticky content below
   (the Smart Diff group headers) can sit right under it. jsdom has no layout: `offsetHeight`
   and `ResizeObserver` are stubbed. */
import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import type { PrDetail } from "@devdigest/shared";
import { PR_HEADER_HEIGHT_VAR } from "../../constants";
import { PrDetailHeader } from "./PrDetailHeader";

const VAR = "--pr-header-height";

let height = 0;
let observers: FakeResizeObserver[] = [];

class FakeResizeObserver {
  targets: Element[] = [];
  constructor(private callback: ResizeObserverCallback) {
    observers.push(this);
  }
  observe(target: Element) {
    this.targets.push(target);
  }
  unobserve(target: Element) {
    this.targets = this.targets.filter((t) => t !== target);
  }
  disconnect() {
    this.targets = [];
  }
  fire() {
    if (this.targets.length === 0) return;
    const entries = this.targets.map((target) => ({ target }) as ResizeObserverEntry);
    this.callback(entries, this as unknown as ResizeObserver);
  }
}

const resize = (next: number) => {
  height = next;
  act(() => observers.forEach((o) => o.fire()));
};

beforeEach(() => {
  height = 144;
  observers = [];
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  // Only the header itself (the child of the scroll container) has a height.
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get(this: HTMLElement) {
      return this.parentElement?.dataset.testid === "scroll" ? height : 0;
    },
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  // jsdom does not define the property itself.
  delete (HTMLElement.prototype as { offsetHeight?: number }).offsetHeight;
});

const PR: PrDetail = {
  id: "p1",
  number: 7,
  title: "Add limiter",
  author: "dev",
  branch: "feat/limiter",
  base: "main",
  head_sha: "abc1234",
  additions: 1,
  deletions: 0,
  files_count: 1,
  status: "open",
  body: "Body",
  files: [],
  commits: [],
};

function page(withHeader: boolean) {
  return (
    <div data-testid="scroll">
      {withHeader && (
        <PrDetailHeader
          pr={PR}
          prId={null}
          tab="diff"
          findingsCount={0}
          onSetTab={() => {}}
          onRunStart={() => {}}
          onRunsStarted={() => {}}
        />
      )}
    </div>
  );
}

describe("PrDetailHeader height", () => {
  it("publishes its height on the parent, follows resizes and removes it on unmount", () => {
    const view = render(page(true));
    const scroll = screen.getByTestId("scroll");
    const published = () => scroll.style.getPropertyValue(VAR);

    expect(PR_HEADER_HEIGHT_VAR).toBe(VAR);
    expect(published()).toBe("144px");

    resize(190);
    expect(published()).toBe("190px");

    // The scroll container outlives the header.
    view.rerender(page(false));
    expect(published()).toBe("");
    resize(210);
    expect(published()).toBe("");
  });
});

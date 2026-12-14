import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useRunStreams } from "./multi-agent";

class FakeEventSource {
  static all: FakeEventSource[] = [];
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  constructor(public url: string) {
    FakeEventSource.all.push(this);
  }
  addEventListener() {}
  close() {
    this.closed = true;
  }
}

afterEach(() => {
  FakeEventSource.all = [];
  vi.unstubAllGlobals();
});

describe("useRunStreams", () => {
  it("exposes the newest line per run and reports an ended stream", () => {
    vi.stubGlobal("EventSource", FakeEventSource);
    const onEnded = vi.fn();
    const { result } = renderHook(() => useRunStreams(["r1", "r2"], onEnded));

    act(() => {
      FakeEventSource.all[0]!.onmessage?.({
        data: JSON.stringify({ runId: "r1", seq: 1, kind: "info", msg: "reading diff", t: "00:01" }),
      } as MessageEvent);
    });
    // The first run shows its newest event; the second has none yet.
    expect(result.current["r1"]).toEqual({ lastLine: "reading diff", ended: false });
    expect(result.current["r2"]).toBeUndefined();

    act(() => {
      FakeEventSource.all[0]!.onerror?.();
    });
    // A closed stream is marked ended and the caller is told to re-read the status.
    expect(result.current["r1"]).toEqual({ lastLine: "reading diff", ended: true });
    expect(onEnded).toHaveBeenCalledWith("r1");
    expect(FakeEventSource.all[0]!.closed).toBe(true);
  });

  it("closes every stream on unmount", () => {
    vi.stubGlobal("EventSource", FakeEventSource);
    const { unmount } = renderHook(() => useRunStreams(["r1"], vi.fn()));
    unmount();
    // No stream stays open after the page is left.
    expect(FakeEventSource.all.every((e) => e.closed)).toBe(true);
  });
});

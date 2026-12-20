import { describe, it, expect } from "vitest";
import { pickerRunState } from "./helpers";

describe("pickerRunState", () => {
  it("disables at 0 and above 8", () => {
    expect(pickerRunState(0)).toEqual({ count: 0, disabled: true, overLimit: false });
    expect(pickerRunState(2)).toEqual({ count: 2, disabled: false, overLimit: false });
    expect(pickerRunState(9)).toEqual({ count: 9, disabled: true, overLimit: true });
  });
});

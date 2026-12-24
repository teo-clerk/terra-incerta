import { describe, expect, it } from "vitest";
import { groove } from "./groove";

describe("a slider's groove", () => {
  it("is filled up to the knob", () => {
    expect(groove(5, 0, 10)).toEqual({ "--at": "50%" });
    expect(groove(29, 1, 29)).toEqual({ "--at": "100%" });
  });
  it("never runs past its ends, and is empty when there is nowhere to go", () => {
    expect(groove(20, 0, 10)).toEqual({ "--at": "100%" });
    expect(groove(-1, 0, 10)).toEqual({ "--at": "0%" });
    expect(groove(3, 3, 3)).toEqual({ "--at": "0%" });
  });
});

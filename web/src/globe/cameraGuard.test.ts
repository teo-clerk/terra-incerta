import { describe, expect, it } from "vitest";
import { skipTurnsAboutNoAxis } from "./cameraGuard";

type Axis = { x: number; y: number; z: number };

function fakeCamera() {
  const turns: [Axis, number | undefined][] = [];
  return { turns, camera: { rotate: (axis: Axis, angle?: number) => { turns.push([axis, angle]); } } };
}

describe("a camera turn about no axis is no turn", () => {
  it("passes a real turn on, with or without an angle", () => {
    const { turns, camera } = fakeCamera();
    skipTurnsAboutNoAxis(camera);
    camera.rotate({ x: 0, y: 0, z: 1 }, 0.1);
    camera.rotate({ x: 1e-9, y: 0, z: 0 });
    expect(turns).toEqual([[{ x: 0, y: 0, z: 1 }, 0.1], [{ x: 1e-9, y: 0, z: 0 }, undefined]]);
  });

  it("skips a turn about the zero vector, the cross product of a point with itself", () => {
    const { turns, camera } = fakeCamera();
    skipTurnsAboutNoAxis(camera);
    camera.rotate({ x: 0, y: 0, z: 0 }, 0.2);
    expect(turns).toEqual([]);
  });

  it("skips a turn about an axis that is not a number", () => {
    const { turns, camera } = fakeCamera();
    skipTurnsAboutNoAxis(camera);
    camera.rotate({ x: Number.NaN, y: 0, z: 1 }, 0.2);
    camera.rotate({ x: Number.POSITIVE_INFINITY, y: 0, z: 0 }, 0.2);
    expect(turns).toEqual([]);
  });
});

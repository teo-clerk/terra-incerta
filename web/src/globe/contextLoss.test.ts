import { describe, expect, it, vi } from "vitest";
import { watchContextLoss } from "./contextLoss";

const fakeGlobe = (destroyed = false) => ({ canvas: new EventTarget(), useDefaultRenderLoop: true, isDestroyed: () => destroyed });
/** As the browser sends it: its default can be prevented, which is what allows the context to be restored. */
const send = (canvas: EventTarget, type = "webglcontextlost") => {
  const event = new Event(type, { cancelable: true });
  canvas.dispatchEvent(event);
  return event;
};

describe("watching for a lost graphics context", () => {
  it("says nothing and leaves the globe drawing until a context is lost", () => {
    const globe = fakeGlobe(), onLost = vi.fn();
    watchContextLoss(globe, onLost);
    expect(onLost).not.toHaveBeenCalled();
    expect(globe.useDefaultRenderLoop).toBe(true);
  });

  it("on a loss stops the drawing, reports once and lets the browser restore the context", () => {
    const globe = fakeGlobe(), onLost = vi.fn();
    watchContextLoss(globe, onLost);
    const event = send(globe.canvas);
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(globe.useDefaultRenderLoop).toBe(false);
    expect(event.defaultPrevented).toBe(true);
  });

  it("does not report a second loss, though that one too may be restored", () => {
    const globe = fakeGlobe(), onLost = vi.fn();
    watchContextLoss(globe, onLost);
    send(globe.canvas);
    const again = send(globe.canvas);
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(again.defaultPrevented).toBe(true);
  });

  it("holds to the loss when the context is restored: nothing is drawn again", () => {
    const globe = fakeGlobe(), onLost = vi.fn();
    watchContextLoss(globe, onLost);
    send(globe.canvas);
    send(globe.canvas, "webglcontextrestored");
    send(globe.canvas);
    expect(globe.useDefaultRenderLoop).toBe(false);
    expect(onLost).toHaveBeenCalledTimes(1);
  });

  it("does not write to a destroyed globe", () => {
    const globe = fakeGlobe(true);
    watchContextLoss(globe, vi.fn());
    send(globe.canvas);
    expect(globe.useDefaultRenderLoop).toBe(true);
  });

  it("hears nothing once stopped", () => {
    const globe = fakeGlobe(), onLost = vi.fn();
    watchContextLoss(globe, onLost)();
    const event = send(globe.canvas);
    expect(onLost).not.toHaveBeenCalled();
    expect(globe.useDefaultRenderLoop).toBe(true);
    expect(event.defaultPrevented).toBe(false);
  });

  it("stopped and watched again, as StrictMode does, reports to the second watcher only", () => {
    const globe = fakeGlobe(), first = vi.fn(), second = vi.fn();
    watchContextLoss(globe, first)();
    watchContextLoss(globe, second);
    send(globe.canvas);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});

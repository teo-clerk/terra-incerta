import type { CSSProperties } from "react";

/** How far a slider's groove is filled (styles/controls.css reads --at): the browsers have no common way to say it. */
export function groove(value: number, min: number, max: number): CSSProperties {
  const share = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  return { ["--at" as string]: `${Math.round(share * 1000) / 10}%` };
}

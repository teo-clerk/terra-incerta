// The sensor looks on the globe: one Cesium post-process stage per look (public API), made the first time the look is
// asked for and kept; only the chosen one is enabled. Its time runs while it is on, and stands still under reduced
// motion (with flicker, jitter and rolling scan lines off).

import { PostProcessStage, type CesiumWidget } from "@cesium/engine";
import { useEffect, useRef } from "react";
import { governorOf } from "../globe/renderGovernor";
import type { StyledLookId } from "./looks";
import { CRT } from "./shaders/crt";
import { NIGHT_VISION } from "./shaders/nightVision";
import { NOIR } from "./shaders/noir";
import { THERMAL } from "./shaders/thermal";

const SHADERS: Record<StyledLookId, string> = { thermal: THERMAL, nightVision: NIGHT_VISION, crt: CRT, noir: NOIR };

export function useLooks(viewer: CesiumWidget | null, look: StyledLookId | null, reduceMotion: boolean): void {
  const stages = useRef(new Map<StyledLookId, PostProcessStage>());
  const time = useRef(0);
  const motion = useRef(reduceMotion ? 0 : 1);
  useEffect(() => { motion.current = reduceMotion ? 0 : 1; }, [reduceMotion]);

  // The stages live as long as the globe.
  useEffect(() => {
    if (!viewer) return;
    const made = stages.current;
    return () => {
      if (!viewer.isDestroyed()) for (const stage of made.values()) viewer.scene.postProcessStages.remove(stage);
      made.clear();
    };
  }, [viewer]);

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    if (look && !stages.current.has(look)) {
      const stage = new PostProcessStage({
        name: `look_${look}`,
        fragmentShader: SHADERS[look],
        uniforms: { time: () => time.current, motion: () => motion.current },
      });
      viewer.scene.postProcessStages.add(stage);
      stages.current.set(look, stage);
    }
    for (const [id, stage] of stages.current) stage.enabled = id === look;
    governorOf(viewer)?.wake();
  }, [viewer, look]);

  // Its grain and scan lines change every frame, so the globe keeps drawing while it moves (renderGovernor.ts).
  useEffect(() => {
    const governor = governorOf(viewer);
    if (!governor) return;
    governor.hold("look", look !== null && !reduceMotion);
    return () => governor.hold("look", false);
  }, [viewer, look, reduceMotion]);

  useEffect(() => {
    if (!viewer || !look) return;
    const start = performance.now();
    return viewer.scene.preRender.addEventListener(() => {
      if (motion.current) time.current = (performance.now() - start) / 1000;
    });
  }, [viewer, look]);
}

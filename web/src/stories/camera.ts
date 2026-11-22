// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/director/camera.js and cameraAtProgress in
// src/director/timeline.js. A story's camera pose part of the way from one chapter's to the next: cubic in and out,
// the short way round for longitude, heading and roll, with the ends exact. GEV's anchors and authored moves are not
// taken: a chapter has one pose, flown to from the one before.

/** Degrees, and metres above the ellipsoid. */
export interface Pose {
  lat: number;
  lon: number;
  alt: number;
  heading: number;
  pitch: number;
  roll: number;
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/** A longitude in [-180, 180). */
export function normalizeLongitude(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

/** ``to`` as seen ``progress`` of the way from ``from``; with no ``from``, ``to`` itself. */
export function poseAt(from: Pose | null, to: Pose, progress: number): Pose {
  const source = from ?? to;
  const t = clamp01(Number(progress) || 0);
  const eased = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
  const lerp = (a: number, b: number) => a + (b - a) * eased;
  // Double modulo keeps the turn in [-180, 180) for any angles; a single % goes negative below -540.
  const turn = (a: number, b: number) => a + (((((b - a + 540) % 360) + 360) % 360) - 180) * eased;
  return {
    lat: lerp(source.lat, to.lat),
    lon: t === 0 ? source.lon : t === 1 ? to.lon : normalizeLongitude(turn(source.lon, to.lon)),
    alt: lerp(source.alt, to.alt),
    heading: turn(source.heading, to.heading),
    pitch: lerp(source.pitch, to.pitch),
    roll: turn(source.roll, to.roll),
  };
}

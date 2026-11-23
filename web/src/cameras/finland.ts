// Finland, roughly (fusion phase 8): a coarse outline of its land and the Åland Islands, a few kilometres out at best,
// enough to offer Finland's road cameras for a place in Finland and not for Tallinn, St Petersburg or Kiruna.

/** [lon, lat] around Finland: the south coast and Åland, up the west coast and the Swedish border, along Norway's,
 * then down the Russian border. */
const OUTLINE: readonly (readonly [number, number])[] = [
  [19.3, 59.7], [22.9, 59.7], [24.9, 59.95], [27.0, 60.3], [27.8, 60.5], [29.4, 61.2], [31.6, 62.9], [30.6, 63.9],
  [29.9, 64.8], [30.1, 65.7], [29.1, 66.9], [29.9, 67.7], [28.7, 68.4], [28.9, 69.1], [28.4, 69.8], [27.9, 70.1],
  [27.0, 69.95], [25.8, 69.45], [25.0, 68.7], [23.9, 68.85], [22.4, 68.7], [21.0, 69.3], [20.5, 69.05], [22.4, 68.4],
  [23.6, 67.6], [23.6, 66.8], [24.1, 65.8], [22.6, 64.6], [21.2, 63.6], [21.0, 62.4], [21.2, 61.2], [19.3, 60.7],
];

/** Whether a place lies inside the outline (ray casting). */
export function inFinland(lat: number, lon: number): boolean {
  let inside = false;
  for (let i = 0, j = OUTLINE.length - 1; i < OUTLINE.length; j = i++) {
    const [xi, yi] = OUTLINE[i];
    const [xj, yj] = OUTLINE[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

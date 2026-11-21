// How wide a web-map tile is on the ground, for saying how much a fetched tile gives away about where someone looks.

const EQUATOR_KM = 40_075;

/** A Web Mercator tile's width at a latitude and zoom, in whole kilometres (at least 1). */
export const tileKmAt = (lat: number, z: number): number => Math.max(1, Math.round((EQUATOR_KM * Math.cos((lat * Math.PI) / 180)) / 2 ** z));

// Pixel reads straight from decoded file tiles, for the few hundred points a scene is screened on before anything is
// drawn (find.ts). Drawing reads patches instead (patch.ts), one dense array per file under each tile.

import type { Decoded } from "./patch";

/** One asset at one overview as decoded file tiles: the tiles around a Cesium tile, and the tile's control grid. */
export interface Raster {
  width: number;
  height: number;
  tileWidth: number;
  tileHeight: number;
  samples: number;
  nodata: number;
  /** Surface reflectance = value × scale + offset (1 and 0 for the 8-bit picture and the mask). */
  scale: number;
  offset: number;
  /** Decoded tiles keyed "tx,ty", each tileWidth × tileHeight × samples values. */
  blocks: ReadonlyMap<string, Decoded>;
  grid: Float64Array;
}

/** Pixel reads straight from decoded file tiles, for the few hundred points a scene is screened on. */
export class Sampler {
  private readonly tx0: number;
  private readonly ty0: number;
  private readonly nx: number;
  private readonly tiles: (Decoded | undefined)[];

  constructor(private readonly r: Raster) {
    const keys = [...r.blocks.keys()].map((k) => k.split(",").map(Number) as [number, number]);
    const xs = keys.map((k) => k[0]), ys = keys.map((k) => k[1]);
    this.tx0 = keys.length ? Math.min(...xs) : 0;
    this.ty0 = keys.length ? Math.min(...ys) : 0;
    this.nx = keys.length ? Math.max(...xs) - this.tx0 + 1 : 0;
    const ny = keys.length ? Math.max(...ys) - this.ty0 + 1 : 0;
    this.tiles = new Array(this.nx * ny);
    for (const [k, v] of r.blocks) {
      const [tx, ty] = k.split(",").map(Number);
      this.tiles[(ty - this.ty0) * this.nx + (tx - this.tx0)] = v;
    }
  }

  /** The value of sample ``s`` at an integer pixel; nodata outside the file or where no tile was read. */
  value(col: number, row: number, s: number): number {
    const { r } = this;
    if (col < 0 || row < 0 || col >= r.width || row >= r.height) return r.nodata;
    const tx = (col / r.tileWidth) | 0, ty = (row / r.tileHeight) | 0;
    const ix = tx - this.tx0, iy = ty - this.ty0;
    if (ix < 0 || iy < 0 || ix >= this.nx) return r.nodata;
    const tile = this.tiles[iy * this.nx + ix];
    if (!tile) return r.nodata;
    return tile[((row - ty * r.tileHeight) * r.tileWidth + (col - tx * r.tileWidth)) * r.samples + s];
  }
}

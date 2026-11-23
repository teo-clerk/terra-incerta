// A Panoramax search answer's photo, shaped as the federation's catalogue gives one (read 2026-11-23), for the unit
// and e2e tests. The defaults are an IGN photo whose pictures sit where IGN keeps them; nothing here is a real person.

export interface SampleOptions {
  id?: string;
  collection?: string;
  lon?: number;
  lat?: number;
  via?: string;
  /** The picture host and path the answer gives, before the id's laid-out part. */
  pictures?: string;
  licence?: unknown;
  providers?: unknown;
  datetime?: unknown;
  azimuth?: unknown;
  fov?: number;
}

const laidOut = (id: string) => `${id.slice(0, 2)}/${id.slice(2, 4)}/${id.slice(4, 6)}/${id.slice(6, 8)}/${id.slice(9)}`;

export function sampleFeature(o: SampleOptions = {}): Record<string, unknown> {
  const id = o.id ?? "9a479835-1331-4b8a-adce-f2173f61ffc8";
  const pictures = o.pictures ?? "https://panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net/derivates/";
  const lon = o.lon ?? 2.345091;
  const lat = o.lat ?? 48.859925;
  return {
    type: "Feature", stac_version: "1.0.0", id, collection: o.collection ?? "600d5cee-5328-4dd4-8838-5f27ef85aa59",
    geometry: { type: "Point", coordinates: [lon, lat] }, bbox: [lon, lat, lon, lat],
    providers: o.providers ?? [{ name: "A survey company", roles: ["producer"] }, { name: "For a city", roles: ["producer"] }],
    properties: {
      datetime: o.datetime ?? "2025-05-08T09:22:36.652000+00:00", license: o.licence ?? "etalab-2.0", "view:azimuth": o.azimuth ?? 28,
      "pers:interior_orientation": { field_of_view: o.fov ?? 360, sensor_array_dimensions: [12288, 6144] },
    },
    assets: {
      hd: { href: `https://panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net/main-pictures/${laidOut(id)}.jpg`, type: "image/jpeg", roles: ["data"] },
      sd: { href: `${pictures}${laidOut(id)}/sd.jpg`, type: "image/jpeg", roles: ["visual"] },
      thumb: { href: `${pictures}${laidOut(id)}/thumb.jpg`, type: "image/jpeg", roles: ["thumbnail"] },
    },
    links: [
      { rel: "license", href: "https://alliance.numerique.gouv.fr/licence-ouverte-open-licence/" },
      { rel: "via", type: "application/json", href: o.via ?? "https://panoramax.ign.fr", title: "Link to the original instance" },
    ],
  };
}

export const sampleAnswer = (...features: Record<string, unknown>[]) => ({ type: "FeatureCollection", features, links: [] });

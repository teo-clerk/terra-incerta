// The Panoramax instances whose pictures this site shows (fusion phase 8, stage 3): only those whose terms say faces
// and number plates are blurred before a photo is published (privacy review, docs/plans/2026-11-fusion-phase8.md).
// A photo from any other instance is a line with a link, and its picture is not loaded. Each entry keeps its terms'
// address, the day they were read and their words, to be read again at each phase's review; adding an instance is one
// entry. A shown picture's address is worked out here from the photo's id, never taken from the catalogue's answer.

export type PictureSize = "thumb" | "sd";

export interface Instance {
  /** The instance as the catalogue's answer names it (a photo's `via` link): an https origin. */
  via: string;
  /** What the card calls it. */
  name: string;
  /** Where its thumbnails and screen-sized pictures are: https, the host, the path's start, ending in "/". Its
   * full-size pictures sit elsewhere and are never asked for. */
  pictures: string;
  /** Its own viewer, where a photo opens by its id. */
  viewer: string;
  terms: { url: string; read: string; quote: string };
}

export const SHOWN_INSTANCES: readonly Instance[] = [
  {
    via: "https://panoramax.ign.fr", // compared with the answer's via link, not fetched
    name: "IGN's Panoramax (panoramax.ign.fr)",
    pictures: "https://panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net/derivates/",
    viewer: "https://panoramax.ign.fr", // a link, not fetched
    terms: {
      url: "https://panoramax.ign.fr/api/pages/terms-of-service/fr", // a link, not fetched
      read: "2026-11-23",
      quote: "Les photos envoyées à Panoramax peuvent comporter des visages et des plaques d'immatriculation. Ces données "
        + "personnelles sont automatiquement floutées lors de l'envoi et préalablement à leur diffusion.",
    },
  },
];

const PHOTO_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** The part of a picture's address after the instance's path: the id's first eight digits in pairs, then the rest. */
const LAID_OUT = /^[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(?:thumb|sd)\.jpg$/;
/** A host name of letters, digits and hyphens, with at least one dot and a final label that is not a number. */
const HOST = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

export const isPhotoId = (id: unknown): id is string => typeof id === "string" && PHOTO_ID.test(id);

/** The shown instance a photo's `via` link names, compared whole; null for any other. */
export function instanceOf(via: unknown): Instance | null {
  return SHOWN_INSTANCES.find((i) => i.via === via) ?? null;
}

/** A photo's picture of one size on a shown instance, as the instance lays them out; null for an odd id. */
export function pictureAddress(instance: Instance, id: string, size: PictureSize): string | null {
  if (!isPhotoId(id)) return null;
  return `${instance.pictures}${id.slice(0, 2)}/${id.slice(2, 4)}/${id.slice(4, 6)}/${id.slice(6, 8)}/${id.slice(9)}/${size}.jpg`;
}

/** Whether an address is a shown instance's thumbnail or screen-sized picture: checked again before any is asked. */
export function isShownPicture(url: string): boolean {
  return SHOWN_INSTANCES.some((i) => url.startsWith(i.pictures) && LAID_OUT.test(url.slice(i.pictures.length)));
}

/** A photo in a viewer that opens it by its id (the Panoramax viewer's own share link). */
export const viewerLink = (viewer: string, id: string): string => `${viewer}/#focus=pic&pic=${id}`;

/** Another instance's host, when its `via` is a plain https origin (no account, port, path or query); else null. */
export function otherInstanceHost(via: unknown): string | null {
  if (typeof via !== "string") return null;
  let url: URL;
  try { url = new URL(via); } catch { return null; }
  const plain = url.protocol === "https:" && !url.username && !url.password && !url.port && url.pathname === "/" && !url.search && !url.hash;
  return plain && HOST.test(url.hostname) ? url.hostname : null;
}

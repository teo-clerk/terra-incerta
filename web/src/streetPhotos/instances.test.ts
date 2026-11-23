import { describe, expect, it } from "vitest";
import { instanceOf, isPhotoId, isShownPicture, otherInstanceHost, pictureAddress, SHOWN_INSTANCES, viewerLink } from "./instances";

const ID = "9a479835-1331-4b8a-adce-f2173f61ffc8";
const IGN = SHOWN_INSTANCES[0];

describe("the instances whose pictures are shown", () => {
  it("are IGN's only today, each with its terms' address, the day they were read and the words that say it blurs", () => {
    expect(SHOWN_INSTANCES.map((i) => i.via)).toEqual(["https://panoramax.ign.fr"]);
    for (const i of SHOWN_INSTANCES) {
      expect(i.terms.url).toMatch(/^https:\/\//);
      expect(i.terms.read).toMatch(/^\d{4}-\d\d-\d\d$/);
      expect(i.terms.quote).toMatch(/flout/);
      expect(i.pictures).toMatch(/^https:\/\/[^/]+\/[a-z]+\/$/);
    }
  });

  it("are found by the photo's via link exactly, and nothing else is", () => {
    expect(instanceOf("https://panoramax.ign.fr")).toBe(IGN);
    for (const via of ["https://panoramax.ign.fr/", "http://panoramax.ign.fr", "https://panoramax.ign.fr.example.org", "https://panoramax.openstreetmap.fr"]) {
      expect(instanceOf(via), via).toBeNull();
    }
  });

  it("lay out a photo's pictures from its id, under the instance's own host and path", () => {
    expect(pictureAddress(IGN, ID, "thumb")).toBe("https://panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net/derivates/9a/47/98/35/1331-4b8a-adce-f2173f61ffc8/thumb.jpg");
    expect(pictureAddress(IGN, ID, "sd")).toBe("https://panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net/derivates/9a/47/98/35/1331-4b8a-adce-f2173f61ffc8/sd.jpg");
    expect(pictureAddress(IGN, "../../main-pictures", "sd")).toBeNull();
  });

  it("know their own pictures again before any is asked for, and no other address", () => {
    expect(isShownPicture(pictureAddress(IGN, ID, "thumb")!)).toBe(true);
    expect(isShownPicture(pictureAddress(IGN, ID, "sd")!)).toBe(true);
    for (const url of [
      "https://panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net/main-pictures/9a/47/98/35/1331-4b8a-adce-f2173f61ffc8.jpg",
      "https://panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net/derivates/9a/47/98/35/1331-4b8a-adce-f2173f61ffc8/hd.jpg",
      "https://panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net/derivates/9a/47/98/35/1331-4b8a-adce-f2173f61ffc8/thumb.jpg?x=1",
      "https://panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net/derivates/../main-pictures/9a/47/98/35/1331-4b8a-adce-f2173f61ffc8/sd.jpg",
      "https://panoramax.openstreetmap.fr/derivates/9a/47/98/35/1331-4b8a-adce-f2173f61ffc8/thumb.jpg",
      "http://panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net/derivates/9a/47/98/35/1331-4b8a-adce-f2173f61ffc8/thumb.jpg",
    ]) expect(isShownPicture(url), url).toBe(false);
  });

  it("open a photo in the instance's own viewer by its id", () => {
    expect(viewerLink(IGN.viewer, ID)).toBe("https://panoramax.ign.fr/#focus=pic&pic=9a479835-1331-4b8a-adce-f2173f61ffc8");
  });
});

describe("another instance's name", () => {
  it("is the host of a plain https origin, or nothing", () => {
    expect(otherInstanceHost("https://panoramax.openstreetmap.fr")).toBe("panoramax.openstreetmap.fr");
    expect(otherInstanceHost("https://panoramax.mapcomplete.org/")).toBe("panoramax.mapcomplete.org");
    for (const via of ["http://panoramax.openstreetmap.fr", "https://user:pw@example.org", "https://example.org:8443", "https://example.org/path",
      "https://example.org/?q=1", "javascript:alert(1)", "https://localhost", "https://192.168.1.1", "", 7]) {
      expect(otherInstanceHost(via), String(via)).toBeNull();
    }
  });
});

describe("a photo's id", () => {
  it("is a lower-case UUID", () => {
    expect(isPhotoId(ID)).toBe(true);
    expect(isPhotoId(ID.toUpperCase())).toBe(false);
    expect(isPhotoId(`${ID}/x`)).toBe(false);
    expect(isPhotoId(null)).toBe(false);
  });
});

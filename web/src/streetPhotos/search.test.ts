import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_ANSWER_BYTES, photosOf, searchPhotos, searchUrl } from "./search";
import { sampleAnswer, sampleFeature } from "./sample";

const AT = { lat: 48.859925, lon: 2.345091 };
const NOW = Date.parse("2026-11-23T10:00:00Z");
const OSM = { via: "https://panoramax.openstreetmap.fr", pictures: "https://panoramax.openstreetmap.fr/derivates/", licence: "CC-BY-SA-4.0", fov: 65 };
const id = (n: number) => `${String(n).padStart(8, "0")}-1331-4b8a-adce-f2173f61ffc8`;
const found = (...f: Record<string, unknown>[]) => photosOf(sampleAnswer(...f), AT.lat, AT.lon, NOW);

afterEach(() => { vi.unstubAllGlobals(); });

describe("the search", () => {
  it("sends the point rounded to 4 decimals, longitude first, with its 40 m reach and nothing else", () => {
    expect(searchUrl(48.8599251, 2.3450909)).toBe("https://api.panoramax.xyz/api/search?place_position=2.3451,48.8599&place_distance=0-40&limit=12");
    expect(searchUrl(-33.86786, 151.20732)).toBe("https://api.panoramax.xyz/api/search?place_position=151.2073,-33.8679&place_distance=0-40&limit=12");
  });

  it("asks with no cookie, no referrer and no cache, and reads the answer as JSON", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify(sampleAnswer()), { headers: { "content-type": "application/geo+json" } }));
    vi.stubGlobal("fetch", fetcher);
    expect(await searchPhotos(AT.lat, AT.lon, new AbortController().signal)).toEqual(sampleAnswer());
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(searchUrl(AT.lat, AT.lon));
    expect(init).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", redirect: "error" });
    expect(init.headers).toBeUndefined();
  });

  it("says a refusal, an unreadable answer and one past the cap", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("busy", { status: 503 })));
    await expect(searchPhotos(AT.lat, AT.lon, new AbortController().signal)).rejects.toThrow("Panoramax answered 503.");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>")));
    await expect(searchPhotos(AT.lat, AT.lon, new AbortController().signal)).rejects.toThrow("Panoramax's answer could not be read.");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("x".repeat(MAX_ANSWER_BYTES + 1))));
    await expect(searchPhotos(AT.lat, AT.lon, new AbortController().signal)).rejects.toThrow(/larger than/);
  });
});

describe("the photos found", () => {
  it("show an IGN photo whose pictures are where IGN keeps them, with its date, distance, heading, authors and licence", () => {
    const { shown, listed } = found(sampleFeature({ azimuth: 45, fov: 70 }));
    expect(listed).toEqual([]);
    expect(shown).toHaveLength(1);
    const p = shown[0];
    expect(p.pictures?.thumb).toBe("https://panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net/derivates/9a/47/98/35/1331-4b8a-adce-f2173f61ffc8/thumb.jpg");
    expect(p.pictures?.instance.via).toBe("https://panoramax.ign.fr");
    expect(p.page).toBe("https://panoramax.ign.fr/#focus=pic&pic=9a479835-1331-4b8a-adce-f2173f61ffc8");
    expect(p.takenMs).toBe(Date.parse("2025-05-08T09:22:36.652Z"));
    expect(p.distanceM).toBeLessThan(1);
    expect(p.headingDeg).toBe(45);
    expect(p.is360).toBe(false);
    expect(p.authors).toEqual(["A survey company", "For a city"]);
    expect(p.licence).toEqual({ id: "etalab-2.0", name: "Licence Ouverte 2.0 (Etalab)", url: "https://alliance.numerique.gouv.fr/licence-ouverte-open-licence/" });
  });

  it("list a photo from an instance that is not shown, with a link to it there, and load none of its pictures", () => {
    const { shown, listed } = found(sampleFeature({ id: id(1), collection: "c-osm", ...OSM }));
    expect(shown).toEqual([]);
    expect(listed[0].pictures).toBeNull();
    expect(listed[0].instanceHost).toBe("panoramax.openstreetmap.fr");
    expect(listed[0].page).toBe(`https://panoramax.openstreetmap.fr/#focus=pic&pic=${id(1)}`);
    expect(listed[0].licence.name).toBe("CC BY-SA 4.0");
  });

  it("list, not show, a photo naming IGN whose pictures the answer puts anywhere else", () => {
    for (const pictures of ["https://evil.example.org/derivates/", "https://panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net/main-pictures/",
      "http://panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net/derivates/"]) {
      const { shown, listed } = found(sampleFeature({ pictures }));
      expect(shown, pictures).toEqual([]);
      expect(listed[0].pictures, pictures).toBeNull();
      expect(listed[0].page).toBe("https://panoramax.ign.fr/#focus=pic&pic=9a479835-1331-4b8a-adce-f2173f61ffc8");
    }
  });

  it("list, not show, a photo with a licence this site does not know or with no author", () => {
    expect(found(sampleFeature({ licence: "proprietary" })).listed[0].licence).toEqual({ id: "proprietary", name: "proprietary", url: null });
    expect(found(sampleFeature({ licence: "<b>x</b>" })).listed[0].licence.name).toBe("not given");
    expect(found(sampleFeature({ providers: [] })).listed).toHaveLength(1);
  });

  it("keep one photo per pass, the nearest, nearest passes first; at most six shown and six listed", () => {
    const near = sampleFeature({ id: id(1), collection: "a", lat: AT.lat + 0.0001 });
    const nearer = sampleFeature({ id: id(2), collection: "a", lat: AT.lat + 0.00005 });
    const other = sampleFeature({ id: id(3), collection: "b", lat: AT.lat + 0.0002 });
    expect(found(near, other, nearer).shown.map((p) => p.id)).toEqual([id(2), id(3)]);
    const many = Array.from({ length: 9 }, (_, i) => sampleFeature({ id: id(10 + i), collection: `s${i}` }));
    const others = Array.from({ length: 9 }, (_, i) => sampleFeature({ id: id(30 + i), collection: `o${i}`, ...OSM }));
    const r = found(...many, ...others);
    expect([r.shown.length, r.listed.length, r.total]).toEqual([6, 6, 18]);
  });

  it("leave out a photo with an odd id or place, or farther than the search reaches, and refuse an answer with no list", () => {
    const odd = [sampleFeature({ id: "../x" }), sampleFeature({ lat: Number.NaN }), sampleFeature({ lat: AT.lat + 0.001 }),
      { ...sampleFeature(), geometry: null }, null, "photo"];
    expect(photosOf(sampleAnswer(...(odd as Record<string, unknown>[])), AT.lat, AT.lon, NOW).total).toBe(0);
    expect(() => photosOf({ features: "none" }, AT.lat, AT.lon, NOW)).toThrow("Panoramax's answer could not be read.");
  });

  it("keep authors' display names only, plain, short, each once, three at most; a 360° photo says so; an odd time or heading is none", () => {
    const p = found(sampleFeature({
      providers: [{ name: `A${String.fromCodePoint(0x202e)}` }, { name: " Same " }, { name: "same" }, { name: "x".repeat(80) }, { name: "Fourth" }, { name: 7 }, "x", { id: "only-an-id" }],
      datetime: "2031-01-01T00:00:00Z", azimuth: 400, fov: 360,
    })).shown[0];
    expect(p.authors).toEqual(["Same", "x".repeat(60), "Fourth"]);
    // A soft hyphen, a tag character, piled accents, a line separator, a private character: each name dropped whole.
    const cp = (...n: number[]) => String.fromCodePoint(...n);
    const odd = found(sampleFeature({ providers: [{ name: `Soft${cp(0xad)}hyphen` }, { name: `Tag${cp(0xe0041)}` }, { name: `Z${cp(0x301, 0x302, 0x303)}algo` },
      { name: `Line${cp(0x2028)}break` }, { name: `Private${cp(0xe000)}` }, { name: `Jos${cp(0xe9)} ${cp(0xc5)}sa` }] })).shown[0];
    expect(odd.authors).toEqual([`Jos${cp(0xe9)} ${cp(0xc5)}sa`]);
    expect(p.moreAuthors).toBe(0);
    expect(p.is360).toBe(true);
    expect(p.takenMs).toBeNull();
    expect(p.headingDeg).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { loadFeedFile } from "./load";

const file = {
  feed: "launches", version: 1, generated: "2026-11-22T12:05:00Z", true_at: "2026-11-22T12:00:00Z",
  source: "Launch Library 2", licence: "Free to use", attribution: "The Space Devs", partial: [], records: [{ id: "a" }],
};
const isRecords = (v: unknown): v is { id: string }[] => Array.isArray(v) && v.every((r) => typeof (r as { id?: unknown }).id === "string");
const answering = (body: unknown, status = 200) => async (url: string, init?: RequestInit) => {
  answering.asked = { url, init };
  return new Response(JSON.stringify(body), { status });
};
answering.asked = null as { url: string; init?: RequestInit } | null;
const signal = new AbortController().signal;

describe("loading a feed file", () => {
  it("returns its times, credits and records once its envelope and records check out", async () => {
    const f = await loadFeedFile("launches", isRecords, signal, { url: "/data/feeds/launches.json", fetcher: answering(file) });
    expect(f.trueAt.toISOString()).toBe("2026-11-22T12:00:00.000Z");
    expect(f.attribution).toBe("The Space Devs");
    expect(f.records).toEqual([{ id: "a" }]);
    expect(answering.asked?.init).toMatchObject({ credentials: "omit" });
  });

  it("refuses another feed's file, a malformed envelope and records its guard rejects", async () => {
    await expect(loadFeedFile("fires", isRecords, signal, { url: "x", fetcher: answering(file) })).rejects.toThrow("not in the expected form");
    await expect(loadFeedFile("launches", isRecords, signal, { url: "x", fetcher: answering({ ...file, true_at: "today" }) })).rejects.toThrow();
    await expect(loadFeedFile("launches", isRecords, signal, { url: "x", fetcher: answering({ ...file, records: [{ id: 1 }] }) })).rejects.toThrow();
  });

  it("says the file's answer when it is missing", async () => {
    await expect(loadFeedFile("launches", isRecords, signal, { url: "x", fetcher: answering("", 404) })).rejects.toThrow("answered 404");
  });
});

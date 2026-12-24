// The one story the landing view offers, chosen from what the page has already loaded (no request of its own).
// A wildfire comes first, because its card holds the site's best picture: the same place at 10 m before and after.
// Then today's strongest storm or quake, then a place worth a look, one per day. A story the visitor dismissed is not
// offered again; the next one is.

import { hectares, isPlannedBurn, leadEvent, leadLine } from "../events/describe";
import type { EarthEvent } from "../events/types";
import { formatDate } from "../lib/format";
import { SIGHTS, type Sight } from "../place/sights";

const DAY_MS = 86_400_000;

/** A fire is offered only once it was first reported at least this long ago: Sentinel-2 passes over a place about
 * every five days, so before that there may be no clear picture after the fire began to compare with. */
export const STORY_FIRE_MIN_DAYS = 5;

export type Story = { kind: "event"; id: string; event: EarthEvent } | { kind: "sight"; id: string; sight: Sight };

/** An event's id is already unique ("eonet-…", "usgs-…"); a place's is prefixed so the two never collide. */
export function storyId(item: EarthEvent | Sight): string {
  return "feed" in item ? item.id : `sight-${item.id}`;
}

const reportedAt = (e: EarthEvent): number => e.reports[e.reports.length - 1].at;

/** Wildfires old enough for a picture after them, largest first; a fire with no reported size after any with one,
 * and the most recently reported first among equals. */
function wildfires(events: readonly EarthEvent[], now: number): EarthEvent[] {
  const oldEnough = (e: EarthEvent) => now - e.reports[0].at >= STORY_FIRE_MIN_DAYS * DAY_MS;
  const size = (e: EarthEvent) => hectares(e) ?? -1;
  return events
    .filter((e) => e.kind === "fire" && !isPlannedBurn(e) && oldEnough(e))
    .sort((a, b) => size(b) - size(a) || reportedAt(b) - reportedAt(a));
}

/** Today's place worth a look (the same all day, UTC), or the next one not dismissed; null once all were. */
export function sightOfTheDay(now: number, dismissed: ReadonlySet<string>, sights: readonly Sight[] = SIGHTS): Sight | null {
  if (!sights.length) return null;
  const first = Math.floor(now / DAY_MS) % sights.length;
  for (let i = 0; i < sights.length; i++) {
    const s = sights[(first + i) % sights.length];
    if (!dismissed.has(storyId(s))) return s;
  }
  return null;
}

export function chooseStory(events: readonly EarthEvent[], now: number, dismissed: ReadonlySet<string>): Story | null {
  const open = events.filter((e) => !dismissed.has(e.id));
  const fire = wildfires(open, now)[0];
  if (fire) return { kind: "event", id: fire.id, event: fire };
  const lead = leadEvent(open, now);
  if (lead) return { kind: "event", id: lead.id, event: lead };
  const sight = sightOfTheDay(now, dismissed);
  return sight ? { kind: "sight", id: storyId(sight), sight } : null;
}

/** The invitation's title and one line: for a fire, when it began and how large, and that its card can compare the
 * ground before and after; for a storm or a quake, its strength and age; for a place, the first sentence of why. */
export function storyWords(story: Story, now: number): { title: string; line: string } {
  if (story.kind === "sight") {
    const why = story.sight.why;
    const end = why.search(/\.(\s|$)/);
    return { title: story.sight.name, line: end < 0 ? why : why.slice(0, end + 1) };
  }
  const e = story.event;
  if (e.kind !== "fire") return { title: e.title, line: leadLine(e, now) };
  const ha = hectares(e);
  // Numbers keep their units on the same line (no-break spaces).
  const size = ha === null ? "" : `, about ${Math.round(ha).toLocaleString("en-GB")}\u00a0ha`;
  return { title: e.title, line: `First reported ${formatDate(new Date(e.reports[0].at))}${size}. Its card can look for 10\u00a0m pictures from before and after it.` };
}

/** Whether a story can be told in chapters: a wildfire or a storm (stories/). */
export const canPlay = (s: Story): boolean => s.kind === "event" && (s.event.kind === "fire" || s.event.kind === "storm");

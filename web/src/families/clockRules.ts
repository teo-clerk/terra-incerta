// The clock rules' spans of time, shared by each family's drawing rule (launch.ts, perimeter.ts, flood.ts, fire.ts, cyclone.ts)
// and the clock's family spans (familySpans.ts). Constants only: the landing page imports this, never the families.

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** A launch is drawn while the clock is up to 14 days before it and a day after it. */
export const LAUNCH_SHOWN_BEFORE_MS = DAY_MS;
export const LAUNCH_SHOWN_AFTER_MS = 14 * DAY_MS;
/** A perimeter is drawn while the clock is within two days of the file's time: it is a snapshot, not a history. */
export const PERIMETER_SHOWN_WITHIN_MS = 48 * HOUR_MS;
/** A flood extent is drawn from its image's time until this long after it: the feed's own window (floods.py). */
export const FLOOD_SHOWN_FOR_MS = 90 * DAY_MS;
/** Past this long after the file's time none is drawn: by then a newer map may have replaced or emptied any of them. */
export const FLOOD_FILE_TRUSTED_MS = 7 * DAY_MS;
/** An image older than this is drawn fainter, and its words say the water may have gone. */
export const FLOOD_RECENT_MS = 7 * DAY_MS;
/** How long after its last detection a fire is still drawn. */
export const FIRE_SHOWN_AFTER_LAST_MS = DAY_MS;
/** How near its file's time a cyclone with no track is drawn, and how long after it one with no forecast stays. */
export const CYCLONE_TRACKLESS_WITHIN_MS = DAY_MS;

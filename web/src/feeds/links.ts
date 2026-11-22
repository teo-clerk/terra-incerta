// The links a feed file may carry into an href (fusion phase 4): https, with a host and no credentials, as the jobs keep
// them (src/eoatlas/feeds/outside.py); checked again here, since this is the last step before the page uses one.

export function isHttpsLink(v: unknown): v is string {
  if (typeof v !== "string" || v.length === 0 || v.length > 500 || /[\u0000-\u001f\u007f]/.test(v)) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && u.hostname !== "" && u.username === "" && u.password === "";
  } catch {
    return false;
  }
}

export const isHttpsOrNull = (v: unknown): v is string | null => v === null || isHttpsLink(v);

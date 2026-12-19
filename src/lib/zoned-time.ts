/**
 * Conversions between stored instants (ISO, UTC) and the value of a
 * `<input type="datetime-local">` expressed in a church's time zone.
 */

const pad = (value: number) => String(value).padStart(2, "0");

function wallClock(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
  return Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second"));
}

/** "2027-01-10T09:00" in `timeZone` for an ISO instant; "" for null. */
export function toZonedInput(iso: string | null, timeZone: string): string {
  if (!iso) return "";
  const local = new Date(wallClock(new Date(iso), timeZone));
  return `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
}

/** ISO instant for a "YYYY-MM-DDTHH:MM" wall-clock value in `timeZone`; `null` when malformed. */
export function fromZonedInput(value: string, timeZone: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const asUtc = Date.UTC(year, month - 1, day, hour, minute);
  if (Number.isNaN(asUtc)) return null;
  // Offset of the zone at that moment; a second pass settles daylight-saving edges.
  let instant = asUtc - (wallClock(new Date(asUtc), timeZone) - asUtc);
  instant = asUtc - (wallClock(new Date(instant), timeZone) - instant);
  return new Date(instant).toISOString();
}

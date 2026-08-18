/**
 * The daily collection schedule.
 *
 * The run is due at 10:00 Asia/Jerusalem every day, year round. Israel moves
 * between UTC+2 and UTC+3, so the corresponding UTC instant shifts twice a year
 * and cannot be hard-coded. Every calculation here derives the offset from the
 * zone itself at the relevant moment.
 */

export const SCHEDULED_HOUR = 10;
export const TIMEZONE = "Asia/Jerusalem";

/** Minutes Asia/Jerusalem is ahead of UTC at a given instant (120 or 180). */
export function jerusalemOffsetMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIMEZONE,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);

  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  // Intl renders hour 24 for midnight in some runtimes; normalize it.
  const hour = get("hour") % 24;

  const localAsUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    hour,
    get("minute"),
    get("second"),
  );
  const actual = Math.floor(at.getTime() / 1000) * 1000;
  return Math.round((localAsUtc - actual) / 60_000);
}

/** The current wall-clock hour in Jerusalem, 0–23. */
export function jerusalemHour(at = new Date()): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: TIMEZONE,
      hour: "2-digit",
      hour12: false,
    }).format(at),
  ) % 24;
}

/**
 * The next instant at which it is 10:00 in Jerusalem.
 *
 * The offset is re-derived for the candidate day so the answer stays correct
 * across a DST boundary, including the night the clocks move.
 */
export function nextScheduledRun(now = new Date()): Date {
  const offset = jerusalemOffsetMinutes(now);
  const localNow = new Date(now.getTime() + offset * 60_000);

  const todayLocalTarget = Date.UTC(
    localNow.getUTCFullYear(),
    localNow.getUTCMonth(),
    localNow.getUTCDate(),
    SCHEDULED_HOUR,
    0,
    0,
  );

  const candidate = (localTargetMs: number): Date => {
    // Re-derive the offset near the candidate instant: the day in question may
    // sit on the other side of a clock change.
    const approx = new Date(localTargetMs - offset * 60_000);
    const dayOffset = jerusalemOffsetMinutes(approx);
    return new Date(localTargetMs - dayOffset * 60_000);
  };

  const today = candidate(todayLocalTarget);
  if (today.getTime() > now.getTime()) return today;
  return candidate(todayLocalTarget + 86_400_000);
}

/** Whether a run already happened today, Jerusalem time. */
export function isSameJerusalemDay(a: Date, b: Date): boolean {
  const format = (date: Date) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  return format(a) === format(b);
}

/** "בעוד 4 שעות ו-12 דקות" for the countdown. */
export function formatCountdownHe(msRemaining: number): string {
  if (msRemaining <= 0) return "כעת";
  const totalMinutes = Math.floor(msRemaining / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) return `בעוד ${minutes} דקות`;
  if (minutes === 0) return hours === 1 ? "בעוד שעה" : `בעוד ${hours} שעות`;
  const hourPart = hours === 1 ? "שעה" : `${hours} שעות`;
  return `בעוד ${hourPart} ו-${minutes} דקות`;
}

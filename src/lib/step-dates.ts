// Days for repair steps, in shop time (Asia/Colombo, UTC+5:30, no DST), so a
// step entered late can be put on the day it really happened. Used on both
// the server and in the browser.

const COLOMBO_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;

/** The Colombo calendar day of an instant, as YYYY-MM-DD. */
export function colomboDay(date: Date | string | number): string {
  return new Date(new Date(date).getTime() + COLOMBO_OFFSET_MS).toISOString().slice(0, 10);
}

/** Today in Colombo, as YYYY-MM-DD. */
export function colomboToday(): string {
  return colomboDay(Date.now());
}

/** Whether a string is a real YYYY-MM-DD day. */
export function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Midnight at the start of a Colombo day, as an instant. */
function dayStart(day: string): number {
  return Date.parse(`${day}T00:00:00Z`) - COLOMBO_OFFSET_MS;
}

/**
 * An instant on `day` for a step entered late: the time of day it is now (so
 * steps entered one after another stay in order) or that of `clockOf`, kept after `after` and
 * before `before` when those fall on the same day. Null when it can't fit
 * between them.
 */
export function instantOnDay(
  day: string,
  opts: { after?: Date | null; before?: Date | null; clockOf?: Date } = {},
): Date | null {
  const start = dayStart(day);
  const end = start + DAY_MS - 1;
  // The time of day: now, or that of `clockOf` (a step being moved keeps its time).
  const clock = ((opts.clockOf?.getTime() ?? Date.now()) + COLOMBO_OFFSET_MS) % DAY_MS;
  let at = start + clock;
  const after = opts.after?.getTime();
  const before = opts.before?.getTime();
  if (after != null && at <= after) at = Math.max(after + 60_000, start);
  if (before != null && at >= before) at = Math.min(before - 60_000, end);
  if (at < start || at > end) return null;
  if (after != null && at <= after) return null;
  if (before != null && at >= before) return null;
  return new Date(at);
}

/** "Mon 8 Dec" for a YYYY-MM-DD day. */
export function dayLabel(day: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`));
}

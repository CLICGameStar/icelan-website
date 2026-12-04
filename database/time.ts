/**
 * Speedrun time helpers. Times are stored in `match_slots.score` as seconds (REAL).
 * Pure functions, safe to import from server and client code.
 */

/**
 * Parses "1:23.456", "83.5", "1:02:03.5" (h:m:s), also accepts a comma as decimal separator.
 * Returns seconds rounded to the millisecond, or null if the input is not a valid time.
 */
export function parseTime(input: string): number | null {
  const s = input.trim().replace(",", ".");
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(s)) return null;

  const parts = s.split(":");
  const seconds = Number(parts[parts.length - 1]);
  const minutes = parts.length >= 2 ? Number(parts[parts.length - 2]) : 0;
  const hours = parts.length === 3 ? Number(parts[0]) : 0;

  if (parts.length >= 2 && seconds >= 60) return null;
  if (parts.length === 3 && minutes >= 60) return null;

  const total = Math.round((hours * 3600 + minutes * 60 + seconds) * 1000) / 1000;
  return total > 0 ? total : null;
}

/** Formats seconds as `m:ss.mmm` (or `h:mm:ss.mmm` from one hour up). */
export function formatTime(totalSeconds: number): string {
  const ms = Math.round(totalSeconds * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const milli = ms % 1000;

  const ss = s.toString().padStart(2, "0");
  const mmm = milli.toString().padStart(3, "0");
  return h > 0
    ? `${h}:${m.toString().padStart(2, "0")}:${ss}.${mmm}`
    : `${m}:${ss}.${mmm}`;
}

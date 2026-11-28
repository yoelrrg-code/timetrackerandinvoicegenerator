/**
 * Date helpers. Entry dates ("YYYY-MM-DD") are always expressed in the
 * device's local calendar, never UTC: `toISOString()` returns the UTC date,
 * which lands evening entries on the next day for users west of UTC.
 * Full timestamps sent to the API remain ISO 8601 UTC strings.
 */

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^(\d{1,2}):(\d{2})$/;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** Formats a Date as a local calendar date key ("YYYY-MM-DD"). */
export function toLocalDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * Returns the local date key of an ISO timestamp, or an empty string when the
 * timestamp is missing or invalid.
 */
export function isoToLocalDateKey(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : toLocalDateKey(date);
}

/**
 * Returns the date key of a time entry: its stored `entry_date` (trimmed to
 * the date part) or, as a fallback, the local date of its start timestamp.
 */
export function entryDateKey(entryDate: string | null | undefined, startIso: string | null | undefined): string {
  if (entryDate) return entryDate.split('T')[0];
  return isoToLocalDateKey(startIso);
}

/**
 * Builds a local Date from a date key ("YYYY-MM-DD") and a time ("HH:MM").
 * Returns null when either part is malformed or out of range.
 */
export function parseLocalDateTime(dateKey: string, time: string): Date | null {
  const dateMatch = DATE_KEY_PATTERN.exec(dateKey);
  const timeMatch = TIME_PATTERN.exec(time);
  if (!dateMatch || !timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]) - 1;
  const day = Number(dateMatch[3]);
  const hours = Number(timeMatch[1]);
  const minutes = Number(timeMatch[2]);
  if (hours > 23 || minutes > 59) return null;

  const date = new Date(year, month, day, hours, minutes, 0, 0);
  // Reject dates that overflowed (e.g. Feb 30 -> Mar 2).
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return null;
  return date;
}

export type ManualRangeResult =
  | { ok: true; startIso: string; endIso: string }
  | { ok: false; error: string };

/**
 * Validates a same-day manual entry range and converts it to ISO timestamps.
 * The end time must be strictly after the start time; overnight spans are
 * not supported because the form only has a single date.
 */
export function buildManualRange(dateKey: string, startTime: string, endTime: string): ManualRangeResult {
  const start = parseLocalDateTime(dateKey, startTime);
  const end = parseLocalDateTime(dateKey, endTime);
  if (!start) return { ok: false, error: 'Enter a valid date and start time.' };
  if (!end) return { ok: false, error: 'Enter a valid end time.' };
  if (end.getTime() <= start.getTime()) {
    return { ok: false, error: 'End time must be after start time.' };
  }
  return { ok: true, startIso: start.toISOString(), endIso: end.toISOString() };
}

/**
 * Whole seconds elapsed since `startIso`, computed from wall-clock time so it
 * never drifts. Returns 0 for missing, invalid or future start timestamps.
 */
export function elapsedSecondsSince(startIso: string | null | undefined, nowMs: number = Date.now()): number {
  if (!startIso) return 0;
  const startMs = new Date(startIso).getTime();
  if (Number.isNaN(startMs)) return 0;
  return Math.max(0, Math.floor((nowMs - startMs) / 1000));
}

/** Splits seconds into whole h/m/s; non-finite or negative input is treated as 0. */
function splitDuration(seconds: number): { h: number; m: number; s: number } {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return {
    h: Math.floor(safe / 3600),
    m: Math.floor((safe % 3600) / 60),
    s: safe % 60,
  };
}

/** Formats a number of seconds as "HH:MM:SS". */
export function formatDuration(seconds: number): string {
  const { h, m, s } = splitDuration(seconds);
  return [h, m, s].map(pad2).join(':');
}

/** Spoken form of a duration for screen readers ("1 hour, 5 minutes, 3 seconds"). Zero units are omitted. */
export function formatDurationForAccessibility(seconds: number): string {
  const { h, m, s } = splitDuration(seconds);
  const parts: string[] = [];
  if (h > 0) parts.push(`${h} ${h === 1 ? 'hour' : 'hours'}`);
  if (m > 0) parts.push(`${m} ${m === 1 ? 'minute' : 'minutes'}`);
  if (s > 0 || parts.length === 0) parts.push(`${s} ${s === 1 ? 'second' : 'seconds'}`);
  return parts.join(', ');
}

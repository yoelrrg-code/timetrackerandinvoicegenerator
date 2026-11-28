/**
 * Runs in America/Bogota (UTC-5, no DST), set by jest/timezone-environment.js.
 */
import {
  buildManualRange,
  elapsedSecondsSince,
  entryDateKey,
  formatDuration,
  formatDurationForAccessibility,
  isoToLocalDateKey,
  parseLocalDateTime,
  toLocalDateKey,
} from '../date';

describe('test time zone', () => {
  it('is UTC-5 all year round', () => {
    expect(new Date('2024-01-15T12:00:00Z').getTimezoneOffset()).toBe(300);
    expect(new Date('2024-07-15T12:00:00Z').getTimezoneOffset()).toBe(300);
  });
});

describe('toLocalDateKey', () => {
  it('does not roll over to the next day at 23:30 local time', () => {
    const lateEvening = new Date(2024, 2, 15, 23, 30);
    // The UTC date is already the next day; the local key must not follow it.
    expect(lateEvening.toISOString().slice(0, 10)).toBe('2024-03-16');
    expect(toLocalDateKey(lateEvening)).toBe('2024-03-15');
  });

  it('uses the local calendar for a UTC instant after local midnight in UTC', () => {
    expect(toLocalDateKey(new Date('2024-03-16T04:30:00Z'))).toBe('2024-03-15');
  });

  it('pads month and day', () => {
    expect(toLocalDateKey(new Date(2024, 0, 5, 12, 0))).toBe('2024-01-05');
  });

  it('handles new year boundaries', () => {
    expect(toLocalDateKey(new Date(2024, 11, 31, 23, 59))).toBe('2024-12-31');
  });
});

describe('isoToLocalDateKey', () => {
  it('converts a UTC timestamp to the local date', () => {
    expect(isoToLocalDateKey('2024-03-16T04:30:00Z')).toBe('2024-03-15');
    expect(isoToLocalDateKey('2024-03-16T05:00:00Z')).toBe('2024-03-16');
  });

  it('honors explicit offsets in the timestamp', () => {
    expect(isoToLocalDateKey('2024-03-15T23:30:00-05:00')).toBe('2024-03-15');
  });

  it.each([null, undefined, '', 'not a date', '2024-13-45T00:00:00Z'])(
    'returns an empty string for %p',
    (iso) => {
      expect(isoToLocalDateKey(iso)).toBe('');
    }
  );
});

describe('entryDateKey', () => {
  it('prefers the stored entry date', () => {
    expect(entryDateKey('2024-03-15', '2024-03-20T12:00:00Z')).toBe('2024-03-15');
  });

  it('trims a stored entry date to its date part without converting it', () => {
    expect(entryDateKey('2024-03-15T00:00:00Z', null)).toBe('2024-03-15');
  });

  it('falls back to the local date of the start timestamp', () => {
    expect(entryDateKey(null, '2024-03-16T04:30:00Z')).toBe('2024-03-15');
    expect(entryDateKey('', '2024-03-16T04:30:00Z')).toBe('2024-03-15');
    expect(entryDateKey(undefined, '2024-03-16T04:30:00Z')).toBe('2024-03-15');
  });

  it('returns an empty string when nothing is available', () => {
    expect(entryDateKey(null, null)).toBe('');
    expect(entryDateKey(null, 'garbage')).toBe('');
  });
});

describe('parseLocalDateTime', () => {
  it('builds a local date', () => {
    const date = parseLocalDateTime('2024-03-15', '09:05');
    expect(date).not.toBeNull();
    expect(date!.getFullYear()).toBe(2024);
    expect(date!.getMonth()).toBe(2);
    expect(date!.getDate()).toBe(15);
    expect(date!.getHours()).toBe(9);
    expect(date!.getMinutes()).toBe(5);
    expect(date!.toISOString()).toBe('2024-03-15T14:05:00.000Z');
  });

  it('accepts single digit hours and the edges of the day', () => {
    expect(parseLocalDateTime('2024-03-15', '9:05')?.getHours()).toBe(9);
    expect(parseLocalDateTime('2024-03-15', '00:00')?.toISOString()).toBe('2024-03-15T05:00:00.000Z');
    expect(parseLocalDateTime('2024-03-15', '23:59')?.toISOString()).toBe('2024-03-16T04:59:00.000Z');
  });

  it('accepts Feb 29 in a leap year only', () => {
    expect(parseLocalDateTime('2024-02-29', '10:00')).not.toBeNull();
    expect(parseLocalDateTime('2023-02-29', '10:00')).toBeNull();
  });

  it.each([
    ['2024-02-30', 'Feb 30'],
    ['2024-04-31', 'Apr 31'],
    ['2024-13-01', '13th month'],
    ['2024-00-10', 'month zero'],
    ['2024-03-00', 'day zero'],
    ['2024-3-5', 'unpadded date'],
    ['15/03/2024', 'wrong format'],
    [' 2024-03-15', 'leading whitespace'],
    ['', 'empty date'],
  ])('rejects the invalid date %p (%s)', (dateKey) => {
    expect(parseLocalDateTime(dateKey, '10:00')).toBeNull();
  });

  it.each(['24:00', '12:60', '12:5', '123:00', 'ab:cd', '12-30', '', '-1:00'])(
    'rejects the invalid time %p',
    (time) => {
      expect(parseLocalDateTime('2024-03-15', time)).toBeNull();
    }
  );
});

describe('buildManualRange', () => {
  it('converts a valid same-day range to UTC ISO timestamps', () => {
    expect(buildManualRange('2024-03-15', '09:00', '17:30')).toEqual({
      ok: true,
      startIso: '2024-03-15T14:00:00.000Z',
      endIso: '2024-03-15T22:30:00.000Z',
    });
  });

  it('keeps a late evening range on the chosen local day', () => {
    const result = buildManualRange('2024-03-15', '20:00', '23:30');
    expect(result).toEqual({
      ok: true,
      startIso: '2024-03-16T01:00:00.000Z',
      endIso: '2024-03-16T04:30:00.000Z',
    });
    if (result.ok) expect(isoToLocalDateKey(result.startIso)).toBe('2024-03-15');
  });

  it('rejects an end time equal to the start time', () => {
    expect(buildManualRange('2024-03-15', '09:00', '09:00')).toEqual({
      ok: false,
      error: 'End time must be after start time.',
    });
  });

  it('rejects an end time before the start time', () => {
    expect(buildManualRange('2024-03-15', '17:00', '09:00')).toEqual({
      ok: false,
      error: 'End time must be after start time.',
    });
  });

  it('rejects an invalid date or start time', () => {
    expect(buildManualRange('2024-02-30', '09:00', '10:00')).toEqual({
      ok: false,
      error: 'Enter a valid date and start time.',
    });
    expect(buildManualRange('2024-03-15', '25:00', '10:00')).toEqual({
      ok: false,
      error: 'Enter a valid date and start time.',
    });
  });

  it('rejects an invalid end time', () => {
    expect(buildManualRange('2024-03-15', '09:00', '9:60')).toEqual({
      ok: false,
      error: 'Enter a valid end time.',
    });
  });
});

describe('elapsedSecondsSince', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('computes whole seconds from an injected now', () => {
    const now = Date.parse('2024-03-15T10:01:05.999Z');
    expect(elapsedSecondsSince('2024-03-15T10:00:00Z', now)).toBe(65);
  });

  it('defaults to the current wall-clock time', () => {
    jest.useFakeTimers({ now: new Date('2024-03-15T11:00:00Z') });
    expect(elapsedSecondsSince('2024-03-15T10:00:00Z')).toBe(3600);

    jest.advanceTimersByTime(1500);
    expect(elapsedSecondsSince('2024-03-15T10:00:00Z')).toBe(3601);
  });

  it('returns 0 for a start in the future', () => {
    const now = Date.parse('2024-03-15T10:00:00Z');
    expect(elapsedSecondsSince('2024-03-15T10:00:05Z', now)).toBe(0);
  });

  it.each([null, undefined, '', 'not a date'])('returns 0 for %p', (startIso) => {
    expect(elapsedSecondsSince(startIso, Date.parse('2024-03-15T10:00:00Z'))).toBe(0);
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '00:00:00'],
    [59, '00:00:59'],
    [60, '00:01:00'],
    [3661, '01:01:01'],
    [86_399, '23:59:59'],
    [360_000, '100:00:00'],
    [59.9, '00:00:59'],
    [-5, '00:00:00'],
  ])('formats %p seconds as %p', (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY])('formats non-finite %p as 00:00:00', (seconds) => {
    expect(formatDuration(seconds)).toBe('00:00:00');
  });
});

describe('formatDurationForAccessibility', () => {
  it.each([
    [0, '0 seconds'],
    [1, '1 second'],
    [61, '1 minute, 1 second'],
    [3723, '1 hour, 2 minutes, 3 seconds'],
    [7200, '2 hours'],
    [3600 + 5, '1 hour, 5 seconds'],
    [120, '2 minutes'],
    [-10, '0 seconds'],
    [Number.NaN, '0 seconds'],
  ])('describes %p seconds as %p', (seconds, expected) => {
    expect(formatDurationForAccessibility(seconds)).toBe(expected);
  });
});

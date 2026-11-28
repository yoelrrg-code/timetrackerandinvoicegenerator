/**
 * Runs in a zone with daylight saving time. 2024 transitions in New York:
 * spring forward on Mar 10 at 02:00, fall back on Nov 3 at 02:00.
 *
 * @jest-environment-options {"timezone": "America/New_York"}
 */
import { buildManualRange, parseLocalDateTime, toLocalDateKey } from '../date';

const HOUR_MS = 3_600_000;

describe('DST time zone', () => {
  it('switches between UTC-5 and UTC-4', () => {
    expect(new Date('2024-01-15T12:00:00Z').getTimezoneOffset()).toBe(300);
    expect(new Date('2024-07-15T12:00:00Z').getTimezoneOffset()).toBe(240);
  });
});

describe('toLocalDateKey across DST', () => {
  it('keeps 23:30 local on the same day in winter and summer', () => {
    expect(toLocalDateKey(new Date('2024-01-16T04:30:00Z'))).toBe('2024-01-15');
    expect(toLocalDateKey(new Date('2024-07-16T03:30:00Z'))).toBe('2024-07-15');
  });

  it('keeps 23:30 local on the spring-forward day', () => {
    expect(toLocalDateKey(new Date('2024-03-11T03:30:00Z'))).toBe('2024-03-10');
  });
});

describe('buildManualRange across DST', () => {
  it('measures real elapsed time on the spring-forward day', () => {
    const result = buildManualRange('2024-03-10', '01:00', '04:00');
    expect(result).toEqual({
      ok: true,
      startIso: '2024-03-10T06:00:00.000Z',
      endIso: '2024-03-10T08:00:00.000Z',
    });
    if (result.ok) {
      expect(Date.parse(result.endIso) - Date.parse(result.startIso)).toBe(2 * HOUR_MS);
    }
  });

  it('measures real elapsed time on the fall-back day', () => {
    const result = buildManualRange('2024-11-03', '00:00', '03:00');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(Date.parse(result.endIso) - Date.parse(result.startIso)).toBe(4 * HOUR_MS);
    }
  });
});

describe('parseLocalDateTime at DST transitions', () => {
  it('shifts a nonexistent spring-forward time one hour ahead (current behavior)', () => {
    const date = parseLocalDateTime('2024-03-10', '02:30');
    expect(date?.toISOString()).toBe('2024-03-10T07:30:00.000Z');
    expect(date?.getHours()).toBe(3);
  });

  it('resolves an ambiguous fall-back time to the earlier (daylight) instant', () => {
    expect(parseLocalDateTime('2024-11-03', '01:30')?.toISOString()).toBe('2024-11-03T05:30:00.000Z');
  });
});

import {
  centsToDecimal,
  computeLineAmountCents,
  computeTimeAmountCents,
  decimalToCents,
  formatCents,
  formatCurrencyTotals,
  parseDecimal,
  parseMoneyToCents,
  scaledToNumber,
  sumCents,
  sumCentsByCurrency,
} from '../money';

const MS_PER_HOUR = 3_600_000;

describe('parseDecimal', () => {
  it('accepts a comma as the decimal separator', () => {
    expect(parseDecimal('1,5', 2)).toEqual({ units: 15, scale: 1 });
  });

  it('accepts a dot as the decimal separator', () => {
    expect(parseDecimal('12.50', 2)).toEqual({ units: 1250, scale: 2 });
  });

  it('accepts a leading separator without an integer part', () => {
    expect(parseDecimal('.5', 2)).toEqual({ units: 5, scale: 1 });
    expect(parseDecimal(',25', 2)).toEqual({ units: 25, scale: 2 });
  });

  it('accepts a trailing separator without a fractional part', () => {
    expect(parseDecimal('1.', 2)).toEqual({ units: 1, scale: 0 });
  });

  it('parses zero', () => {
    expect(parseDecimal('0', 2)).toEqual({ units: 0, scale: 0 });
  });

  it('trims surrounding whitespace', () => {
    expect(parseDecimal('  12.5\t', 2)).toEqual({ units: 125, scale: 1 });
  });

  it.each(['', '   ', 'abc', '.', ',', '1.2.3', '1 000', '12a', '1e5', '+1'])(
    'rejects malformed input %p',
    (input) => {
      expect(parseDecimal(input, 2)).toBeNull();
    }
  );

  it('rejects negative numbers', () => {
    expect(parseDecimal('-1', 2)).toBeNull();
    expect(parseDecimal('-0.5', 2)).toBeNull();
  });

  it('rejects more fraction digits than allowed', () => {
    expect(parseDecimal('1.234', 2)).toBeNull();
    expect(parseDecimal('1.234', 3)).toEqual({ units: 1234, scale: 3 });
  });

  it('treats "1,000" as a decimal comma, not a thousands separator', () => {
    // Behavior chosen by the implementation: "," is always a decimal
    // separator, so "1,000" is 1.000 (three decimals), never one thousand.
    expect(parseDecimal('1,000', 2)).toBeNull();
    expect(parseDecimal('1,000', 3)).toEqual({ units: 1000, scale: 3 });
  });

  it('accepts values up to the safe integer limit and rejects beyond it', () => {
    expect(parseDecimal('9007199254740991', 2)).toEqual({ units: Number.MAX_SAFE_INTEGER, scale: 0 });
    expect(parseDecimal('9007199254740992', 2)).toBeNull();
    expect(parseDecimal('99999999999999999999', 2)).toBeNull();
  });
});

describe('parseMoneyToCents', () => {
  it.each([
    ['1,5', 150],
    ['.5', 50],
    ['1.', 100],
    ['0', 0],
    ['12', 1200],
    ['12.34', 1234],
    ['12,34', 1234],
    [' 12.50 ', 1250],
  ])('parses %p as %p cents', (input, expected) => {
    expect(parseMoneyToCents(input)).toBe(expected);
  });

  it.each(['', 'abc', '-1', '-0.01', '1.234', '1,000'])('rejects %p', (input) => {
    expect(parseMoneyToCents(input)).toBeNull();
  });

  it('handles very large amounts up to the safe integer limit', () => {
    expect(parseMoneyToCents('90071992547409.91')).toBe(Number.MAX_SAFE_INTEGER);
    expect(parseMoneyToCents('90071992547409.9')).toBe(9007199254740990);
  });

  it('rejects amounts whose cents exceed the safe integer range', () => {
    // The units are a safe integer, but multiplying by 100 is not.
    expect(parseMoneyToCents('9007199254740991')).toBeNull();
    expect(parseMoneyToCents('90071992547409.92')).toBeNull();
  });
});

describe('scaledToNumber', () => {
  it('converts a scaled decimal to a number', () => {
    expect(scaledToNumber({ units: 15, scale: 1 })).toBe(1.5);
    expect(scaledToNumber({ units: 7, scale: 0 })).toBe(7);
  });
});

describe('computeLineAmountCents', () => {
  it('multiplies whole hours by the rate', () => {
    expect(computeLineAmountCents({ units: 2, scale: 0 }, 5000)).toBe(10000);
  });

  it('handles fractional hours', () => {
    expect(computeLineAmountCents({ units: 75, scale: 2 }, 10000)).toBe(7500);
    expect(computeLineAmountCents({ units: 15, scale: 1 }, 3000)).toBe(4500);
  });

  it('rounds exact half-cent ties up', () => {
    // 1.5 h * 33.33 = 49.995 -> 50.00
    expect(computeLineAmountCents({ units: 15, scale: 1 }, 3333)).toBe(5000);
    // 0.25 h * 0.02 = 0.005 -> 0.01
    expect(computeLineAmountCents({ units: 25, scale: 2 }, 2)).toBe(1);
    // 0.125 h * 0.04 = 0.005 -> 0.01
    expect(computeLineAmountCents({ units: 125, scale: 3 }, 4)).toBe(1);
  });

  it('rounds values below the tie down', () => {
    // 0.25 h * 0.01 = 0.0025 -> 0.00
    expect(computeLineAmountCents({ units: 25, scale: 2 }, 1)).toBe(0);
    // 0.333 h * 1.00 = 0.333 -> 0.33
    expect(computeLineAmountCents({ units: 333, scale: 3 }, 100)).toBe(33);
  });

  it('returns zero for zero hours or a zero rate', () => {
    expect(computeLineAmountCents({ units: 0, scale: 0 }, 5000)).toBe(0);
    expect(computeLineAmountCents({ units: 15, scale: 1 }, 0)).toBe(0);
  });

  it('returns null when the result would exceed the safe integer range', () => {
    expect(computeLineAmountCents({ units: Number.MAX_SAFE_INTEGER, scale: 0 }, 2)).toBeNull();
  });
});

describe('computeTimeAmountCents', () => {
  it('charges one hour at the hourly rate', () => {
    expect(computeTimeAmountCents(MS_PER_HOUR, 5000)).toBe(5000);
  });

  it('handles fractional hours', () => {
    // 1 minute at $60/h = $1.00
    expect(computeTimeAmountCents(60_000, 6000)).toBe(100);
    // 90 minutes at $40/h = $60.00
    expect(computeTimeAmountCents(90 * 60_000, 4000)).toBe(6000);
  });

  it('rounds exact half-cent ties up', () => {
    // 1.5 h * 33.33 = 49.995 -> 50.00
    expect(computeTimeAmountCents(90 * 60_000, 3333)).toBe(5000);
    // 0.5 h * 0.01 = 0.005 -> 0.01
    expect(computeTimeAmountCents(MS_PER_HOUR / 2, 1)).toBe(1);
  });

  it('rounds values just below the tie down', () => {
    expect(computeTimeAmountCents(MS_PER_HOUR / 2 - 1, 1)).toBe(0);
  });

  it('ignores sub-millisecond fractions', () => {
    expect(computeTimeAmountCents(MS_PER_HOUR + 0.9, 5000)).toBe(5000);
  });

  it.each([0, -1, -MS_PER_HOUR, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'returns 0 for duration %p',
    (durationMs) => {
      expect(computeTimeAmountCents(durationMs, 5000)).toBe(0);
    }
  );

  it('returns 0 for a zero or negative rate', () => {
    expect(computeTimeAmountCents(MS_PER_HOUR, 0)).toBe(0);
    expect(computeTimeAmountCents(MS_PER_HOUR, -100)).toBe(0);
  });

  it('returns null when the result would exceed the safe integer range', () => {
    expect(computeTimeAmountCents(Number.MAX_SAFE_INTEGER, 2)).toBeNull();
  });
});

describe('decimalToCents', () => {
  it('rounds 1.005 half up to 101 despite its binary representation', () => {
    expect(decimalToCents(1.005)).toBe(101);
    expect(decimalToCents('1.005')).toBe(101);
  });

  it('is not fooled by floating point sums', () => {
    expect(decimalToCents(0.1 + 0.2)).toBe(30);
    expect(decimalToCents(0.29)).toBe(29);
    expect(decimalToCents(1.15)).toBe(115);
  });

  it('rounds the third decimal half up', () => {
    expect(decimalToCents(12.345)).toBe(1235);
    expect(decimalToCents(12.344)).toBe(1234);
  });

  it('rounds negatives half away from zero', () => {
    expect(decimalToCents(-1.005)).toBe(-101);
    expect(decimalToCents(-1.004)).toBe(-100);
    expect(decimalToCents(-0.5)).toBe(-50);
    expect(decimalToCents('-12.34')).toBe(-1234);
  });

  it('parses numeric strings with surrounding whitespace', () => {
    expect(decimalToCents(' 2.5 ')).toBe(250);
  });

  it('handles exponent notation', () => {
    expect(decimalToCents(1e21)).toBe(1e23);
    expect(decimalToCents(1e-7)).toBe(0);
  });

  it.each([null, undefined, '', 'abc', Number.NaN, Number.POSITIVE_INFINITY])(
    'returns 0 for %p',
    (value) => {
      expect(decimalToCents(value)).toBe(0);
    }
  );
});

describe('centsToDecimal', () => {
  it('converts cents to a decimal number', () => {
    expect(centsToDecimal(1234)).toBe(12.34);
    expect(centsToDecimal(0)).toBe(0);
    expect(centsToDecimal(-50)).toBe(-0.5);
    expect(centsToDecimal(1)).toBe(0.01);
  });

  it.each([0, 1, 5, 10, 29, 99, 100, 101, 115, 1234, -1, -101, -1234, 99_999_999_999])(
    'round trips %p cents through the wire format',
    (cents) => {
      expect(decimalToCents(centsToDecimal(cents))).toBe(cents);
      expect(decimalToCents(String(centsToDecimal(cents)))).toBe(cents);
    }
  );
});

describe('sumCents', () => {
  it('returns 0 for an empty list', () => {
    expect(sumCents([])).toBe(0);
  });

  it('adds integer amounts exactly', () => {
    expect(sumCents([10, 20])).toBe(30);
    expect(sumCents([100, 250, -50])).toBe(300);
  });
});

describe('sumCentsByCurrency', () => {
  type Item = { currency: string; cents: number };
  const sum = (items: Item[]) =>
    sumCentsByCurrency(
      items,
      (item) => item.currency,
      (item) => item.cents
    );

  it('returns an empty map for no items', () => {
    expect(sum([]).size).toBe(0);
  });

  it('never mixes currencies and keeps first-seen order', () => {
    const totals = sum([
      { currency: 'USD', cents: 1000 },
      { currency: 'EUR', cents: 500 },
      { currency: 'USD', cents: 250 },
    ]);
    expect(Array.from(totals)).toEqual([
      ['USD', 1250],
      ['EUR', 500],
    ]);
  });
});

/** Keeps only the digits so assertions do not depend on locale whitespace. */
function digitsOf(text: string): string {
  return text.replace(/\D/g, '');
}

describe('formatCents', () => {
  it('formats USD with the dollar symbol and two decimals', () => {
    const text = formatCents(123456, 'USD', 'en-US');
    expect(text).toContain('$');
    expect(text).toContain('1,234.56');
  });

  it('formats EUR with the euro symbol in different locales', () => {
    const us = formatCents(123456, 'EUR', 'en-US');
    expect(us).toContain('€');
    expect(digitsOf(us)).toBe('123456');

    const de = formatCents(123456, 'EUR', 'de-DE');
    expect(de).toContain('€');
    expect(de).toContain('1.234,56');
  });

  it('always shows two decimals', () => {
    expect(digitsOf(formatCents(500, 'USD', 'en-US'))).toBe('500');
    expect(digitsOf(formatCents(0, 'EUR', 'en-US'))).toBe('000');
  });

  it('formats negative amounts', () => {
    const text = formatCents(-500, 'USD', 'en-US');
    expect(text).toMatch(/[-−]/);
    expect(text).toContain('$');
    expect(digitsOf(text)).toBe('500');
  });

  it('falls back to "<CODE> 0.00" for currency codes Intl rejects', () => {
    expect(formatCents(1234, 'NOT-A-CODE', 'en-US')).toBe('NOT-A-CODE 12.34');
  });
});

describe('formatCurrencyTotals', () => {
  it('shows zero in the fallback currency when there are no totals', () => {
    expect(formatCurrencyTotals(new Map(), 'USD')).toBe(formatCents(0, 'USD'));
  });

  it('joins per-currency totals with a middle dot', () => {
    const totals = new Map([
      ['USD', 120000],
      ['EUR', 30000],
    ]);
    expect(formatCurrencyTotals(totals, 'USD')).toBe(
      `${formatCents(120000, 'USD')} · ${formatCents(30000, 'EUR')}`
    );
  });
});

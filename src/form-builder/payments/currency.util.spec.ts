import {
  toMajorUnits,
  toMinorUnits,
  ZERO_DECIMAL_CURRENCIES,
} from './currency.util';

describe('toMinorUnits', () => {
  it.each([
    [12.34, 'usd', 1234],
    [19.99, 'eur', 1999],
    [0.1 + 0.2, 'usd', 30],
    [100, 'gbp', 10000],
    [0, 'usd', 0],
  ])('turns %s %s into %s minor units', (major, currency, minor) => {
    expect(toMinorUnits(major, currency)).toBe(minor);
  });

  it.each(['jpy', 'krw', 'vnd'])(
    'keeps %s whole, because it has no minor unit',
    (currency) => {
      expect(toMinorUnits(500, currency)).toBe(500);
    },
  );

  it('rounds a zero-decimal amount instead of multiplying it', () => {
    expect(toMinorUnits(499.6, 'jpy')).toBe(500);
  });

  it('reads the currency code in any case', () => {
    expect(toMinorUnits(500, 'JPY')).toBe(500);
    expect(toMinorUnits(5, 'USD')).toBe(500);
  });

  it.each([
    ['not a number', Number.NaN],
    ['undefined', undefined as unknown as number],
  ])('gives 0 for %s', (_label, value) => {
    expect(toMinorUnits(value, 'usd')).toBe(0);
  });

  it('reads an amount that arrives as text', () => {
    expect(toMinorUnits('7.5' as unknown as number, 'usd')).toBe(750);
  });
});

describe('toMajorUnits', () => {
  it('turns cents back into the amount shown in the builder', () => {
    expect(toMajorUnits(1234, 'usd')).toBe(12.34);
  });

  it('leaves a zero-decimal amount as it is', () => {
    expect(toMajorUnits(500, 'JPY')).toBe(500);
  });

  it('gives 0 for a missing amount', () => {
    expect(toMajorUnits(Number.NaN, 'usd')).toBe(0);
  });

  it.each(['usd', 'eur', 'jpy', 'krw'])(
    'round-trips a %s price unchanged',
    (currency) => {
      const minor = toMinorUnits(42, currency);

      expect(toMajorUnits(minor, currency)).toBe(42);
    },
  );
});

describe('ZERO_DECIMAL_CURRENCIES', () => {
  it('holds only lower-case three-letter codes', () => {
    for (const code of ZERO_DECIMAL_CURRENCIES) {
      expect(code).toMatch(/^[a-z]{3}$/);
    }
  });

  it('does not treat the usual decimal currencies as zero-decimal', () => {
    for (const code of ['usd', 'eur', 'gbp', 'chf', 'inr']) {
      expect(ZERO_DECIMAL_CURRENCIES.has(code)).toBe(false);
    }
  });
});

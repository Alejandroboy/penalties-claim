import { describe, test, expect } from 'vitest';
import { calculate } from '../src/calculate';
import { CalcInput, CalcInputError } from '../src/types';

/** 500 000,00 ₽ в копейках */
const RUB = (r: number) => Math.round(r * 100);

const base = (over: Partial<CalcInput> = {}): CalcInput => ({
  events: [{ date: '2025-01-01', amount: RUB(500_000), type: 'initial' }],
  periodStart: '2025-01-01',
  periodEnd: '2025-03-31',
  rate: { kind: 'percentPerDay', percent: 0.1 },
  ...over,
});

describe('проверяемые руками сценарии', () => {
  test('0,1%/день, 90 дней, без событий: 500 000 × 0.001 × 90 = 45 000', () => {
    const r = calculate(base());
    // янв 31 + фев 28 + март 31 = 90 дней
    expect(r.segments).toHaveLength(1);
    expect(r.segments[0]!.days).toBe(90);
    expect(r.totalAccrued).toBe(RUB(45_000));
    expect(r.capApplied).toBe(false);
  });

  test('частичное погашение: день платежа начисляется по старому долгу', () => {
    // Пленум ВС №7 п.65: день оплаты входит в просрочку.
    // 500к 45 дней (01.01–14.02 включительно), затем 300к 45 дней (15.02–31.03)
    const r = calculate(base({
      events: [
        { date: '2025-01-01', amount: RUB(500_000), type: 'initial' },
        { date: '2025-02-14', amount: RUB(200_000), type: 'payment' },
      ],
    }));
    expect(r.segments.map(s => [s.days, s.debt])).toEqual([
      [45, RUB(500_000)],
      [45, RUB(300_000)],
    ]);
    // 500000×0.001×45=22500; 300000×0.001×45=13500 — сходится с consultant.ru (g02)
    expect(r.totalAccrued).toBe(RUB(22_500 + 13_500));
  });

  test('потолок «не более 5%» срезает итог и считается от суммы долга', () => {
    const r = calculate(base({ capPercentOfDebt: 5 }));
    expect(r.capValue).toBe(RUB(25_000)); // 5% от 500к
    expect(r.totalAccrued).toBe(RUB(45_000));
    expect(r.totalAfterCap).toBe(RUB(25_000));
    expect(r.capApplied).toBe(true);
  });

  test('годовая ставка: полный невисокосный год даёт ровно годовой процент', () => {
    const r = calculate(base({
      periodStart: '2025-01-01',
      periodEnd: '2025-12-31',
      rate: { kind: 'percentPerYear', percent: 15 },
    }));
    // 500 000 × 15% = 75 000, без ошибки на количестве дней
    expect(r.totalAccrued).toBe(RUB(75_000));
  });

  test('годовая ставка через границу високосного года рвётся на 1 января', () => {
    // 2024 високосный (366), 2025 обычный (365) — дневные ставки разные
    const r = calculate(base({
      events: [{ date: '2024-12-01', amount: RUB(366_000), type: 'initial' }],
      periodStart: '2024-12-01',
      periodEnd: '2025-01-31',
      rate: { kind: 'percentPerYear', percent: 36.6 },
    }));
    expect(r.segments).toHaveLength(2);
    // декабрь: 366000 × 0.366/366 × 31 = 366 × 31 = 11 346,00
    // январь:  366000 × 0.366/365 × 31 = 11 377,08 (округление на сегменте)
    expect(r.segments[0]!.accrued).toBe(RUB(11_346));
    expect(r.segments[1]!.accrued).toBe(1_137_708);
    expect(r.totalAccrued).toBe(RUB(11_346) + 1_137_708);
  });

  test('1/300 ключевой ставки со сменой ставки внутри периода', () => {
    const r = calculate(base({
      events: [{ date: '2025-01-01', amount: RUB(300_000), type: 'initial' }],
      periodStart: '2025-01-01',
      periodEnd: '2025-01-20',
      rate: { kind: 'keyRateFraction', fraction: 300 },
      keyRates: [
        { from: '2024-10-28', annualPercent: 21 },
        { from: '2025-01-11', annualPercent: 18 }, // условная смена для теста
      ],
    }));
    expect(r.segments.map(s => s.days)).toEqual([10, 10]);
    // 300000 × 0.21/300 × 10 = 2100; 300000 × 0.18/300 × 10 = 1800
    expect(r.segments[0]!.accrued).toBe(RUB(2_100));
    expect(r.segments[1]!.accrued).toBe(RUB(1_800));
  });
});

describe('края и защита', () => {
  test('платёж, гасящий долг целиком: дальше не начисляем, но новый долг оживляет', () => {
    const r = calculate(base({
      events: [
        { date: '2025-01-01', amount: RUB(100_000), type: 'initial' },
        { date: '2025-02-01', amount: RUB(100_000), type: 'payment' },
        { date: '2025-03-01', amount: RUB(50_000), type: 'increase' },
      ],
    }));
    // 01.01–01.02 (32 дн, день платежа включён): 100к; фев: долг 0; март: 50к × 31 дн
    expect(r.segments.map(s => [s.debt, s.days])).toEqual([
      [RUB(100_000), 32],
      [RUB(50_000), 31],
    ]);
    expect(r.warnings.join(' ')).toMatch(/полностью погашен/);
  });

  test('переплата не уходит в минус и даёт предупреждение', () => {
    const r = calculate(base({
      events: [
        { date: '2025-01-01', amount: RUB(100_000), type: 'initial' },
        { date: '2025-02-01', amount: RUB(150_000), type: 'payment' },
      ],
    }));
    expect(r.segments).toHaveLength(1);
    expect(r.warnings.join(' ')).toMatch(/превышает остаток долга/);
  });

  test('события вне периода начисления влияют на долг, но не создают сегментов вне периода', () => {
    const r = calculate(base({
      events: [
        { date: '2024-06-01', amount: RUB(500_000), type: 'initial' },
        { date: '2024-12-15', amount: RUB(100_000), type: 'payment' }, // до периода
      ],
      periodStart: '2025-01-01',
      periodEnd: '2025-01-31',
    }));
    expect(r.segments).toEqual([
      expect.objectContaining({ debt: RUB(400_000), days: 31 }),
    ]);
  });

  test('валидация собирает все ошибки разом', () => {
    try {
      calculate({
        events: [{ date: '2025-02-30', amount: -5, type: 'payment' }],
        periodStart: '2025-03-01',
        periodEnd: '2025-02-01',
        rate: { kind: 'percentPerDay', percent: 0 },
      });
      expect.unreachable('должно было упасть');
    } catch (e) {
      expect(e).toBeInstanceOf(CalcInputError);
      const issues = (e as CalcInputError).issues;
      expect(issues.length).toBeGreaterThanOrEqual(4); // даты, initial, сумма, ставка, период
    }
  });

  test('keyRateFraction без таблицы ставок — ошибка валидации, не runtime-краш', () => {
    expect(() => calculate(base({ rate: { kind: 'keyRateFraction', fraction: 300 } })))
      .toThrow(CalcInputError);
  });
});

describe('режим применения ключевой ставки', () => {
  const keyRates = [
    { from: '2025-01-01', annualPercent: 21 },
    { from: '2025-06-09', annualPercent: 20 },
    { from: '2025-07-28', annualPercent: 18 },
  ];

  test('по периодам действия (по умолчанию): период дробится на смены ставки', () => {
    const r = calculate({
      events: [{ date: '2025-06-01', amount: RUB(1_000_000), type: 'initial' }],
      periodStart: '2025-06-01', periodEnd: '2025-08-31',
      rate: { kind: 'keyRateFraction', fraction: 300 },
      keyRates,
    });
    expect(r.segments.map(s => s.days)).toEqual([8, 49, 35]);
  });

  test('на дату: одна ставка на весь период, дробления нет', () => {
    const r = calculate({
      events: [{ date: '2025-06-01', amount: RUB(1_000_000), type: 'initial' }],
      periodStart: '2025-06-01', periodEnd: '2025-08-31',
      rate: {
        kind: 'keyRateFraction', fraction: 300,
        application: { mode: 'onDate', date: '2025-08-31' },
      },
      keyRates,
    });
    expect(r.segments).toHaveLength(1);
    expect(r.segments[0]!.days).toBe(92);
    expect(r.totalAccrued).toBe(Math.round(100_000_000 * (0.18 / 300) * 92));
    expect(r.segments[0]!.rateLabel).toContain('на 2025-08-31');
  });

  test('кратность делится на дни года, доля — нет', () => {
    const common = {
      events: [{ date: '2025-06-01', amount: RUB(1_000_000), type: 'initial' }],
      periodStart: '2025-06-01', periodEnd: '2025-06-08',
      keyRates,
    } as const;
    const fraction = calculate({ ...common, rate: { kind: 'keyRateFraction', fraction: 300 } });
    const multiple = calculate({ ...common, rate: { kind: 'keyRateMultiple', multiplier: 21 } });
    // доля: 1 000 000 × (0,21/300) × 8 = 5 600
    expect(fraction.totalAccrued).toBe(RUB(5_600));
    // кратность: 1 000 000 × (21 × 0,21/365) × 8 = 96 657,53
    expect(multiple.totalAccrued).toBe(9_665_753);
  });

  test('на дату вне таблицы ставок — ошибка валидации', () => {
    expect(() => calculate({
      events: [{ date: '2025-06-01', amount: RUB(100_000), type: 'initial' }],
      periodStart: '2025-06-01', periodEnd: '2025-08-31',
      rate: { kind: 'keyRateMultiple', multiplier: 2, application: { mode: 'onDate', date: '2020-01-01' } },
      keyRates,
    })).toThrow(CalcInputError);
  });
});

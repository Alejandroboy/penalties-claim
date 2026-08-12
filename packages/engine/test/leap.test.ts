import { describe, test, expect } from 'vitest';
import { calculate } from '../src/calculate';
import { KEY_RATES_RU } from '../src/keyrates';

const RUB = (r: number) => Math.round(r * 100);

describe('високосный год: расширенный набор', () => {
  test('полный високосный 2024 целиком: годовая ставка даёт ровно годовой процент', () => {
    const r = calculate({
      events: [{ date: '2024-01-01', amount: RUB(500_000), type: 'initial' }],
      periodStart: '2024-01-01',
      periodEnd: '2024-12-31',
      rate: { kind: 'percentPerYear', percent: 15 },
    });
    // 366 дней × (15%/366) = ровно 15% — знаменатель 366 обязан примениться
    expect(r.segments).toHaveLength(1);
    expect(r.segments[0]!.days).toBe(366);
    expect(r.totalAccrued).toBe(RUB(75_000));
  });

  test('платёж 29 февраля: действует с 1 марта (семантика «со следующего дня»)', () => {
    const r = calculate({
      events: [
        { date: '2024-02-01', amount: RUB(290_000), type: 'initial' },
        { date: '2024-02-29', amount: RUB(190_000), type: 'payment' },
      ],
      periodStart: '2024-02-01',
      periodEnd: '2024-03-31',
      rate: { kind: 'percentPerDay', percent: 0.1 },
    });
    // 01.02–29.02 (29 дн, весь февраль включая день платежа) по 290к,
    // 01.03–31.03 (31 дн) по 100к
    expect(r.segments.map(s => [s.from, s.to, s.days, s.debt])).toEqual([
      ['2024-02-01', '2024-02-29', 29, RUB(290_000)],
      ['2024-03-01', '2024-03-31', 31, RUB(100_000)],
    ]);
    expect(r.totalAccrued).toBe(RUB(290 * 29 + 100 * 31));
  });

  test('возникновение долга 29 февраля: начисление с этого же дня', () => {
    const r = calculate({
      events: [{ date: '2024-02-29', amount: RUB(100_000), type: 'initial' }],
      periodStart: '2024-02-29',
      periodEnd: '2024-03-01',
      rate: { kind: 'percentPerDay', percent: 0.1 },
    });
    expect(r.segments[0]!.days).toBe(2); // 29.02 и 01.03
    expect(r.totalAccrued).toBe(RUB(200));
  });

  test('смена ставки ЦБ в високосном феврале рвёт сегмент корректно', () => {
    const r = calculate({
      events: [{ date: '2024-02-01', amount: RUB(300_000), type: 'initial' }],
      periodStart: '2024-02-01',
      periodEnd: '2024-02-29',
      rate: { kind: 'keyRateFraction', fraction: 300 },
      keyRates: [
        { from: '2024-01-01', annualPercent: 15 },
        { from: '2024-02-15', annualPercent: 18 },
      ],
    });
    expect(r.segments.map(s => [s.from, s.to, s.days])).toEqual([
      ['2024-02-01', '2024-02-14', 14],
      ['2024-02-15', '2024-02-29', 15],
    ]);
    // 1/300: без деления на 365/366 — високосность не влияет, и это проверяемо:
    // 300000×0.15/300×14=2100; 300000×0.18/300×15=2700
    expect(r.totalAccrued).toBe(RUB(2_100 + 2_700));
  });

  test('справочник ставок ЦБ: монотонные даты, без дублей', () => {
    for (let i = 1; i < KEY_RATES_RU.length; i++) {
      expect(KEY_RATES_RU[i]!.from > KEY_RATES_RU[i - 1]!.from).toBe(true);
    }
  });

  test('годовая ставка: 2028 (следующий високосный) тоже рвётся на 1 января', () => {
    const r = calculate({
      events: [{ date: '2027-12-01', amount: RUB(100_000), type: 'initial' }],
      periodStart: '2027-12-01',
      periodEnd: '2028-01-31',
      rate: { kind: 'percentPerYear', percent: 10 },
    });
    expect(r.segments).toHaveLength(2);
    expect(r.segments[0]!.rateLabel).toContain('365');
    expect(r.segments[1]!.rateLabel).toContain('366');
  });
});

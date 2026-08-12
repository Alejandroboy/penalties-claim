import { describe, test, expect } from 'vitest';
import { calculate } from '../src/calculate';
import { CalcInput } from '../src/types';

/**
 * ЗОЛОТЫЕ ТЕСТЫ — сверка с calc.consultant.ru до копейки.
 *
 * Протокол снятия эталона (руками, без исключений):
 * 1. Открой calc.consultant.ru/npd (договорная неустойка) или /395 (ст. 395).
 * 2. Введи ровно тот вход, что в кейсе ниже. Скриншот результата — в repo,
 *    в папку test/golden-evidence/, имя = id кейса. Это твоё доказательство.
 * 3. Перенеси итоговую сумму в expected (в КОПЕЙКАХ).
 * 4. Если тест не сошёлся — сначала разбери ИХ разбивку по сегментам против
 *    нашей: расхождение почти всегда в округлении или в границе сегмента.
 *    Менять можно движок, менять expected под движок — нельзя.
 *
 * Кейсы обязаны покрыть: простой период / частичное погашение / потолок /
 * границу високосного года / смену ключевой ставки / мораторий-подобные разрывы.
 */

interface GoldenCase {
  id: string;
  source: string;         // точный URL калькулятора-эталона
  input: CalcInput;
  expected: number | null; // копейки; null = эталон ещё не снят
}

const CASES: GoldenCase[] = [
  {
    id: 'g01-simple-01percent-90days',
    source: 'https://calc.consultant.ru/npd',
    input: {
      events: [{ date: '2025-01-01', amount: 500_000_00, type: 'initial' }],
      periodStart: '2025-01-01',
      periodEnd: '2025-03-31',
      rate: { kind: 'percentPerDay', percent: 0.1 },
    },
    expected: 4_500_000, // 45 000,00 ₽ — снято 20.07.2026, скрин g01
  },
  {
    id: 'g02-partial-payment',
    source: 'https://calc.consultant.ru/npd',
    input: {
      events: [
        { date: '2025-01-01', amount: 500_000_00, type: 'initial' },
        { date: '2025-02-14', amount: 200_000_00, type: 'payment' },
      ],
      periodStart: '2025-01-01',
      periodEnd: '2025-03-31',
      rate: { kind: 'percentPerDay', percent: 0.1 },
    },
    expected: 3_600_000, // 36 000,00 ₽ — снято 20.07.2026, скрин g02.
    // Именно этот эталон выявил семантику платежа «со следующего дня».
  },
  {
    id: 'g03-annual-rate-leap-boundary',
    source: 'https://calc.consultant.ru/npd',
    input: {
      events: [{ date: '2024-12-01', amount: 366_000_00, type: 'initial' }],
      periodStart: '2024-12-01',
      periodEnd: '2025-01-31',
      rate: { kind: 'percentPerYear', percent: 36.6 },
    },
    expected: 2_272_308, // 22 723,08 ₽ — снято 20.07.2026, скрин g03; разрыв на 1 января подтверждён
  },
  {
    id: 'g04-key-rate-395',
    source: 'https://calc.consultant.ru/395',
    input: {
      events: [{ date: '2025-06-01', amount: 1_000_000_00, type: 'initial' }],
      periodStart: '2025-06-01',
      periodEnd: '2025-12-01',
      rate: { kind: 'keyRateFraction', fraction: 300 },
      // Реальные ставки ЦБ 2025 (даты видны в разбивке consultant.ru, скрин g04;
      // перед фиксацией эталона сверь с cbr.ru)
      keyRates: [
        { from: '2024-10-28', annualPercent: 21 },
        { from: '2025-06-09', annualPercent: 20 },
        { from: '2025-07-28', annualPercent: 18 },
        { from: '2025-09-15', annualPercent: 17 },
        { from: '2025-10-27', annualPercent: 16.5 },
      ],
    },
    // 111 266,67 ₽ — снято 20.07.2026, скрин g04-v2, режим «Доля ставки» 1/300.
    // Формула Консультанта: долг × (1/300 × ставка) × дни, БЕЗ деления на 365 —
    // подтверждает нашу семантику keyRateFraction.
    expected: 11_126_667,
  },
  {
    id: 'g05-key-rate-multiple-21x',
    source: 'https://calc.consultant.ru/npd',
    input: {
      events: [{ date: '2025-06-01', amount: 1_000_000_00, type: 'initial' }],
      periodStart: '2025-06-01',
      periodEnd: '2025-12-01',
      rate: { kind: 'keyRateMultiple', multiplier: 21 },
      keyRates: [
        { from: '2024-10-28', annualPercent: 21 },
        { from: '2025-06-09', annualPercent: 20 },
        { from: '2025-07-28', annualPercent: 18 },
        { from: '2025-09-15', annualPercent: 17 },
        { from: '2025-10-27', annualPercent: 16.5 },
      ],
    },
    // 1 920 493,14 ₽ — снято 20.07.2026, режим «Кратность ставки» = 21.
    // Формула Консультанта: долг × (21 × ставка / 365) × дни — с делением на
    // число дней в году, в отличие от доли ставки (g04).
    expected: 192_049_314,
  },
];

describe('золотые тесты против consultant.ru', () => {
  for (const c of CASES) {
    const runner = c.expected == null ? test.skip : test;
    runner(`${c.id} (${c.source})`, () => {
      const r = calculate(c.input);
      expect(r.totalAccrued).toBe(c.expected);
    });
  }

  test('дисциплина: не больше 4 неснятых эталонов', () => {
    // Осознанный трюк: тест не даст бэклогу «снять эталон» тихо расти.
    // Добавил кейс — снимай эталон, прежде чем добавлять следующий.
    const pending = CASES.filter(c => c.expected == null).length;
    expect(pending).toBeLessThanOrEqual(4);
  });
});

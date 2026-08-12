import { describe, test, expect } from 'vitest';
import { calculate, KEY_RATES_RU, type CalcInput } from '@penalties-claim/engine';
import { buildPretenziya } from '@penalties-claim/docgen';

describe('сквозной путь монорепы: движок → документ', () => {
  test('генерирует docx с числом эталона g04', async () => {
    const calcInput: CalcInput = {
      events: [{ date: '2025-06-01', amount: 1_000_000_00, type: 'initial' }],
      periodStart: '2025-06-01',
      periodEnd: '2025-12-01',
      rate: { kind: 'keyRateFraction', fraction: 300 },
      keyRates: KEY_RATES_RU,
    };
    const calc = calculate(calcInput);
    expect(calc.totalAfterCap).toBe(11_126_667); // эталон consultant.ru

    const buf = await buildPretenziya({
      creditor: { name: 'ООО «Ромашка»', address: 'Москва', bankDetails: 'р/с 40702…' },
      debtor: { name: 'ООО «Одуванчик»', address: 'СПб' },
      contract: {
        number: '№ 42-П', date: '10 января 2025 г.', subject: 'поставки',
        obligation: 'оплатить товар', penaltyClause: 'Пунктом 6.2 Договора',
      },
      calcInput, calc,
      debtAmount: 1_000_000_00, responseDays: 10, city: 'Москва', date: '21 июля 2026 г.',
    });

    // .docx — это zip: сигнатура PK\x03\x04
    expect(buf.subarray(0, 2).toString()).toBe('PK');
    expect(buf.length).toBeGreaterThan(8000);
  });
});

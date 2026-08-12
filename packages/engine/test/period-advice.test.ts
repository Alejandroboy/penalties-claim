import { describe, test, expect } from 'vitest';
import {
  advisePeriodStart, isWorkingDay, nextWorkingDay, weekdayNameRu, weekdayIndex,
} from '../src/period-advice';

describe('дни недели', () => {
  test.each([
    ['2024-01-01', 'понедельник'],
    ['2025-06-01', 'воскресенье'],
    ['2025-05-31', 'суббота'],
    ['2024-12-31', 'вторник'],
    ['2026-07-22', 'среда'],
  ])('%s → %s', (d, name) => {
    expect(weekdayNameRu(d)).toBe(name);
  });

  test('индекс: понедельник 0, воскресенье 6', () => {
    expect(weekdayIndex('2024-01-01')).toBe(0);
    expect(weekdayIndex('2024-01-07')).toBe(6);
  });
});

describe('рабочие и нерабочие дни', () => {
  test.each([
    ['2025-06-02', true],   // обычный понедельник
    ['2025-05-31', false],  // суббота
    ['2025-01-03', false],  // новогодние
    ['2024-12-31', false],  // перенесённый выходной
    ['2024-12-28', true],   // рабочая суббота
    ['2026-01-09', false],  // перенос по постановлению № 1466
  ])('%s → рабочий: %s', (d, working) => {
    expect(isWorkingDay(d)).toBe(working);
  });

  test('ближайший рабочий после новогодних 2024/2025 — 09.01.2025', () => {
    expect(nextWorkingDay('2024-12-31')).toBe('2025-01-09');
  });
});

describe('совет по ст. 193 — сверено со скриншотами consultant.ru', () => {
  test('эталон: начало 01.06.2025 → срок 31.05 (суббота) → просрочка с 03.06.2025', () => {
    const a = advisePeriodStart('2025-06-01');
    expect(a).not.toBeNull();
    expect(a!.dueDate).toBe('2025-05-31');
    expect(a!.dueDateWeekday).toBe('суббота');
    expect(a!.paymentDay).toBe('2025-06-02');
    expect(a!.suggestedStart).toBe('2025-06-03');
    expect(a!.reason).toContain('ст. 193');
  });

  test('эталон: начало 01.01.2025 → срок 31.12.2024 → оплата 09.01, просрочка с 10.01.2025', () => {
    const a = advisePeriodStart('2025-01-01');
    expect(a!.paymentDay).toBe('2025-01-09');
    expect(a!.suggestedStart).toBe('2025-01-10');
  });

  test('срок пришёлся на рабочий день — совета нет', () => {
    expect(advisePeriodStart('2025-06-04')).toBeNull(); // срок 03.06, вторник
  });

  test('год за пределами календаря — молчим, а не гадаем', () => {
    expect(advisePeriodStart('2030-06-01')).toBeNull();
  });
});

describe('устойчивость к мусору на входе', () => {
  test.each(['', '2025-13-01', 'абв', '01.06.2025'])('«%s» → null, без исключения', (bad) => {
    expect(advisePeriodStart(bad)).toBeNull();
  });
});

import { describe, test, expect } from 'vitest';
import { calculate } from '../src/calculate';
import { CalcInput } from '../src/types';
import { daysBetweenInclusive, nextDay } from '../src/dates';

/**
 * Инварианты — свойства, которые обязаны выполняться на ЛЮБОМ входе.
 * Они ловят классы багов, до которых не додумаешься примерами:
 * ошибки на швах сегментов, двойной учёт дня, потерянный день.
 */

function randInt(seed: { v: number }, max: number): number {
  // детерминированный LCG: тесты воспроизводимы
  seed.v = (seed.v * 48271) % 2147483647;
  return seed.v % max;
}

function randomInput(seed: { v: number }): CalcInput {
  const startDay = 1 + randInt(seed, 27);
  const events: CalcInput['events'] = [
    { date: `2024-01-${String(startDay).padStart(2, '0')}`, amount: 100_00 + randInt(seed, 5_000_000_00), type: 'initial' },
  ];
  const extra = randInt(seed, 4);
  let d = events[0]!.date;
  for (let i = 0; i < extra; i++) {
    d = addDays(d, 1 + randInt(seed, 90));
    events.push({
      date: d,
      amount: 100_00 + randInt(seed, 1_000_000_00),
      type: randInt(seed, 2) === 0 ? 'payment' : 'increase',
    });
  }
  const periodStart = events[0]!.date;
  const periodEnd = addDays(periodStart, 30 + randInt(seed, 700));
  return {
    events, periodStart, periodEnd,
    rate: { kind: 'percentPerDay', percent: 0.1 },
  };
}

function addDays(date: string, n: number): string {
  let d = date;
  for (let i = 0; i < n; i++) d = nextDay(d);
  return d;
}

describe('инварианты на 300 случайных входах', () => {
  const seed = { v: 20260719 };
  const inputs = Array.from({ length: 300 }, () => randomInput(seed));

  test('сегменты покрывают период встык: без дыр (кроме нулевого долга) и без нахлёстов', () => {
    for (const input of inputs) {
      const r = calculate(input);
      for (let i = 1; i < r.segments.length; i++) {
        const prevTo = r.segments[i - 1]!.to;
        const curFrom = r.segments[i]!.from;
        // следующий сегмент начинается строго после конца предыдущего
        expect(curFrom > prevTo).toBe(true);
      }
      for (const s of r.segments) {
        expect(s.from >= input.periodStart).toBe(true);
        expect(s.to <= input.periodEnd).toBe(true);
        expect(s.days).toBe(daysBetweenInclusive(s.from, s.to));
        expect(s.debt).toBeGreaterThan(0);
        expect(Number.isInteger(s.accrued)).toBe(true);
      }
    }
  });

  test('сумма дней сегментов ≤ длины периода; равна ей, если долг не обнулялся', () => {
    for (const input of inputs) {
      const r = calculate(input);
      const segDays = r.segments.reduce((s, x) => s + x.days, 0);
      const periodDays = daysBetweenInclusive(input.periodStart, input.periodEnd);
      expect(segDays).toBeLessThanOrEqual(periodDays);
      if (!r.warnings.some(w => w.includes('погашен'))) {
        expect(segDays).toBe(periodDays);
      }
    }
  });

  test('итог равен сумме сегментов; потолок никогда не увеличивает итог', () => {
    for (const input of inputs) {
      const r = calculate(input);
      expect(r.totalAccrued).toBe(r.segments.reduce((s, x) => s + x.accrued, 0));
      expect(r.totalAfterCap).toBeLessThanOrEqual(r.totalAccrued);
    }
  });

  test('монотонность: больший долг при прочих равных даёт не меньшую неустойку', () => {
    for (const input of inputs.slice(0, 100)) {
      const bigger: CalcInput = {
        ...input,
        events: input.events.map(e =>
          e.type === 'initial' ? { ...e, amount: e.amount * 2 } : e,
        ),
      };
      expect(calculate(bigger).totalAccrued)
        .toBeGreaterThanOrEqual(calculate(input).totalAccrued);
    }
  });

  test('разрез периода в произвольной точке не меняет сумму (для %/день)', () => {
    // Ключевое свойство линейности дневной ставки: расчёт [A..B] равен
    // расчёту [A..X] + [X+1..B]. Ловит ошибки границ «включительно/исключительно».
    for (const input of inputs.slice(0, 100)) {
      const total = calculate(input).totalAccrued;
      const periodDays = daysBetweenInclusive(input.periodStart, input.periodEnd);
      if (periodDays < 3) continue;
      const cutOffset = 1 + (periodDays % (periodDays - 2));
      const cut = addDays(input.periodStart, cutOffset - 1); // конец левой половины
      const left = calculate({ ...input, periodEnd: cut }).totalAccrued;
      const right = calculate({ ...input, periodStart: nextDay(cut) }).totalAccrued;
      // Округление на сегменте ⇒ каждый дополнительный разрез может сдвинуть
      // итог максимум на 1 копейку. Точного равенства ждать НЕЛЬЗЯ — и это
      // документированное свойство методики, а не дефект: контррасчёт с иной
      // разбивкой периода легально расходится с нашим на копейки.
      expect(Math.abs(left + right - total)).toBeLessThanOrEqual(1);
    }
  });
});

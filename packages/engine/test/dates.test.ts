import { describe, test, expect } from 'vitest';
import {
  daysBetweenInclusive, nextDay, prevDay, isLeapYear, isValidISODate,
  toDayNumber, fromDayNumber,
} from '../src/dates';

describe('дни между датами (включительно)', () => {
  test('одна дата = 1 день', () => {
    expect(daysBetweenInclusive('2025-03-10', '2025-03-10')).toBe(1);
  });
  test('обычный месяц', () => {
    expect(daysBetweenInclusive('2025-03-01', '2025-03-31')).toBe(31);
  });
  test('февраль високосного года', () => {
    expect(daysBetweenInclusive('2024-02-01', '2024-02-29')).toBe(29);
  });
  test('через границу года', () => {
    expect(daysBetweenInclusive('2024-12-20', '2025-01-10')).toBe(22);
  });
  test('полный невисокосный год', () => {
    expect(daysBetweenInclusive('2025-01-01', '2025-12-31')).toBe(365);
  });
  test('полный високосный год', () => {
    expect(daysBetweenInclusive('2024-01-01', '2024-12-31')).toBe(366);
  });
});

describe('next/prev', () => {
  test('переход через 28 февраля невисокосного', () => {
    expect(nextDay('2025-02-28')).toBe('2025-03-01');
  });
  test('переход через 29 февраля високосного', () => {
    expect(nextDay('2024-02-28')).toBe('2024-02-29');
    expect(nextDay('2024-02-29')).toBe('2024-03-01');
  });
  test('Новый год', () => {
    expect(nextDay('2024-12-31')).toBe('2025-01-01');
    expect(prevDay('2025-01-01')).toBe('2024-12-31');
  });
});

describe('високосность', () => {
  test.each([
    [2024, true], [2025, false], [2000, true], [1900, false], [2100, false],
  ])('%i → %s', (y, expected) => {
    expect(isLeapYear(y)).toBe(expected);
  });
});

describe('валидация формата', () => {
  test.each([
    ['2025-02-29', false], // невисокосный
    ['2024-02-29', true],
    ['2025-13-01', false],
    ['2025-04-31', false],
    ['2025-4-01', false],  // без ведущего нуля — не ISO
    ['20250401', false],
  ])('%s → %s', (d, ok) => {
    expect(isValidISODate(d)).toBe(ok);
  });
});

describe('roundtrip день-номер ↔ дата', () => {
  test('10 000 последовательных дней с 2020-01-01', () => {
    let n = toDayNumber('2020-01-01');
    for (let i = 0; i < 10000; i++) {
      const d = fromDayNumber(n);
      expect(toDayNumber(d)).toBe(n);
      n++;
    }
    expect(fromDayNumber(toDayNumber('2020-01-01') + 10000)).toBe(
      fromDayNumber(n),
    );
  });
});
